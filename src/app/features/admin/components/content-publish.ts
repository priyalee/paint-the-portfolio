import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ContentStore } from '@core/content-store';
import { Icon } from '@shared/ui/icon';
import { AdminSession } from '../admin-session';

/** Publishes the content edited in the site editor, so every visitor sees it. */
@Component({
  selector: 'app-content-publish',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p>
      Edit your text, projects and links in the site editor (press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>E</kbd>
      on any page, or use the button below). Changes stay a draft in this browser until you publish them here.
    </p>
    <p class="status">
      @if (store.hasDraft()) {
        <span class="chip warn">Unpublished changes</span>
        <span class="muted">for {{ store.content().name }}</span>
      } @else {
        <span class="chip">Up to date</span>
        <span class="muted">Publishing again re-sends the current content.</span>
      }
    </p>
    <div class="actions">
      <button type="button" class="ab primary" (click)="publish()" [disabled]="busy()">
        <app-icon name="check" /> {{ busy() ? 'Publishing…' : 'Publish to the live site' }}
      </button>
      <button type="button" class="ab" (click)="store.editorOpen.set(true)">
        <app-icon name="edit" /> Open the editor
      </button>
    </div>
    @if (message(); as m) {
      <p [class]="m.ok ? 'ok' : 'error'" role="status">{{ m.text }}</p>
    }
  `,
  styleUrl: './admin-panel.scss',
})
export class ContentPublish {
  protected readonly store = inject(ContentStore);
  private readonly session = inject(AdminSession);
  protected readonly busy = signal(false);
  protected readonly message = signal<{ ok: boolean; text: string } | null>(null);

  protected async publish(): Promise<void> {
    this.busy.set(true);
    const res = await this.store.publish(this.session.token());
    this.message.set(res.ok ? { ok: true, text: 'Published — every visitor now sees this content.' } : { ok: false, text: res.error });
    this.busy.set(false);
  }
}
