import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { PostcardAlerts } from '@core/postcard-alerts';
import { FlipCard } from '@shared/ui/flip-card';
import { Icon } from '@shared/ui/icon';
import { AdminSession } from '../admin-session';
import { ConfirmButton } from './confirm-button';

type Kind = 'postcard' | 'mural' | 'splash';
type Filter = 'all' | 'postcards' | 'marks';

interface BinItem {
  kind: Kind;
  id: string;
  /** rejected: a postcard you hid (no time limit); deleted: removed, cleared after keepDays. */
  state: 'rejected' | 'deleted';
  createdAt: number;
  deletedAt?: number;
  purgeAt?: number;
  // Postcards
  from?: string;
  message?: string;
  /** Where a deleted postcard was: pending, approved or hidden. */
  was?: string;
  imageUrl?: string;
  backUrl?: string | null;
  src?: string | null;
  backSrc?: string | null;
  // Wall marks
  name?: string;
  place?: string;
  color?: string;
  label?: string;
}

const WHERE: Record<string, string> = {
  pending: 'the waiting list',
  approved: 'the rack',
  hidden: 'the rejected postcards',
};

/**
 * The Bin: rejected postcards and everything deleted from Postcards and Walls.
 * Each item can be restored (back where it was) or deleted for good; deleted
 * items are cleared by the server after keepDays.
 */
@Component({
  selector: 'app-bin-list',
  imports: [DatePipe, FlipCard, Icon, ConfirmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bar">
      <div class="seg" role="tablist" aria-label="What to show">
        @for (f of filters; track f.id) {
          <button
            type="button"
            role="tab"
            [class.on]="filter() === f.id"
            [attr.aria-selected]="filter() === f.id"
            (click)="filter.set(f.id)"
          >
            {{ f.label }} {{ countOf(f.id) }}
          </button>
        }
      </div>
      <span class="grow"></span>
      @if (items().length) {
        <app-confirm-button [label]="'Empty bin (' + items().length + ')'" (confirmed)="empty()" />
      }
    </div>
    <p class="muted">
      Deleted items are cleared for good after {{ keepDays() }} days. Rejected postcards stay until
      you restore or delete them.
    </p>

    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="ok" role="status">{{ notice() }}</p>
    }

    @if (loading()) {
      <p class="muted">Loading…</p>
    } @else if (!shown().length) {
      <p class="muted">The bin is empty.</p>
    } @else {
      <ul class="rows">
        @for (it of shown(); track it.kind + it.id) {
          <li>
            @if (it.kind === 'postcard') {
              <button
                type="button"
                class="thumb"
                (click)="open.set(open() === it.id ? null : it.id)"
                [attr.aria-expanded]="open() === it.id"
                [attr.aria-label]="'Show the postcard from ' + it.from + ' full size'"
              >
                @if (it.src) {
                  <img [src]="it.src" alt="" />
                } @else {
                  <span>No image</span>
                }
              </button>
            } @else {
              <span class="dot" [style.background]="it.color"></span>
            }
            <span class="who">
              <b>
                {{ it.kind === 'postcard' ? it.from : it.name }}
                <span class="tag" [class.rejected]="it.state === 'rejected'">{{ tagOf(it) }}</span>
              </b>
              <span class="muted">
                @if (it.kind === 'postcard') {
                  “{{ it.message || 'Wish you were here!' }}” · sent
                  {{ it.createdAt | date: 'd MMM, h:mm a' }}
                } @else {
                  {{ it.label }}{{ it.place ? ' · ' + it.place : '' }} · painted
                  {{ it.createdAt | date: 'd MMM, h:mm a' }}
                }
                @if (it.state === 'deleted' && it.deletedAt) {
                  · deleted {{ it.deletedAt | date: 'd MMM, h:mm a' }} · cleared in
                  {{ daysLeft(it) }}
                }
              </span>
            </span>
            <span class="actions">
              <button
                type="button"
                class="ab go"
                (click)="restore(it)"
                [disabled]="busy() === it.kind + it.id"
              >
                <app-icon name="undo" /> Restore
              </button>
              <app-confirm-button label="Delete forever" (confirmed)="remove(it)" />
            </span>
            @if (open() === it.id && it.src) {
              <div class="full">
                <app-flip-card
                  [front]="it.src"
                  [back]="it.backSrc ?? null"
                  [alt]="'Postcard from ' + it.from"
                />
                <p class="muted">Click the card to turn it over.</p>
              </div>
            }
          </li>
        }
      </ul>
    }
  `,
  styles: `
    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .grow {
      flex: 1;
    }
    .tag {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 8px;
      border-radius: 99px;
      background: var(--error-bg);
      color: var(--error-text);
      font-size: 0.75rem;
      font-weight: 700;
      vertical-align: 1px;
    }
    .tag.rejected {
      background: var(--seg);
      color: var(--muted);
    }
    .thumb {
      display: grid;
      place-items: center;
      width: 84px;
      height: 56px;
      flex: none;
      padding: 0;
      overflow: hidden;
      border: 0;
      border-radius: 14px;
      background: var(--purple-soft);
      color: var(--muted);
      font: inherit;
      font-size: 0.75rem;
      cursor: zoom-in;
    }
    .thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .full {
      display: grid;
      gap: 8px;
      justify-items: center;
      width: 100%;
      padding: 8px 0 4px;
    }
    .full app-flip-card {
      width: min(100%, 520px);
    }
  `,
  styleUrl: './admin-panel.scss',
})
export class BinList {
  private readonly session = inject(AdminSession);
  private readonly alerts = inject(PostcardAlerts);
  /** Something was restored or deleted (so the Overview counts can refresh). */
  readonly changed = output<void>();
  /** Goes up when the office refreshes: reload quietly. */
  readonly refresh = input(0);
  protected readonly filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'postcards', label: 'Postcards' },
    { id: 'marks', label: 'Wall marks' },
  ];
  protected readonly filter = signal<Filter>('all');
  protected readonly items = signal<BinItem[]>([]);
  protected readonly shown = computed(() => {
    const f = this.filter();
    return f === 'all'
      ? this.items()
      : this.items().filter((i) => (f === 'postcards') === (i.kind === 'postcard'));
  });
  protected readonly keepDays = signal(30);
  protected readonly open = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal<string | null>(null);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  private urls: string[] = [];
  private loadId = 0;

  constructor() {
    void this.load();
    let first = true;
    effect(() => {
      this.refresh();
      if (first) {
        first = false;
        return;
      }
      untracked(() => void this.load(true));
    });
    inject(DestroyRef).onDestroy(() => {
      this.loadId++;
      this.revoke();
    });
  }

  protected countOf(f: Filter): number {
    return f === 'all'
      ? this.items().length
      : this.items().filter((i) => (f === 'postcards') === (i.kind === 'postcard')).length;
  }

  protected tagOf(it: BinItem): string {
    if (it.state === 'rejected') return 'Rejected';
    if (it.kind === 'postcard' && it.was === 'approved') return 'Deleted from the rack';
    if (it.kind === 'postcard' && it.was === 'hidden') return 'Deleted (was rejected)';
    return 'Deleted';
  }

  protected daysLeft(it: BinItem): string {
    const days = Math.max(0, Math.ceil(((it.purgeAt ?? 0) - Date.now()) / 86_400_000));
    return days <= 1 ? 'less than a day' : `${days} days`;
  }

  protected async restore(it: BinItem): Promise<void> {
    this.error.set('');
    this.notice.set('');
    this.busy.set(it.kind + it.id);
    const res = await this.session.call<{ restoredTo: string }>(
      `/admin/bin/${it.kind}/${it.id}/restore`,
      { method: 'POST' },
    );
    this.busy.set(null);
    if (!res.ok) return this.error.set(res.reason);
    this.drop(it);
    const name =
      it.kind === 'postcard'
        ? `The postcard from ${it.from}`
        : `${it.name}'s ${it.kind === 'mural' ? 'mural shape' : 'splash'}`;
    this.notice.set(
      `${name} is back on ${it.kind === 'postcard' ? (WHERE[res.data.restoredTo] ?? 'the waiting list') : 'the wall'}.`,
    );
    void this.alerts.refresh();
    this.changed.emit();
  }

  protected async remove(it: BinItem): Promise<void> {
    this.error.set('');
    this.notice.set('');
    const res = await this.session.call(`/admin/bin/${it.kind}/${it.id}`, { method: 'DELETE' });
    if (!res.ok) return this.error.set(res.reason);
    this.drop(it);
    this.notice.set('Deleted for good.');
    this.changed.emit();
  }

  protected async empty(): Promise<void> {
    this.error.set('');
    this.notice.set('');
    const res = await this.session.call('/admin/bin', { method: 'DELETE' });
    if (!res.ok) return this.error.set(res.reason);
    this.revoke();
    this.items.set([]);
    this.notice.set('The bin is empty. Everything in it was deleted for good.');
    this.changed.emit();
  }

  private drop(it: BinItem): void {
    this.items.update((list) => list.filter((i) => !(i.kind === it.kind && i.id === it.id)));
  }

  /** Loads the bin. Pictures already downloaded are reused; `quiet` keeps the list on a failed background refresh. */
  private async load(quiet = false): Promise<void> {
    const id = ++this.loadId;
    if (!quiet) {
      this.loading.set(true);
      this.error.set('');
    }
    const res = await this.session.call<{ items: BinItem[]; keepDays: number }>('/admin/bin');
    if (id !== this.loadId) return;
    if (!res.ok) {
      if (!quiet) this.error.set(res.reason);
      this.loading.set(false);
      return;
    }
    this.keepDays.set(res.data.keepDays);
    const known = new Map(this.items().map((i) => [i.kind + i.id + (i.imageUrl ?? ''), i]));
    const fresh: string[] = [];
    const items = await Promise.all(
      res.data.items.map(async (it) => {
        if (it.kind !== 'postcard' || !it.imageUrl) return it;
        const old = known.get(it.kind + it.id + it.imageUrl);
        if (old && old.src !== undefined) return { ...it, src: old.src, backSrc: old.backSrc };
        const [src, backSrc] = await Promise.all([
          this.session.image(it.imageUrl),
          it.backUrl ? this.session.image(it.backUrl) : null,
        ]);
        fresh.push(...[src, backSrc].filter((u): u is string => !!u));
        return { ...it, src, backSrc };
      }),
    );
    if (id !== this.loadId) {
      fresh.forEach((u) => URL.revokeObjectURL(u));
      return;
    }
    const keep = new Set(items.flatMap((i) => [i.src, i.backSrc]).filter((u): u is string => !!u));
    this.urls.filter((u) => !keep.has(u)).forEach((u) => URL.revokeObjectURL(u));
    this.urls = [...keep];
    this.items.set(items);
    this.loading.set(false);
  }

  private revoke(): void {
    this.urls.forEach((u) => URL.revokeObjectURL(u));
    this.urls = [];
  }
}
