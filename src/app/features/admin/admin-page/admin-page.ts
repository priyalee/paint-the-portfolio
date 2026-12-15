import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Meta } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { ApiStatus } from '@core/api';
import { ContentStore } from '@core/content-store';
import { PostcardAlerts } from '@core/postcard-alerts';
import { Icon, IconName } from '@shared/ui/icon';
import { AdminSession } from '../admin-session';
import { AccountSettings, PASSWORD_MIN } from '../components/account-settings';
import { BinList } from '../components/bin-list';
import { ContentPublish } from '../components/content-publish';
import { PostcardQueue } from '../components/postcard-queue';
import { SecurityAlerts } from '../components/security-alerts';
import { WallMarks } from '../components/wall-marks';

type Tab = 'overview' | 'postcards' | 'approved' | 'walls' | 'bin' | 'content' | 'security' | 'account';
type SecretField = 'password' | 'key' | 'confirm';

interface Summary {
  postcards: { pending: number; approved: number; hidden: number; newestPending: number | null };
  walls: { mural: number; splashes: number };
  security: { unseen: number };
  /** Rejected postcards plus deleted items. */
  bin: number;
}

/** The admin's own font, loaded only when the office opens (visitors never download it). */
/** How often the office quietly reloads its data while the tab is visible. */
const REFRESH_EVERY_MS = 30_000;

const FONT_URL = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';

/**
 * The owner's back office at /admin (not linked anywhere, not indexed):
 * an overview, postcard review, the Approved record, wall clean-up, the Bin (rejected and deleted
 * items, restorable), publishing content, security alerts and account settings. It shows on its own, without the site's
 * navbar, footer or paint tools (see App), in a look of its own.
 */
@Component({
  selector: 'app-admin-page',
  imports: [FormsModule, NgTemplateOutlet, RouterLink, Icon, PostcardQueue, WallMarks, BinList, ContentPublish, AccountSettings, SecurityAlerts],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-page.html',
  styleUrl: './admin-page.scss',
})
export class AdminPage {
  protected readonly session = inject(AdminSession);
  protected readonly alerts = inject(PostcardAlerts);
  protected readonly apiUp = inject(ApiStatus).available();
  private readonly content = inject(ContentStore).content;

  protected readonly tabs: { id: Tab; label: string; icon: IconName }[] = [
    { id: 'overview', label: 'Overview', icon: 'overview' },
    { id: 'postcards', label: 'Postcards', icon: 'mail' },
    { id: 'approved', label: 'Approved', icon: 'check' },
    { id: 'walls', label: 'Walls', icon: 'brush' },
    { id: 'bin', label: 'Bin', icon: 'trash' },
    { id: 'content', label: 'Content', icon: 'edit' },
    { id: 'security', label: 'Security', icon: 'shield' },
    { id: 'account', label: 'Account', icon: 'user' },
  ];
  protected readonly tab = signal<Tab>('overview');
  protected readonly title = computed(() => this.tabs.find((t) => t.id === this.tab())?.label ?? '');
  protected readonly siteName = computed(() => `${this.content().name.trim().split(/\s+/)[0] || 'My'}'s Studio`);

  /** Counts for the Overview tiles and the sidebar badges. */
  protected readonly summary = signal<Summary | null>(null);
  /** Security alerts not yet opened (badge, banner and Overview tile). */
  protected readonly unseenSecurity = signal(0);
  protected readonly wallTotal = computed(() => {
    const w = this.summary()?.walls;
    return w ? w.mural + w.splashes : null;
  });
  protected readonly newestText = computed(() => {
    const at = this.summary()?.postcards.newestPending;
    return at ? `newest ${ago(at, this.now())}` : 'nothing waiting';
  });

  /** The live clock (ticks every second) and the auto-refresh. */
  protected readonly now = signal(Date.now());
  protected readonly clockText = computed(() =>
    new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
    }).format(this.now()),
  );
  /** Goes up on every refresh; the open tab's list reloads when it changes. */
  protected readonly refreshTick = signal(0);
  protected readonly lastUpdated = signal<number | null>(null);
  protected readonly refreshing = signal(false);
  protected readonly updatedText = computed(() => {
    const at = this.lastUpdated();
    return at ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(at) : '…';
  });
  private lastRefresh = 0;

  // Sign-in screen: signing in, or the recovery form (first set-up / forgotten password).
  protected readonly mode = signal<'signin' | 'recover'>('signin');
  /** Whether a login exists yet; null while checking (or if the check failed). */
  protected readonly setUp = signal<boolean | null>(null);
  protected readonly usernameInput = signal('');
  protected readonly passwordInput = signal('');
  protected readonly keyInput = signal('');
  protected readonly confirmInput = signal('');
  /** Which secret fields show their text (the eye button on each). */
  protected readonly shown = signal<Partial<Record<SecretField, boolean>>>({});
  protected readonly passwordMin = PASSWORD_MIN;
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  /** A sign-in lockout from the server: when it ends, and whether it covers this network or the whole site. */
  private readonly lock = signal<{ until: number; scope: 'network' | 'site' } | null>(null);
  /** Live countdown text while locked out. */
  protected readonly lockText = computed(() => {
    const lock = this.lock();
    if (!lock) return '';
    const wait = waitText(lock.until - this.now());
    return lock.scope === 'network'
      ? `Too many wrong tries from this network — please try again in ${wait}.`
      : `Too many wrong sign-ins on this site right now, so password sign-in is paused for ${wait}. If this is you, choose "Forgot password?" and use your recovery key.`;
  });
  /** A network lock blocks both forms; a site-wide lock only blocks signing in (the recovery form still works). */
  protected readonly submitLocked = computed(() => {
    const lock = this.lock();
    return !!lock && (lock.scope === 'network' || this.mode() === 'signin');
  });

  constructor() {
    const meta = inject(Meta);
    meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    const doc = inject(DOCUMENT);
    // One timer: the clock, the end of a sign-in lockout, and the auto-refresh.
    const clock = setInterval(() => {
      const now = Date.now();
      this.now.set(now);
      const lock = this.lock();
      if (lock && now >= lock.until) {
        this.lock.set(null);
        this.error.set('');
      }
      if (this.session.signedIn() && doc.visibilityState === 'visible' && now - this.lastRefresh >= REFRESH_EVERY_MS) {
        void this.refresh();
      }
    }, 1000);
    // Coming back to the tab: catch up straight away.
    const onWake = () => {
      if (doc.visibilityState === 'visible' && this.session.signedIn()) void this.refresh();
    };
    doc.addEventListener('visibilitychange', onWake);
    // A reload keeps the sign-in (see AdminSession); closing the tab forgets it.
    inject(DestroyRef).onDestroy(() => {
      meta.removeTag('name="robots"');
      clearInterval(clock);
      doc.removeEventListener('visibilitychange', onWake);
      // Leaving the admin page (e.g. "View site") signs out: coming back starts at the sign-in screen.
      this.session.logout();
    });
    loadFont(doc);

    if (this.apiUp) {
      void this.session.isSetUp().then((setUp) => {
        this.setUp.set(setUp);
        if (setUp === false) this.mode.set('recover');
      });
    }
    // Clicking the bell (even from inside the office) opens the Security tab when there are
    // security alerts, otherwise the Postcards tab.
    // (Before signing in, the request waits until the sign-in succeeds.)
    const opened = this.alerts.reviewRequests();
    effect(() => {
      if (this.session.signedIn()) untracked(() => void this.loadSummary());
    });
    effect(() => {
      if (this.alerts.reviewRequests() !== opened) untracked(() => this.openRequestedTab());
    });
  }

  /** Sidebar badge: waiting postcards and unread security alerts. */
  protected badge(id: Tab): number {
    if (id === 'postcards') return this.summary()?.postcards.pending ?? 0;
    if (id === 'security') return this.unseenSecurity();
    return 0;
  }

  protected async loadSummary(): Promise<void> {
    this.lastRefresh = Date.now();
    const res = await this.session.call<Summary>('/admin/summary');
    if (!res.ok) return;
    this.summary.set(res.data);
    this.lastUpdated.set(Date.now());
    if (this.tab() !== 'security') this.unseenSecurity.set(res.data.security.unseen);
  }

  /** Reloads the counts and the open tab's list (every 30 seconds, on returning to the tab, or by hand). */
  protected async refresh(): Promise<void> {
    if (this.refreshing()) return;
    this.refreshing.set(true);
    this.refreshTick.update((n) => n + 1);
    await this.loadSummary();
    this.refreshing.set(false);
  }

  protected securityRead(): void {
    this.unseenSecurity.set(0);
  }

  /** Opens the tab the bell asked for, once (a later visit starts on the Overview as usual). */
  private openRequestedTab(): void {
    if (!this.session.signedIn()) return;
    const requested = this.alerts.requestedTab();
    if (requested) this.tab.set(requested);
    this.alerts.requestedTab.set(null);
  }

  /** Shows the lockout with a countdown (the clock ticks it), greying out the button until it ends. */
  private startLock(until: number, scope: 'network' | 'site'): void {
    this.now.set(Date.now());
    this.lock.set({ until, scope });
  }

  protected canSubmit(): boolean {
    if (this.mode() === 'signin') return !!this.usernameInput().trim() && !!this.passwordInput();
    return !!this.keyInput().trim() && !!this.usernameInput().trim() && !!this.passwordInput() && !!this.confirmInput();
  }

  protected isShown(field: SecretField): boolean {
    return !!this.shown()[field];
  }

  protected toggleShown(field: SecretField): void {
    this.shown.update((s) => ({ ...s, [field]: !s[field] }));
  }

  protected switchMode(): void {
    this.mode.set(this.mode() === 'signin' ? 'recover' : 'signin');
    this.passwordInput.set('');
    this.confirmInput.set('');
    this.keyInput.set('');
    this.shown.set({});
    this.error.set('');
  }

  protected async submit(): Promise<void> {
    this.error.set('');
    const recovering = this.mode() === 'recover';
    if (recovering) {
      if (this.passwordInput().length < PASSWORD_MIN) {
        this.error.set(`Passwords need at least ${PASSWORD_MIN} characters.`);
        return;
      }
      if (this.passwordInput() !== this.confirmInput()) {
        this.error.set("The two passwords don't match.");
        return;
      }
    }
    this.busy.set(true);
    const res = recovering
      ? await this.session.recover({
          key: this.keyInput().trim(),
          username: this.usernameInput().trim(),
          password: this.passwordInput(),
        })
      : await this.session.login(this.usernameInput().trim(), this.passwordInput());
    this.busy.set(false);
    if (!res.ok) {
      this.error.set(res.reason);
      const retryAt = res.details?.['retryAt'];
      if (res.status === 429 && typeof retryAt === 'number') {
        this.startLock(retryAt, res.details?.['scope'] === 'site' ? 'site' : 'network');
      }
      // No login yet: creating one with the recovery key is the way in.
      if (res.status === 409) {
        this.setUp.set(false);
        this.mode.set('recover');
      }
      return;
    }
    this.passwordInput.set('');
    this.confirmInput.set('');
    this.keyInput.set('');
    this.shown.set({});
    this.setUp.set(true);
    this.mode.set('signin');
    this.tab.set('overview');
    if (this.alerts.requestedTab()) this.openRequestedTab();
  }
}

function loadFont(doc: Document): void {
  if (doc.getElementById('admin-font')) return;
  const link = doc.createElement('link');
  link.id = 'admin-font';
  link.rel = 'stylesheet';
  link.href = FONT_URL;
  doc.head.appendChild(link);
}

/** "12 minutes", "1 minute" or "45 seconds" until a lockout ends. */
function waitText(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds < 60) return seconds === 1 ? '1 second' : `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago". */
function ago(at: number, now: number): string {
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}
