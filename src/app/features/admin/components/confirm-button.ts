import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

/** A delete button that asks "Sure?" on the first click instead of a browser popup. */
@Component({
  selector: 'app-confirm-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (asking()) {
      <button type="button" class="ab danger" (click)="confirm()">Yes, {{ label().toLowerCase() }}</button>
      <button type="button" class="ab" (click)="asking.set(false)">Keep</button>
    } @else {
      <button type="button" class="ab soft" (click)="asking.set(true)">{{ label() }}</button>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      gap: 8px;
    }
    .ab {
      display: inline-flex;
      align-items: center;
      height: 36px;
      padding: 0 14px;
      border: 0;
      border-radius: 14px;
      background: var(--purple-soft, #ede9fe);
      color: var(--soft-text, #4c1d95);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    .soft {
      background: var(--error-bg, #ffe4e6);
      color: var(--error-text, #be123c);
    }
    .danger {
      background: #e11d48;
      color: #fff;
    }
  `,
})
export class ConfirmButton {
  readonly label = input('Delete');
  readonly confirmed = output<void>();
  protected readonly asking = signal(false);

  protected confirm(): void {
    this.asking.set(false);
    this.confirmed.emit();
  }
}
