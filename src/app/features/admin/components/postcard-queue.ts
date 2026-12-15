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
import { FlipCard } from '@shared/ui/flip-card';
import { Icon } from '@shared/ui/icon';
import { PostcardAlerts } from '@core/postcard-alerts';
import { AdminSession } from '../admin-session';

type Status = 'pending' | 'approved' | 'hidden';
/** The two lists this shows: waiting cards (Postcards tab) and the Approved record. Rejected ('hidden') cards are in the Bin. */
export type ListStatus = 'pending' | 'approved';

interface QueueCard {
  id: string;
  message: string;
  from: string;
  status: Status;
  createdAt: number;
  imageUrl: string;
  /** The written side; null for cards sent before postcards had two sides. */
  backUrl: string | null;
  /** Approved cards: when (null for cards approved before this was recorded). */
  approvedAt?: number | null;
  /** Approved cards: whether the public rack shows it right now (it shows the newest RACK_SIZE). */
  onRack?: boolean;
  /** Object URLs of the privately loaded sides. */
  src?: string | null;
  backSrc?: string | null;
}

/**
 * One list of postcards (click a card's picture to see it full size and turn it over).
 * `list="pending"` (the Postcards tab): cards waiting for review, to approve, reject or delete.
 * `list="approved"` (the Approved tab): the record of approved cards, newest approval first, with
 * when each was approved and whether the Contact page shows it; take down or delete from here.
 * Rejected and deleted cards go to the Bin, where they can be restored.
 * With `preview`, a short list of waiting cards for the Overview.
 */
@Component({
  selector: 'app-postcard-queue',
  imports: [DatePipe, FlipCard, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="ok" role="status">{{ notice() }}</p>
    }

    @if (loading()) {
      <p class="muted">Loading…</p>
    } @else if (!visible().length) {
      <p class="muted">
        {{ status() === 'approved' ? 'No approved postcards yet.' : 'No postcards waiting.' }}
      </p>
    } @else {
      @if (status() === 'approved') {
        <p class="muted">
          {{ cards().length }} approved {{ cards().length === 1 ? 'postcard' : 'postcards' }} ·
          {{ rackCount() }} on the Contact page right now (it shows the newest {{ rackSize }}).
        </p>
      }
      <ul class="rows">
        @for (c of visible(); track c.id) {
          <li>
            <button
              type="button"
              class="thumb"
              (click)="open.set(open() === c.id ? null : c.id)"
              [attr.aria-expanded]="open() === c.id"
              [attr.aria-label]="'Show the postcard from ' + c.from + ' full size'"
            >
              @if (c.src) {
                <img [src]="c.src" alt="" />
              } @else {
                <span>No image</span>
              }
            </button>
            <span class="who">
              <b>{{ c.from }}</b>
              <span class="muted">
                “{{ c.message || 'Wish you were here!' }}” ·
                {{ c.createdAt | date: 'd MMM, h:mm a' }} ·
                {{ c.backSrc ? 'front + back' : 'front only' }}
              </span>
              @if (status() === 'approved') {
                <span class="muted rec">
                  {{
                    c.approvedAt
                      ? 'Approved ' + (c.approvedAt | date: 'd MMM y, h:mm a')
                      : 'Approved (date not recorded)'
                  }}
                  <span class="tag" [class.on]="c.onRack">{{
                    c.onRack
                      ? 'On the Contact page'
                      : 'Not shown: older than the newest ' + rackSize
                  }}</span>
                </span>
              }
            </span>
            <span class="actions">
              @if (c.status !== 'approved') {
                <button type="button" class="ab go" (click)="setStatus(c, 'approved')">
                  <app-icon name="check" /> Approve
                </button>
              }
              <button type="button" class="ab" (click)="setStatus(c, 'hidden')">
                {{ c.status === 'approved' ? 'Take down' : 'Reject' }}
              </button>
              @if (!preview()) {
                <button type="button" class="ab soft" (click)="remove(c)">
                  <app-icon name="trash" /> Delete
                </button>
              }
            </span>
            @if (open() === c.id && c.src) {
              <div class="full">
                <app-flip-card
                  [front]="c.src"
                  [back]="c.backSrc ?? null"
                  [alt]="'Postcard from ' + c.from"
                />
                <p class="muted">Click the card to turn it over.</p>
              </div>
            }
          </li>
        }
      </ul>
      @if (preview() && cards().length > visible().length) {
        <p class="muted">and {{ cards().length - visible().length }} more waiting</p>
      }
    }
  `,
  styles: `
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
    .rec {
      margin-top: 2px;
    }
    .tag {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 8px;
      border-radius: 99px;
      background: var(--seg);
      color: var(--muted);
      font-size: 0.75rem;
      font-weight: 700;
    }
    .tag.on {
      background: var(--ok-bg);
      color: var(--ok-text);
    }
  `,
  styleUrl: './admin-panel.scss',
})
export class PostcardQueue {
  private readonly session = inject(AdminSession);
  private readonly alerts = inject(PostcardAlerts);
  /** How many cards the public rack shows (matches RACK_SIZE in server/postcards.ts). */
  protected readonly rackSize = 24;
  /** Which list: waiting cards or the Approved record. */
  readonly list = input<ListStatus>('pending');
  /** The Overview's short list: the first few waiting cards, no delete. */
  readonly preview = input(false);
  /** A card was approved, rejected or deleted (so the Overview counts can refresh). */
  readonly changed = output<void>();
  /** Goes up when the office refreshes: reload quietly (no "Loading…", pictures already shown are kept). */
  readonly refresh = input(0);
  protected readonly status = computed(() => this.list());
  protected readonly open = signal<string | null>(null);
  protected readonly cards = signal<QueueCard[]>([]);
  protected readonly visible = computed(() =>
    this.preview() ? this.cards().slice(0, 3) : this.cards(),
  );
  protected readonly rackCount = computed(() => this.cards().filter((c) => c.onRack).length);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  private urls: string[] = [];
  private loadId = 0;

  constructor() {
    // The postcard bell was clicked while the office is open: show the waiting cards fresh.
    const opened = this.alerts.reviewRequests();
    effect(() => {
      if (this.alerts.reviewRequests() !== opened && this.list() === 'pending')
        untracked(() => void this.load());
    });
    // Load once the list input is known (inputs aren't set yet in the constructor).
    effect(() => {
      this.list();
      untracked(() => void this.load());
    });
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

  protected async setStatus(card: QueueCard, status: Status): Promise<void> {
    this.notice.set('');
    const res = await this.session.call(`/admin/postcards/${card.id}`, {
      method: 'POST',
      body: { status },
    });
    if (!res.ok) return this.error.set(res.reason);
    this.cards.update((list) => list.filter((c) => c.id !== card.id));
    if (status === 'hidden')
      this.notice.set(
        `The postcard from ${card.from} was moved to the Bin (rejected). Restore it from there any time.`,
      );
    if (status === 'approved')
      this.notice.set(
        `The postcard from ${card.from} is approved: it's on the Contact page and in the Approved record.`,
      );
    void this.alerts.refresh();
    this.changed.emit();
  }

  protected async remove(card: QueueCard): Promise<void> {
    this.notice.set('');
    const res = await this.session.call(`/admin/postcards/${card.id}`, { method: 'DELETE' });
    if (!res.ok) return this.error.set(res.reason);
    this.cards.update((list) => list.filter((c) => c.id !== card.id));
    this.notice.set(
      `The postcard from ${card.from} was moved to the Bin. Restore it from there within 30 days.`,
    );
    void this.alerts.refresh();
    this.changed.emit();
  }

  /**
   * Loads the cards for the current filter. Pictures already downloaded are reused
   * (only new cards fetch theirs). `quiet`: a background refresh, so no "Loading…"
   * and a failed request keeps the list as it is.
   */
  private async load(quiet = false): Promise<void> {
    const id = ++this.loadId;
    if (!quiet) {
      this.loading.set(true);
      this.error.set('');
    }
    const res = await this.session.call<QueueCard[]>(`/admin/postcards?status=${this.status()}`);
    if (id !== this.loadId) return;
    if (!res.ok) {
      if (!quiet) {
        this.error.set(res.reason);
        this.revoke();
        this.cards.set([]);
      }
      this.loading.set(false);
      return;
    }
    const known = new Map(this.cards().map((c) => [c.id, c]));
    const fresh: string[] = [];
    const withImages = await Promise.all(
      (Array.isArray(res.data) ? res.data : []).map(async (c) => {
        const old = known.get(c.id);
        if (old && old.src !== undefined) return { ...c, src: old.src, backSrc: old.backSrc };
        const [src, backSrc] = await Promise.all([
          this.session.image(c.imageUrl),
          c.backUrl ? this.session.image(c.backUrl) : null,
        ]);
        fresh.push(...[src, backSrc].filter((u): u is string => !!u));
        return { ...c, src, backSrc };
      }),
    );
    if (id !== this.loadId) {
      fresh.forEach((u) => URL.revokeObjectURL(u));
      return;
    }
    const keep = new Set(
      withImages.flatMap((c) => [c.src, c.backSrc]).filter((u): u is string => !!u),
    );
    this.urls.filter((u) => !keep.has(u)).forEach((u) => URL.revokeObjectURL(u));
    this.urls = [...keep];
    this.cards.set(withImages);
    this.loading.set(false);
  }

  private revoke(): void {
    this.urls.forEach((u) => URL.revokeObjectURL(u));
    this.urls = [];
  }
}
