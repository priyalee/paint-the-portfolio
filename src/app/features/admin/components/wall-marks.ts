import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { api } from '@core/api';
import { MURAL } from '@shared/art/mural';
import { Icon } from '@shared/ui/icon';
import { AdminSession } from '../admin-session';

interface Mark {
  id: string;
  kind: 'mural' | 'splashes';
  label: string;
  color: string;
  name: string;
  place: string;
  createdAt: number;
}

/** Every mural shape and splash, newest first (filter by wall), with a remove button for clean-up (removed marks go to the Bin). */
@Component({
  selector: 'app-wall-marks',
  imports: [DatePipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="seg" role="tablist" aria-label="Which wall">
      @for (f of filters; track f.id) {
        <button type="button" role="tab" [class.on]="filter() === f.id" [attr.aria-selected]="filter() === f.id" (click)="filter.set(f.id)">
          {{ f.label }} {{ countOf(f.id) }}
        </button>
      }
    </div>
    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="ok" role="status">{{ notice() }}</p>
    }
    @if (!shown().length) {
      <p class="muted">Nobody has painted {{ filter() === 'all' ? 'the walls' : filter() === 'mural' ? 'the mural' : 'the splash wall' }} yet.</p>
    } @else {
      <ul class="rows">
        @for (m of shown(); track m.id) {
          <li>
            <span class="dot" [style.background]="m.color"></span>
            <span class="who">
              <b>{{ m.name }}</b>
              <span class="muted">{{ m.label }}{{ m.place ? ' · ' + m.place : '' }} · {{ m.createdAt | date: 'd MMM, h:mm a' }}</span>
            </span>
            <button type="button" class="ab soft" (click)="remove(m)"><app-icon name="trash" /> Remove</button>
          </li>
        }
      </ul>
    }
  `,
  styleUrl: './admin-panel.scss',
})
export class WallMarks {
  private readonly session = inject(AdminSession);
  /** A mark was removed (so the Overview counts can refresh). */
  readonly changed = output<void>();
  /** Goes up when the office refreshes: reload quietly. */
  readonly refresh = input(0);
  protected readonly filters = [
    { id: 'all', label: 'All' },
    { id: 'mural', label: 'Mural' },
    { id: 'splashes', label: 'Splashes' },
  ] as const;
  protected readonly filter = signal<'all' | 'mural' | 'splashes'>('all');
  protected readonly marks = signal<Mark[]>([]);
  protected readonly shown = computed(() => {
    const f = this.filter();
    return f === 'all' ? this.marks() : this.marks().filter((m) => m.kind === f);
  });
  protected readonly error = signal('');
  protected readonly notice = signal('');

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
  }

  protected async remove(mark: Mark): Promise<void> {
    this.notice.set('');
    const res = await this.session.call(`/admin/${mark.kind}/${mark.id}`, { method: 'DELETE' });
    if (!res.ok) return this.error.set(res.reason);
    this.marks.update((list) => list.filter((m) => m.id !== mark.id));
    this.notice.set(`${mark.name}'s ${mark.kind === 'mural' ? 'shape' : 'splash'} was moved to the Bin. Restore it from there within 30 days.`);
    this.changed.emit();
  }

  protected countOf(f: 'all' | 'mural' | 'splashes'): number {
    return f === 'all' ? this.marks().length : this.marks().filter((m) => m.kind === f).length;
  }

  private async load(quiet = false): Promise<void> {
    type Row = Omit<Mark, 'kind' | 'label'> & { regionId?: string };
    const [mural, splashes] = await Promise.all([api<Row[]>('/mural'), api<Row[]>('/splashes')]);
    if (!mural.ok || !splashes.ok) {
      if (!quiet) this.error.set('Could not load the walls.');
      return;
    }
    this.error.set('');
    const shapeLabel = new Map(MURAL.shapes.map((s) => [s.id, s.label]));
    this.marks.set(
      [
        ...mural.data.map((r) => ({ ...r, kind: 'mural' as const, label: `Mural: ${shapeLabel.get(r.regionId ?? '') ?? 'shape'}` })),
        ...splashes.data.map((r) => ({ ...r, kind: 'splashes' as const, label: 'Splash' })),
      ].sort((a, b) => b.createdAt - a.createdAt),
    );
  }
}
