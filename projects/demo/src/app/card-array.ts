import { ChangeDetectionStrategy, Component } from '@angular/core';
import { and, hasWidget, isKind, JsfControl, JsfField, JsfMessages, RANK, rankWith, type JsfRenderer } from '@dashjoin/json-schema-form';

/**
 * A custom array renderer: items as cards in a responsive grid.
 * It only does layout; the engine handles defaults, validation, minItems / maxItems and re-numbering.
 */
@Component({
  selector: 'app-card-array',
  imports: [JsfField, JsfMessages],
  template: `
    <div class="header">
      <span class="title">{{ node().label }}</span>
      <span class="count">{{ node().children?.length ?? 0 }} / {{ node().constraints.maxItems ?? '∞' }}</span>
    </div>
    <jsf-messages [node]="node()" />
    <div class="cards">
      @for (item of node().children; track item.pointer; let i = $index) {
        <article class="card">
          <header>
            <span>#{{ i + 1 }}</span>
            @if (item.removable && !node().readOnly) {
              <button type="button" [attr.aria-label]="texts().remove" (click)="remove(item.pointer)">✕</button>
            }
          </header>
          <!-- each item is rendered by whatever renderer fits it (HTML or Material) -->
          <jsf-field [node]="item" />
        </article>
      }
      @if (node().canAdd && !node().readOnly) {
        <button type="button" class="card add" (click)="add()">+ {{ texts().add }}</button>
      }
    </div>
  `,
  styles: `
    :host { display: block; margin-bottom: 16px; }
    .header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; }
    .title { font-weight: 600; }
    .count { font-size: 12px; color: #666; }
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
    .card { border: 1px solid #d0d7de; border-radius: 10px; padding: 10px 12px; background: #fafbfc; }
    .card header { display: flex; justify-content: space-between; font-size: 12px; color: #666; margin-bottom: 6px; }
    .card header button { border: none; background: none; cursor: pointer; color: #999; }
    .add { border-style: dashed; cursor: pointer; color: #1d4ed8; font: inherit; min-height: 80px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CardArray extends JsfControl {
  add(): void {
    this.context.addItem(this.node().pointer);
  }
  remove(pointer: string): void {
    this.context.remove(pointer);
  }
}

/** Used wherever the UI schema says `{ widget: 'cards' }` on an array. */
export const cardArrayRenderer: JsfRenderer = {
  name: 'cards',
  tester: rankWith(RANK.widget, and(hasWidget('cards'), isKind('array'))),
  component: CardArray,
};
