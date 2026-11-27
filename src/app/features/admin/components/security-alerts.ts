import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { PostcardAlerts } from '@core/postcard-alerts';
import { Icon } from '@shared/ui/icon';
import { AdminSession } from '../admin-session';

interface SecurityEvent {
  id: number;
  kind: 'network-lock' | 'site-pause';
  /** Short tag for the network (from its salted hash): the same network always gets the same tag. */
  network: string;
  via: 'password' | 'key' | 'current-password';
  createdAt: number;
  seen: boolean;
}

/**
 * Security alerts: when a network was locked out after too many wrong sign-in
 * tries, or password sign-in was paused for the whole site. Opening this tab
 * marks them as read on every device (and the bell stops showing them).
 */
@Component({
  selector: 'app-security-alerts',
  imports: [DatePipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }
    @if (loading()) {
      <p class="muted">Loading…</p>
    } @else if (!events().length) {
      <p class="muted">No security alerts. Nobody has been locked out of the office.</p>
    } @else {
      <ul class="rows">
        @for (e of events(); track e.id) {
          <li>
            <span class="sec-icon" [class.serious]="e.kind === 'site-pause'"><app-icon name="shield" /></span>
            <span class="who">
              <b>{{ title(e) }}</b>
              <span class="muted">{{ detail(e) }} · {{ e.createdAt | date: 'd MMM, h:mm a' }}</span>
            </span>
            <span class="chip" [class.new]="!e.seen">{{ e.seen ? 'Read' : 'New' }}</span>
          </li>
        }
      </ul>
      <p class="muted">
        Wrong tries never reveal your password, and every lock lifts by itself. If these weren't you, a longer password
        makes guessing hopeless (Account).
      </p>
    }
  `,
  styleUrl: './admin-panel.scss',
  styles: `
    .sec-icon {
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      flex: none;
      border-radius: 12px;
      background: var(--warn-bg);
      color: var(--warn-text);
    }
    .sec-icon.serious {
      background: var(--error-bg);
      color: var(--error-text);
    }
  `,
})
export class SecurityAlerts {
  private readonly session = inject(AdminSession);
  private readonly alerts = inject(PostcardAlerts);
  /** Tells the admin page the alerts were read (to clear its badge and banner). */
  readonly read = output<void>();
  /** Goes up when the office refreshes: reload quietly. */
  readonly refresh = input(0);
  protected readonly events = signal<SecurityEvent[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  constructor() {
    void this.load();
    let first = true;
    effect(() => {
      this.refresh();
      if (first) {
        first = false;
        return;
      }
      untracked(() => void this.load());
    });
  }

  protected title(e: SecurityEvent): string {
    return e.kind === 'site-pause'
      ? 'Password sign-in was paused for everyone'
      : 'A network was locked out after 10 wrong tries';
  }

  protected detail(e: SecurityEvent): string {
    if (e.kind === 'site-pause') return '50 wrong tries in an hour from different networks — password sign-in was paused (a reset with your recovery key still works)';
    const tried = e.via === 'key' ? 'the recovery key' : e.via === 'current-password' ? 'your current password (Account tab)' : 'the password';
    return `Network #${e.network} · guessing ${tried}`;
  }

  private async load(): Promise<void> {
    const res = await this.session.call<{ events: SecurityEvent[]; unseen: number }>('/admin/security');
    this.loading.set(false);
    if (!res.ok) {
      this.error.set(res.reason);
      return;
    }
    this.events.set(res.data.events);
    if (res.data.unseen > 0) {
      // Shown now: mark them read everywhere (the "New" tags stay until the next visit).
      const seen = await this.session.call('/admin/security/seen', { method: 'POST' });
      if (seen.ok) {
        this.alerts.securityRead();
        this.read.emit();
      }
    }
  }
}
