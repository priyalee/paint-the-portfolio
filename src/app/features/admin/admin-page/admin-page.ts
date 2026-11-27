import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Meta } from '@angular/platform-browser';
import { ApiStatus } from '@core/api';
import { PostcardAlerts } from '@core/postcard-alerts';
import { Icon } from '@shared/ui/icon';
import { AdminSession } from '../admin-session';
import { AccountSettings } from '../components/account-settings';
import { ContentPublish } from '../components/content-publish';
import { SecurityAlerts } from '../components/security-alerts';
import { PostcardQueue } from '../components/postcard-queue';
import { WallMarks } from '../components/wall-marks';

type Tab = 'postcards' | 'walls' | 'content' | 'account' | 'security';

/**
 * The owner's back office at /admin (not linked anywhere, not indexed):
 * review postcards, clean up the walls and publish site content.
 */
@Component({
  selector: 'app-admin-page',
  imports: [FormsModule, Icon, PostcardQueue, WallMarks, ContentPublish, AccountSettings, SecurityAlerts],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="section">
      <div class="container narrow">
        <header class="section-head">
          <span class="eyebrow">Studio office</span>
          <h2>Behind the <em>easel</em></h2>
        </header>

        @if (!apiUp) {
          <div class="card panel">
            <h3>The backend isn't running here</h3>
            <p class="muted">
              The admin works on the live site, or locally with <code>npm run api</code> (see README).
            </p>
          </div>
        } @else if (!session.signedIn()) {
          <form class="card panel login" (ngSubmit)="login()">
            @if (mode() === 'password') {
              <label>
                <span>Username</span>
                <input
                  name="username"
                  autocomplete="username"
                  autocapitalize="none"
                  spellcheck="false"
                  [ngModel]="usernameInput()"
                  (ngModelChange)="usernameInput.set($event)"
                  required
                />
              </label>
              <label>
                <span>Password</span>
                <input
                  type="password"
                  name="password"
                  autocomplete="current-password"
                  [ngModel]="passwordInput()"
                  (ngModelChange)="passwordInput.set($event)"
                  required
                />
              </label>
            } @else {
              <p class="muted">
                The recovery key is your old admin key. It only signs you in to set up your username and password,
                or to choose a new password if you forgot it.
              </p>
              <label>
                <span>Recovery key</span>
                <input
                  type="password"
                  name="key"
                  autocomplete="off"
                  [ngModel]="keyInput()"
                  (ngModelChange)="keyInput.set($event)"
                  required
                />
              </label>
            }
            <button type="submit" class="btn" [disabled]="busy() || !canSubmit() || submitLocked()">
              {{ busy() ? 'Checking…' : 'Open the office' }}
            </button>
            <button type="button" class="link" (click)="switchMode()">
              {{ mode() === 'password' ? 'Forgot your password, or first time? Use the recovery key' : 'Back to username and password' }}
            </button>
            @if (lockText(); as text) {
              <p class="error" role="alert">{{ text }}</p>
            } @else if (error()) {
              <p class="error" role="alert">{{ error() }}</p>
            }
          </form>
        } @else {
          <nav class="tabs" aria-label="Admin sections">
            <button type="button" [class.active]="tab() === 'postcards'" (click)="tab.set('postcards')">
              <app-icon name="mail" /> Postcards
            </button>
            <button type="button" [class.active]="tab() === 'walls'" (click)="tab.set('walls')">
              <app-icon name="brush" /> Walls
            </button>
            <button type="button" [class.active]="tab() === 'content'" (click)="tab.set('content')">
              <app-icon name="edit" /> Content
            </button>
            <button type="button" [class.active]="tab() === 'account'" (click)="tab.set('account')">
              <app-icon name="user" /> Account
            </button>
            <button type="button" [class.active]="tab() === 'security'" (click)="tab.set('security')">
              <app-icon name="shield" /> Security
              @if (unseenSecurity()) {
                <span class="badge" [attr.aria-label]="unseenSecurity() + ' new'">{{ unseenSecurity() }}</span>
              }
            </button>
            <button
              type="button"
              class="bell"
              [attr.aria-pressed]="alerts.enabled()"
              (click)="toggleBell()"
              title="The postcard bell shows on this device when postcards are waiting"
            >
              <app-icon name="bell" /> Bell on this device: {{ alerts.enabled() ? 'on' : 'off' }}
            </button>
            <button type="button" class="out" (click)="session.logout()">Sign out</button>
          </nav>

          @if (unseenSecurity() && tab() !== 'security') {
            <div class="alert-banner" role="status">
              <app-icon name="shield" />
              <span>
                <strong>{{ unseenSecurity() }} new security alert{{ unseenSecurity() === 1 ? '' : 's' }}</strong>
                — someone got the sign-in wrong too many times.
              </span>
              <button type="button" class="btn btn-ghost" (click)="tab.set('security')">View</button>
            </div>
          }

          <div class="card panel">
            @switch (tab()) {
              @case ('postcards') {
                <app-postcard-queue />
              }
              @case ('walls') {
                <app-wall-marks />
              }
              @case ('content') {
                <app-content-publish />
              }
              @case ('account') {
                <app-account-settings />
              }
              @case ('security') {
                <app-security-alerts (read)="unseenSecurity.set(0)" />
              }
            }
          </div>
        }
      </div>
    </section>
  `,
  styles: `
    .narrow {
      max-width: 980px;
    }
    .panel {
      display: grid;
      gap: 14px;
      padding: clamp(16px, 3vw, 28px);
    }
    .panel h3 {
      margin: 0;
    }
    .muted {
      margin: 0;
      color: var(--muted);
    }
    .login {
      max-width: 420px;
    }
    label {
      display: grid;
      gap: 6px;
    }
    label span {
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--muted);
    }
    input {
      height: 46px;
      padding: 0 14px;
      border: 2px solid var(--ink);
      border-radius: 12px;
      background: var(--paper);
      color: var(--ink);
      font: inherit;
    }
    .link {
      justify-self: start;
      padding: 0;
      border: 0;
      background: none;
      color: var(--muted);
      font: inherit;
      font-size: 0.9rem;
      text-decoration: underline;
      text-underline-offset: 3px;
      cursor: pointer;
    }
    .error {
      margin: 0;
      padding: 10px 14px;
      border-radius: 10px;
      background: #c0392b;
      color: #fff;
    }
    .badge {
      margin-left: 6px;
      padding: 0 7px;
      border-radius: 99px;
      background: #d9480f;
      color: #fff;
      font-size: 0.75rem;
      font-weight: 700;
    }
    .alert-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 14px;
      margin-bottom: 18px;
      padding: 12px 16px;
      border: 2px solid var(--ink);
      border-radius: 14px;
      background: #fdebd0;
      color: #161513;
    }
    .alert-banner span {
      flex: 1 1 220px;
    }
    .alert-banner .btn {
      color: #161513;
      border-color: #161513;
    }
    .tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 18px;
    }
    .tabs button {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 42px;
      padding: 0 18px;
      border: 2px solid var(--ink);
      border-radius: 999px;
      background: var(--paper);
      color: var(--ink);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .tabs button.active {
      background: var(--ink);
      color: var(--paper);
    }
    .tabs .bell {
      margin-left: auto;
      border-style: dashed;
    }
    .tabs .bell[aria-pressed='true'] {
      border-style: solid;
    }
    .tabs .out {
      border-style: dashed;
    }
  `,
})
export class AdminPage {
  protected readonly session = inject(AdminSession);
  protected readonly alerts = inject(PostcardAlerts);
  protected readonly apiUp = inject(ApiStatus).available();
  protected readonly tab = signal<Tab>('postcards');
  protected readonly mode = signal<'password' | 'key'>('password');
  protected readonly usernameInput = signal('');
  protected readonly passwordInput = signal('');
  protected readonly keyInput = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  /** Security alerts not yet opened (badge on the Security tab, banner above the panel). */
  protected readonly unseenSecurity = signal(0);
  /** A sign-in lockout from the server: when it ends, and whether it covers this network or the whole site. */
  private readonly lock = signal<{ until: number; scope: 'network' | 'site' } | null>(null);
  private readonly now = signal(Date.now());
  private lockTimer?: ReturnType<typeof setInterval>;
  /** Live countdown text while locked out. */
  protected readonly lockText = computed(() => {
    const lock = this.lock();
    if (!lock) return '';
    const wait = waitText(lock.until - this.now());
    return lock.scope === 'network'
      ? `Too many wrong tries from this network — please try again in ${wait}.`
      : `Too many wrong sign-ins on this site right now, so password sign-in is paused for ${wait}. You can still sign in with your recovery key.`;
  });
  /** A network lock blocks both ways in; a site-wide lock only blocks the password (the recovery key still works). */
  protected readonly submitLocked = computed(() => {
    const lock = this.lock();
    return !!lock && (lock.scope === 'network' || this.mode() === 'password');
  });

  constructor() {
    const meta = inject(Meta);
    meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    inject(DestroyRef).onDestroy(() => {
      meta.removeTag('name="robots"');
      clearInterval(this.lockTimer);
    });
    if (this.apiUp) {
      void this.session.resume().then(() => {
        if (this.session.signedIn() && !this.session.username()) this.tab.set('account');
      });
    }
    // Clicking the bell (even from inside the office) opens the Security tab when there are
    // security alerts, otherwise the Postcards tab.
    const opened = this.alerts.reviewRequests();
    // Arriving from the bell with security alerts waiting: start on the Security tab.
    if (this.alerts.requestedTab() === 'security') this.openRequestedTab();
    effect(() => {
      if (this.session.signedIn()) void this.loadSecurityCount();
    });
    effect(() => {
      if (this.alerts.reviewRequests() !== opened) untracked(() => this.openRequestedTab());
    });
  }

  /** Switches the postcard bell on or off for this device. */
  protected async toggleBell(): Promise<void> {
    if (this.alerts.enabled()) this.alerts.switchOff();
    else await this.alerts.switchOn(this.session);
  }

  /** Opens the tab the bell asked for, once (a later visit starts on Postcards as usual). */
  private openRequestedTab(): void {
    this.tab.set(this.alerts.requestedTab());
    this.alerts.requestedTab.set('postcards');
  }

  private async loadSecurityCount(): Promise<void> {
    const res = await this.session.call<{ unseen: number }>('/admin/security');
    if (res.ok && this.tab() !== 'security') this.unseenSecurity.set(res.data.unseen);
  }

  /** Shows the lockout with a countdown, greying out the button until it ends. */
  private startLock(until: number, scope: 'network' | 'site'): void {
    clearInterval(this.lockTimer);
    this.now.set(Date.now());
    this.lock.set({ until, scope });
    this.lockTimer = setInterval(() => {
      this.now.set(Date.now());
      if (Date.now() >= until) {
        clearInterval(this.lockTimer);
        this.lock.set(null);
        this.error.set('');
      }
    }, 1000);
  }

  protected canSubmit(): boolean {
    return this.mode() === 'key' ? !!this.keyInput().trim() : !!this.usernameInput().trim() && !!this.passwordInput();
  }

  protected switchMode(): void {
    this.mode.set(this.mode() === 'password' ? 'key' : 'password');
    this.error.set('');
  }

  protected async login(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    const res = await this.session.login(
      this.mode() === 'key'
        ? { key: this.keyInput().trim() }
        : { username: this.usernameInput().trim(), password: this.passwordInput() },
    );
    this.busy.set(false);
    if (!res.ok) {
      this.error.set(res.reason);
      const retryAt = res.details?.['retryAt'];
      if (res.status === 429 && typeof retryAt === 'number') {
        this.startLock(retryAt, res.details?.['scope'] === 'site' ? 'site' : 'network');
      }
      // No username and password yet: the recovery key is the way in.
      if (res.status === 409) this.mode.set('key');
      return;
    }
    this.passwordInput.set('');
    this.keyInput.set('');
    // First time in: go straight to setting up the username and password.
    if (!res.data.username) this.tab.set('account');
  }
}

/** "12 minutes", "1 minute" or "45 seconds" until a lockout ends. */
function waitText(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds < 60) return seconds === 1 ? '1 second' : `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}
