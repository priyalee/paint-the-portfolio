import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Icon } from '@shared/ui/icon';
import { AdminSession } from '../admin-session';

const PASSWORD_MIN = 10;

/**
 * Sets or changes the owner's username and password. The first time (and
 * after a forgotten password) the owner signs in with the recovery key, so no
 * current password is asked for; otherwise it is.
 */
@Component({
  selector: 'app-account-settings',
  imports: [FormsModule, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (session.username(); as name) {
      <p>Signed in as <strong>{{ name }}</strong>.</p>
      @if (session.via() === 'key') {
        <p class="muted">You signed in with the recovery key, so you can set a new password without the old one.</p>
      }
    } @else {
      <p><strong>Set up your username and password.</strong></p>
      <p class="muted">
        From then on you sign in with them. Your old admin key stays as a recovery key, only for setting a
        new password if you ever forget it.
      </p>
    }

    <form class="account" (ngSubmit)="save()">
      <label>
        <span>Username</span>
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
      </label>
      <label>
        <span>{{ session.username() ? 'New password' : 'Password' }}</span>
        <input
          type="password"
          name="password"
          autocomplete="new-password"
          [ngModel]="password()"
          (ngModelChange)="password.set($event)"
          required
        />
        <small class="muted">At least {{ min }} characters. A short sentence works well.</small>
      </label>
      <label>
        <span>Type it again</span>
        <input
          type="password"
          name="confirm"
          autocomplete="new-password"
          [ngModel]="confirm()"
          (ngModelChange)="confirm.set($event)"
          required
        />
      </label>
      @if (needsCurrent()) {
        <label>
          <span>Current password</span>
          <input
            type="password"
            name="current"
            autocomplete="current-password"
            [ngModel]="current()"
            (ngModelChange)="current.set($event)"
            required
          />
        </label>
      }
      <div class="actions">
        <button type="submit" class="btn" [disabled]="busy()">
          <app-icon name="check" /> {{ busy() ? 'Saving…' : session.username() ? 'Save changes' : 'Create my login' }}
        </button>
      </div>
    </form>

    @if (message(); as m) {
      <p [class]="m.ok ? 'ok' : 'error'" role="status">{{ m.text }}</p>
    }
  `,
  styleUrl: './admin-panel.scss',
  styles: `
    .account {
      display: grid;
      gap: 14px;
      max-width: 420px;
    }
    label {
      display: grid;
      gap: 6px;
    }
    label > span {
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
    small {
      font-size: 0.8rem;
    }
  `,
})
export class AccountSettings {
  protected readonly session = inject(AdminSession);
  protected readonly min = PASSWORD_MIN;
  protected readonly username = signal(this.session.username() ?? '');
  protected readonly password = signal('');
  protected readonly confirm = signal('');
  protected readonly current = signal('');
  protected readonly busy = signal(false);
  protected readonly message = signal<{ ok: boolean; text: string } | null>(null);
  /** Changing an existing login needs the current password, unless signed in with the recovery key. */
  protected readonly needsCurrent = computed(() => !!this.session.username() && this.session.via() === 'password');

  protected async save(): Promise<void> {
    this.message.set(null);
    if (this.password().length < PASSWORD_MIN) {
      this.message.set({ ok: false, text: `Passwords need at least ${PASSWORD_MIN} characters.` });
      return;
    }
    if (this.password() !== this.confirm()) {
      this.message.set({ ok: false, text: "The two passwords don't match." });
      return;
    }
    this.busy.set(true);
    const res = await this.session.call<{ username: string }>('/admin/account', {
      method: 'PUT',
      body: {
        username: this.username(),
        password: this.password(),
        ...(this.needsCurrent() ? { currentPassword: this.current() } : {}),
      },
    });
    this.busy.set(false);
    if (!res.ok) {
      this.message.set({ ok: false, text: res.reason });
      return;
    }
    const first = !this.session.username();
    this.session.accountSaved(res.data.username);
    this.username.set(res.data.username);
    this.password.set('');
    this.confirm.set('');
    this.current.set('');
    this.message.set({
      ok: true,
      text: first
        ? `Saved. From now on, sign in as ${res.data.username} with your new password.`
        : 'Saved. Any other devices were signed out — sign in there with the new details.',
    });
  }
}
