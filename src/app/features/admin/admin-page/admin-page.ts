import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Meta } from '@angular/platform-browser';
import { ApiStatus } from '@core/api';
import { PostcardAlerts } from '@core/postcard-alerts';
import { Icon } from '@shared/ui/icon';
import { AdminSession } from '../admin-session';
import { AccountSettings } from '../components/account-settings';
import { ContentPublish } from '../components/content-publish';
import { PostcardQueue } from '../components/postcard-queue';
import { WallMarks } from '../components/wall-marks';

type Tab = 'postcards' | 'walls' | 'content' | 'account';

/**
 * The owner's back office at /admin (not linked anywhere, not indexed):
 * review postcards, clean up the walls and publish site content.
 */
@Component({
  selector: 'app-admin-page',
  imports: [FormsModule, Icon, PostcardQueue, WallMarks, ContentPublish, AccountSettings],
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
            <button type="submit" class="btn" [disabled]="busy() || !canSubmit()">
              {{ busy() ? 'Checking…' : 'Open the office' }}
            </button>
            <button type="button" class="link" (click)="switchMode()">
              {{ mode() === 'password' ? 'Forgot your password, or first time? Use the recovery key' : 'Back to username and password' }}
            </button>
            @if (error()) {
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

  constructor() {
    const meta = inject(Meta);
    meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    inject(DestroyRef).onDestroy(() => meta.removeTag('name="robots"'));
    if (this.apiUp) {
      void this.session.resume().then(() => {
        if (this.session.signedIn() && !this.session.username()) this.tab.set('account');
      });
    }
    // Clicking the postcard bell (even from inside the office) opens the Postcards tab.
    const opened = this.alerts.reviewRequests();
    effect(() => {
      if (this.alerts.reviewRequests() !== opened) this.tab.set('postcards');
    });
  }

  /** Switches the postcard bell on or off for this device. */
  protected async toggleBell(): Promise<void> {
    if (this.alerts.enabled()) this.alerts.switchOff();
    else await this.alerts.switchOn(this.session);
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
