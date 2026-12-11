import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { NgTemplateOutlet } from '@angular/common';
import { groupChildren, JsfControl, JsfField, type FormNode, type JsonType } from '@dashjoin/json-schema-form';

const CONTAINER_STYLES = `
  :host { display: block; }
  jsf-field { display: block; }
  .title { font: var(--mat-sys-title-small, 500 14px/20px sans-serif); margin: 8px 0; }
  .hint { font-size: 12px; opacity: .75; margin-bottom: 8px; }
  .error { font-size: 12px; color: var(--mat-sys-error, #b00020); }
  .fields { display: flex; flex-direction: column; gap: 0 16px; }
  .fields[data-layout=horizontal] { flex-direction: row; flex-wrap: wrap; }
  .fields[data-layout=horizontal] > * { flex: 1 1 200px; }
  /* 12-column grid, same variables and breakpoints as @dashjoin/json-schema-form/grid.css */
  .fields[data-layout=grid] {
    display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: var(--jsf-grid-gap, 0 16px);
    container-type: inline-size;
    --jsf-span: 12; --jsf-span-sm: 12; --jsf-span-md: 12; --jsf-span-lg: 12; --jsf-span-xl: 12; --jsf-start: auto;
  }
  .fields[data-layout=grid] > * { grid-column: var(--jsf-start) / span var(--jsf-span); min-width: 0; }
  @container (min-width: 400px) { .fields[data-layout=grid] > * { grid-column: var(--jsf-start) / span var(--jsf-span-sm); } }
  @container (min-width: 560px) { .fields[data-layout=grid] > * { grid-column: var(--jsf-start) / span var(--jsf-span-md); } }
  @container (min-width: 720px) { .fields[data-layout=grid] > * { grid-column: var(--jsf-start) / span var(--jsf-span-lg); } }
  @container (min-width: 960px) { .fields[data-layout=grid] > * { grid-column: var(--jsf-start) / span var(--jsf-span-xl); } }
  .row { display: flex; align-items: flex-start; gap: 8px; }
  .row > :first-child { flex: 1; min-width: 0; }
  .actions { display: flex; padding-top: 8px; }
  fieldset { border: none; margin: 0; padding: 0; min-width: 0; }
  table { border-collapse: collapse; width: 100%; }
  th { text-align: left; font-weight: 500; padding: 0 8px; }
  td { padding: 0 8px; vertical-align: top; }
  td:last-child { width: 1%; white-space: nowrap; }
`;

/**
 * Objects. `ui.collapsible` uses an expansion panel; `ui.layout`: `vertical` (default),
 * `horizontal`, `grid` (12 columns, sized with `ui.span`), or `tabs` (one tab per `ui.groups` entry).
 */
@Component({
  selector: 'jsf-mat-object',
  imports: [JsfField, MatExpansionModule, MatTabsModule, MatButtonModule, MatFormFieldModule, MatInputModule, NgTemplateOutlet],
  template: `
    <ng-template #fields let-children let-layout="layout">
      <div class="fields" [attr.data-layout]="layout ?? null">
        @for (child of children; track child.pointer) {
          @if (child.additional && !node().readOnly) {
            <div class="row">
              <jsf-field [node]="child" />
              <div class="actions">
                <button mat-icon-button type="button" [attr.aria-label]="texts().remove" (click)="remove(child)">✕</button>
              </div>
            </div>
          } @else {
            <jsf-field [node]="child" />
          }
        }
      </div>
    </ng-template>

    <ng-template #body>
      @if (node().description) {
        <div class="hint" [id]="helpId()">{{ node().description }}</div>
      }
      @if (showErrors()) {
        @for (error of node().errors; track $index) {
          <div class="error" role="alert">{{ error.message }}</div>
        }
      }
      @if (node().ui.layout === 'tabs' && sections().length > 1) {
        <mat-tab-group>
          @for (section of sections(); track $index) {
            <mat-tab [label]="section.group?.label ?? '…'">
              <ng-container [ngTemplateOutlet]="fields" [ngTemplateOutletContext]="{ $implicit: section.children, layout: section.group?.ui?.layout }" />
            </mat-tab>
          }
        </mat-tab-group>
      } @else {
        @for (section of sections(); track $index) {
          @if (section.group?.label) {
            <div class="title">{{ section.group?.label }}</div>
          }
          <ng-container [ngTemplateOutlet]="fields" [ngTemplateOutletContext]="{ $implicit: section.children, layout: section.group ? section.group.ui?.layout : node().ui.layout }" />
        }
      }
      @if (node().canAdd) {
        <div class="row">
          <mat-form-field>
            <mat-label>{{ texts().propertyName }}</mat-label>
            <input matInput #name (keydown.enter)="$event.preventDefault(); add(name)" />
            @if (addError(); as error) {
              <mat-hint class="error">{{ error }}</mat-hint>
            }
          </mat-form-field>
          <div class="actions">
            <button mat-button type="button" (click)="add(name)">{{ texts().addProperty }}</button>
          </div>
        </div>
      }
    </ng-template>

    @if (node().ui.collapsible) {
      <mat-expansion-panel [expanded]="!node().ui.collapsed">
        <mat-expansion-panel-header>
          <mat-panel-title>{{ node().label ?? (typeof node().key === 'number' ? '#' + (+node().key! + 1) : '') }}</mat-panel-title>
        </mat-expansion-panel-header>
        <ng-container [ngTemplateOutlet]="body" />
      </mat-expansion-panel>
    } @else {
      <fieldset [attr.aria-describedby]="describedBy()">
        @if (node().label && node().pointer) {
          <legend class="title">{{ node().label }}</legend>
        }
        <ng-container [ngTemplateOutlet]="body" />
      </fieldset>
    }
  `,
  styles: CONTAINER_STYLES,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatObject extends JsfControl {
  readonly sections = computed(() => groupChildren(this.node()));
  readonly addError = signal<string | undefined>(undefined);

  add(input: HTMLInputElement): void {
    const name = input.value.trim();
    if (!name) return;
    const error = this.context.addProperty(this.node().pointer, name);
    this.addError.set(error);
    if (!error) input.value = '';
  }

  remove(child: FormNode): void {
    this.context.remove(child.pointer);
  }
}

/** Arrays. `ui.layout`: list (default), `tabs`, or `table` (for arrays of objects). */
@Component({
  selector: 'jsf-mat-array',
  imports: [JsfField, MatButtonModule, MatTabsModule, NgTemplateOutlet],
  template: `
    <fieldset [attr.aria-describedby]="describedBy()">
      @if (node().label) {
        <legend class="title">{{ node().label }}</legend>
      }
      @if (node().description) {
        <div class="hint" [id]="helpId()">{{ node().description }}</div>
      }
      @if (showErrors()) {
        @for (error of node().errors; track $index) {
          <div class="error" role="alert">{{ error.message }}</div>
        }
      }

      @switch (layout()) {
        @case ('tabs') {
          <mat-tab-group [selectedIndex]="selected()" (selectedIndexChange)="selected.set($event)">
            @for (child of node().children; track child.pointer; let i = $index) {
              <mat-tab [label]="tabLabel(child, i)">
                <jsf-field [node]="child" />
                <ng-container *ngTemplateOutlet="actions; context: { $implicit: child, i: i }" />
              </mat-tab>
            }
          </mat-tab-group>
        }
        @case ('table') {
          <table>
            <thead>
              <tr>
                @for (column of columns(); track column) {
                  <th>{{ columnLabel(column) }}</th>
                }
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (row of rows(); track row.node.pointer; let i = $index) {
                <tr>
                  @for (cellNode of row.cells; track $index) {
                    <td>
                      @if (cellNode) {
                        <jsf-field [node]="cellNode" />
                      }
                    </td>
                  }
                  <td><ng-container *ngTemplateOutlet="actions; context: { $implicit: row.node, i: i }" /></td>
                </tr>
              }
            </tbody>
          </table>
        }
        @default {
          @for (child of node().children; track child.pointer; let i = $index) {
            <div class="row">
              <jsf-field [node]="child" />
              <ng-container *ngTemplateOutlet="actions; context: { $implicit: child, i: i }" />
            </div>
          }
        }
      }

      <ng-template #actions let-child let-i="i">
        @if (!node().readOnly) {
          <div class="actions">
            @if (node().sortable) {
              <button mat-icon-button type="button" [disabled]="i === 0" [attr.aria-label]="texts().moveUp" (click)="move(i, i - 1)">↑</button>
              <button mat-icon-button type="button" [disabled]="i === (node().children?.length ?? 0) - 1" [attr.aria-label]="texts().moveDown" (click)="move(i, i + 1)">↓</button>
            }
            @if (child.removable) {
              <button mat-icon-button type="button" [attr.aria-label]="texts().remove" (click)="remove(child)">✕</button>
            }
          </div>
        }
      </ng-template>

      @if (node().canAdd) {
        <button mat-stroked-button type="button" (click)="add()">{{ texts().add }}</button>
      }
    </fieldset>
  `,
  styles: CONTAINER_STYLES,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatArray extends JsfControl {
  readonly selected = signal(0);
  readonly layout = computed(() => {
    const layout = this.node().ui.layout;
    if (layout === 'table' && !this.node().children?.every((c) => c.kind === 'object')) return 'list';
    return layout ?? 'list';
  });
  /** Union of item property names, for table columns. */
  readonly columns = computed(() => {
    const names: string[] = [];
    for (const child of this.node().children ?? []) for (const c of child.children ?? []) if (!names.includes(String(c.key))) names.push(String(c.key));
    return names;
  });

  /** Table cells: the item's property nodes without labels (the header has them). */
  readonly rows = computed(() =>
    (this.node().children ?? []).map((row) => ({
      node: row,
      cells: this.columns().map((column) => {
        const cell = row.children?.find((c) => c.key === column);
        return cell && { ...cell, ui: { ...cell.ui, label: false as const }, label: undefined };
      }),
    })),
  );

  columnLabel(column: string): string {
    for (const row of this.node().children ?? []) {
      const cell = row.children?.find((c) => c.key === column);
      if (cell?.label) return cell.label;
    }
    return column;
  }

  tabLabel(child: FormNode, index: number): string {
    const first = child.children?.find((c) => typeof c.value === 'string' && c.value);
    return (first?.value as string | undefined) ?? child.label ?? `#${index + 1}`;
  }

  add(): void {
    this.context.addItem(this.node().pointer);
    this.selected.set((this.node().children?.length ?? 0));
  }

  remove(child: FormNode): void {
    this.context.remove(child.pointer);
  }

  move(from: number, to: number): void {
    this.context.move(this.node().pointer, from, to);
  }
}

/** Material picker for `oneOf` / `anyOf` options and multi-type fields. */
@Component({
  selector: 'jsf-mat-variant-picker',
  imports: [MatFormFieldModule, MatSelectModule],
  template: `
    @for (group of node().variants ?? []; track group.id) {
      <mat-form-field>
        <mat-label>{{ node().label ? node().label + ': ' : '' }}{{ texts().chooseOption }}</mat-label>
        <mat-select [value]="group.selected" [disabled]="node().readOnly" (selectionChange)="context.selectVariant(node().pointer, group.id, $event.value)">
          @for (option of group.options; track option.index) {
            <mat-option [value]="option.index">{{ option.label }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
    }
    @if (node().typeChoice; as choice) {
      <mat-form-field>
        <mat-label>{{ node().label ? node().label + ': ' : '' }}{{ texts().chooseType }}</mat-label>
        <mat-select [value]="choice.selected" [disabled]="node().readOnly" (selectionChange)="pickType($event.value)">
          @for (type of choice.types; track type) {
            <mat-option [value]="type">{{ type }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
    }
  `,
  styles: `:host { display: block; } mat-form-field { width: 100%; }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatVariantPicker extends JsfControl {
  pickType(type: JsonType): void {
    this.context.selectType(this.node().pointer, type);
  }
}
