import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PostcardAlerts } from '@core/postcard-alerts';
import { Icon } from '@shared/ui/icon';
import { AdminSession } from '../admin-session';

export const PASSWORD_MIN = 10;

interface AccountInfo {
  username: string | null;
  passwordChangedAt: number | null;
  signedInAt: number;
  otherDevices: number;
}

type Message = { ok: boolean; text: string } | null;
type SecretField = 'password' | 'confirm' | 'current';

/**
 * The Account tab, laid out like a normal account page: the sign-in's details
 * and other signed-in devices, one form to change the username and/or the
 * password (needs the current password), how recovery works, and the bell on
 * this device. A forgotten password is reset from the sign-in screen, not here.
 * Every row uses the same two columns (label | value), so it all lines up.
 * Each password box has an eye button to show or hide what was typed.
 */
@Component({
  selector: 'app-account-settings',
  imports: [FormsModule, NgTemplateOutlet, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- The show/hide button inside each password box. -->
    <ng-template #eye let-field let-what="what" let-off="off">
      <button
        type="button"
        class="eye"
        [disabled]="!!off"
        (click)="toggleShown(field)"
        [attr.aria-pressed]="isShown(field)"
        [attr.aria-label]="(isShown(field) ? 'Hide ' : 'Show ') + what"
        [title]="(isShown(field) ? 'Hide ' : 'Show ') + what"
      >
        <app-icon [name]="isShown(field) ? 'eye-off' : 'eye'" />
      </button>
    </ng-template>

    <section class="block">
      <h3>Sign-in</h3>
      <div class="row">
        <span class="label">Password</span>
        <span class="value">{{ info()?.passwordChangedAt ? 'Last changed ' + date(info()!.passwordChangedAt!) : '…' }}</span>
      </div>
      <div class="row">
        <span class="label">This device</span>
        <span class="value">{{ info() ? 'Signed in ' + date(info()!.signedInAt) : '…' }}</span>
      </div>
      <div class="row">
        <span class="label">Other devices</span>
        <span class="value with-action">
          <span>{{ devicesText() }}</span>
          @if (info()?.otherDevices) {
            <button type="button" class="ab" (click)="signOutOthers()" [disabled]="busy() === 'devices'">
              <app-icon name="logout" /> {{ busy() === 'devices' ? 'Signing out…' : 'Sign them out' }}
            </button>
          }
        </span>
      </div>
      @if (devicesMessage(); as m) {
        <div class="row">
          <span></span>
          <p [class]="m.ok ? 'ok' : 'error'" role="status">{{ m.text }}</p>
        </div>
      }
    </section>

    <section class="block">
      <h3>Change username or password</h3>
      <form (ngSubmit)="save()">
        <label class="row">
          <span class="label">Username</span>
          <span class="value">
            <input
              name="username"
              autocomplete="username"
              autocapitalize="none"
              spellcheck="false"
              [ngModel]="username()"
              (ngModelChange)="username.set($event)"
              required
            />
            <small class="muted">3–32 letters, numbers, dots, dashes or underscores.</small>
          </span>
        </label>
        <label class="row">
          <span class="label">New password</span>
          <span class="value">
            <span class="secret">
              <input
                [type]="isShown('password') ? 'text' : 'password'"
                name="password"
                autocomplete="new-password"
                [ngModel]="password()"
                (ngModelChange)="password.set($event)"
              />
              <ng-container *ngTemplateOutlet="eye; context: { $implicit: 'password', what: 'new password' }" />
            </span>
            <small class="muted">Leave empty to keep your password. At least {{ min }} characters.</small>
          </span>
        </label>
        <label class="row">
          <span class="label">Type it again</span>
          <span class="value">
            <span class="secret">
              <input
                [type]="isShown('confirm') ? 'text' : 'password'"
                name="confirm"
                autocomplete="new-password"
                [ngModel]="confirm()"
                (ngModelChange)="confirm.set($event)"
                [disabled]="!password()"
              />
              <ng-container *ngTemplateOutlet="eye; context: { $implicit: 'confirm', what: 'password', off: !password() }" />
            </span>
          </span>
        </label>
        <label class="row">
          <span class="label">Current password</span>
          <span class="value">
            <span class="secret">
              <input
                [type]="isShown('current') ? 'text' : 'password'"
                name="current"
                autocomplete="current-password"
                [ngModel]="current()"
                (ngModelChange)="current.set($event)"
                required
              />
              <ng-container *ngTemplateOutlet="eye; context: { $implicit: 'current', what: 'current password' }" />
            </span>
            <small class="muted">Needed to save any change.</small>
          </span>
        </label>
        <div class="row">
          <span></span>
          <span class="value">
            <button type="submit" class="ab primary save" [disabled]="busy() === 'save'">
              <app-icon name="check" /> {{ busy() === 'save' ? 'Saving…' : 'Save changes' }}
            </button>
            @if (message(); as m) {
              <p [class]="m.ok ? 'ok' : 'error'" role="status">{{ m.text }}</p>
            }
          </span>
        </div>
      </form>
    </section>

    <section class="block">
      <h3>Forgot your password?</h3>
      <p class="muted">
        Sign out and choose <b>Forgot password?</b> on the sign-in screen. It asks for your recovery key: the
        <code>ADMIN_KEY</code> secret in Cloudflare (Workers &amp; Pages → your project → Settings → Variables and
        secrets).
      </p>
    </section>

    <section class="block bell-row">
      <span class="who">
        <b>Bell on this device</b>
        <span class="muted">Shows in the corner of the site when postcards or security alerts need you.</span>
      </span>
      <button
        type="button"
        class="switch"
        role="switch"
        [attr.aria-checked]="alerts.enabled()"
        [attr.aria-label]="'Bell on this device: ' + (alerts.enabled() ? 'on' : 'off')"
        (click)="toggleBell()"
      ></button>
    </section>
  `,
  styleUrl: './admin-panel.scss',
  styles: `
    :host {
      gap: 0;
    }
    .block {
      display: grid;
      gap: 4px;
      padding: 18px 0;
      border-top: 1px dashed var(--line);
    }
    .block:first-child {
      padding-top: 4px;
      border-top: 0;
    }
    h3 {
      margin: 0 0 6px;
      font-family: inherit;
      font-size: 1rem;
      font-weight: 800;
    }
    form {
      display: grid;
      gap: 4px;
    }
    /* Label column | value column, the same on every row. */
    .row {
      display: grid;
      grid-template-columns: 150px minmax(0, 420px);
      gap: 4px 20px;
      align-items: start;
      padding: 6px 0;
    }
    .label {
      padding-top: 12px;
      color: var(--muted);
      font-size: 0.85rem;
      font-weight: 700;
    }
    .value {
      display: grid;
      gap: 6px;
      min-height: 44px;
      align-content: center;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .with-action {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
    }
    input {
      width: 100%;
      height: 44px;
      box-sizing: border-box;
      padding: 0 14px;
      border: 2px solid var(--field-line);
      border-radius: 14px;
      background: var(--field);
      color: var(--text);
      font: inherit;
      font-weight: 400;
    }
    input:focus {
      outline: none;
      border-color: var(--focus);
    }
    input:disabled {
      background: var(--field-off);
    }
    /* A password box with its show/hide button sitting inside the right edge. */
    .secret {
      position: relative;
      display: grid;
    }
    .secret input {
      padding-right: 48px;
    }
    /* Edge's own reveal button would double ours. */
    .secret input::-ms-reveal {
      display: none;
    }
    .eye {
      position: absolute;
      top: 50%;
      right: 6px;
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      padding: 0;
      border: 0;
      border-radius: 10px;
      background: none;
      color: var(--muted);
      cursor: pointer;
      transform: translateY(-50%);
    }
    .eye:hover {
      color: var(--text);
    }
    .eye:focus-visible {
      outline: 2px solid var(--focus);
      outline-offset: -2px;
    }
    .eye:disabled {
      opacity: 0.4;
      cursor: default;
    }
    small {
      font-size: 0.8rem;
      font-weight: 400;
    }
    .save {
      justify-self: start;
    }
    code {
      padding: 1px 6px;
      border-radius: 6px;
      background: var(--purple-soft);
      color: var(--soft-text);
    }
    .bell-row {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .switch {
      position: relative;
      width: 46px;
      height: 26px;
      flex: none;
      border: 0;
      border-radius: 99px;
      background: var(--switch-off);
      cursor: pointer;
      transition: background 0.2s;
    }
    .switch::after {
      content: '';
      position: absolute;
      top: 3px;
      left: 3px;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: #fff;
      transition: transform 0.2s;
    }
    .switch[aria-checked='true'] {
      background: var(--go);
    }
    .switch[aria-checked='true']::after {
      transform: translateX(20px);
    }
    /* Phones: the label sits above its value. */
    @media (max-width: 560px) {
      .row {
        grid-template-columns: minmax(0, 1fr);
        gap: 6px;
      }
      .row > span:empty {
        display: none;
      }
      .label {
        padding-top: 0;
      }
      .value {
        min-height: 0;
      }
    }
  `,
})
export class AccountSettings {
  protected readonly session = inject(AdminSession);
  protected readonly alerts = inject(PostcardAlerts);
  protected readonly min = PASSWORD_MIN;
  protected readonly info = signal<AccountInfo | null>(null);
  /** What is saving right now. */
  protected readonly busy = signal<'save' | 'devices' | null>(null);

  protected readonly username = signal(this.session.username() ?? '');
  protected readonly password = signal('');
  protected readonly confirm = signal('');
  protected readonly current = signal('');
  /** Which password boxes show their text. */
  protected readonly shown = signal<Partial<Record<SecretField, boolean>>>({});
  protected readonly message = signal<Message>(null);
  protected readonly devicesMessage = signal<Message>(null);

  constructor() {
    void this.load();
  }

  protected devicesText(): string {
    const n = this.info()?.otherDevices;
    if (n === undefined) return '…';
    if (n === 0) return 'None';
    return `${n} other ${n === 1 ? 'device is' : 'devices are'} signed in`;
  }

  protected date(at: number): string {
    return new Intl.DateTimeFormat(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(at);
  }

  protected isShown(field: SecretField): boolean {
    return !!this.shown()[field];
  }

  protected toggleShown(field: SecretField): void {
    this.shown.update((s) => ({ ...s, [field]: !s[field] }));
  }

  /** Switches the corner bell on or off for this device. */
  protected async toggleBell(): Promise<void> {
    if (this.alerts.enabled()) this.alerts.switchOff();
    else await this.alerts.switchOn(this.session);
  }

  /** Saves a new username and/or password, after checking the current password. */
  protected async save(): Promise<void> {
    this.message.set(null);
    const username = this.username().trim().toLowerCase();
    const password = this.password();
    if (username === this.session.username() && !password) {
      this.message.set({ ok: false, text: 'Nothing to save: change the username or type a new password.' });
      return;
    }
    if (password && password.length < PASSWORD_MIN) {
      this.message.set({ ok: false, text: `Passwords need at least ${PASSWORD_MIN} characters.` });
      return;
    }
    if (password && password !== this.confirm()) {
      this.message.set({ ok: false, text: "The two new passwords don't match." });
      return;
    }
    if (!this.current()) {
      this.message.set({ ok: false, text: 'Type your current password to save.' });
      return;
    }
    this.busy.set('save');
    const res = await this.session.call<{ username: string }>('/admin/account', {
      method: 'PUT',
      body: { currentPassword: this.current(), username, ...(password ? { password } : {}) },
    });
    this.busy.set(null);
    if (!res.ok) {
      this.message.set({ ok: false, text: res.reason });
      return;
    }
    this.session.accountSaved(res.data.username, !!password);
    this.username.set(res.data.username);
    this.password.set('');
    this.confirm.set('');
    this.current.set('');
    this.shown.set({});
    this.message.set({
      ok: true,
      text: password ? 'Saved. Any other devices were signed out.' : `Saved. Sign in as ${res.data.username} from now on.`,
    });
    void this.load();
  }

  protected async signOutOthers(): Promise<void> {
    this.devicesMessage.set(null);
    this.busy.set('devices');
    const res = await this.session.call('/admin/sessions/others', { method: 'POST' });
    this.busy.set(null);
    this.devicesMessage.set(
      res.ok ? { ok: true, text: 'Every other device was signed out.' } : { ok: false, text: res.reason },
    );
    void this.load();
  }

  private async load(): Promise<void> {
    const res = await this.session.call<AccountInfo>('/admin/account');
    if (res.ok) this.info.set(res.data);
  }
}
