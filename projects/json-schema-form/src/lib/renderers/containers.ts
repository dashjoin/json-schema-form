import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { FormNode, UiGroup } from '@dashjoin/json-schema-form-core';
import { JsfControl, JsfLabel, JsfMessages } from '../control';
import { JsfField } from '../field';

export interface ResolvedGroup {
  group?: UiGroup;
  children: FormNode[];
}

/** Splits children into `ui.groups`; children not in any group come last, ungrouped. */
export function groupChildren(node: FormNode): ResolvedGroup[] {
  const children = node.children ?? [];
  const groups = node.ui.groups;
  if (!groups?.length) return [{ children }];
  const used = new Set<FormNode>();
  const result: ResolvedGroup[] = groups.map((group) => {
    const members = group.fields.map((name) => children.find((c) => c.key === name)).filter((c): c is FormNode => !!c);
    members.forEach((m) => used.add(m));
    return { group, children: members };
  });
  const rest = children.filter((c) => !used.has(c));
  if (rest.length) result.push({ children: rest });
  return result.filter((g) => g.children.length);
}

/**
 * Objects: a `<fieldset>` with the properties. `ui.groups` become nested fieldsets,
 * `ui.collapsible` uses `<details>`, `ui.layout` is exposed as `data-layout` for your CSS.
 * Additional properties can be added, renamed and removed.
 */
@Component({
  selector: 'jsf-object',
  imports: [JsfField, JsfLabel, JsfMessages, NgTemplateOutlet],
  template: `
    <ng-template #body>
      <jsf-messages [node]="node()" />
      @for (section of sections(); track $index) {
        @if (section.group) {
          <fieldset class="jsf-group" [attr.data-layout]="section.group.ui?.layout ?? null">
            @if (section.group.label) {
              <legend class="jsf-group-label">{{ section.group.label }}</legend>
            }
            @for (child of section.children; track child.pointer) {
              <jsf-field [node]="child" />
            }
          </fieldset>
        } @else {
          @for (child of section.children; track child.pointer) {
            @if (child.additional && !node().readOnly) {
              <div class="jsf-additional">
                <input class="jsf-property-name" [value]="child.key" [attr.aria-label]="texts().propertyName" (change)="rename(child, $event)" />
                <jsf-field [node]="child" />
                @if (child.removable) {
                  <button type="button" class="jsf-remove" (click)="remove(child)">{{ texts().remove }}</button>
                }
              </div>
            } @else {
              <jsf-field [node]="child" />
            }
          }
        }
      }
      @if (node().canAdd) {
        <div class="jsf-add-property">
          <input #name class="jsf-property-name" [placeholder]="texts().propertyName" [attr.aria-label]="texts().propertyName" (keydown.enter)="$event.preventDefault(); add(name)" />
          <button type="button" class="jsf-add" (click)="add(name)">{{ texts().addProperty }}</button>
          @if (addError(); as error) {
            <span class="jsf-errors" role="alert">{{ error }}</span>
          }
        </div>
      }
    </ng-template>

    @if (node().ui.collapsible) {
      <details class="jsf-object" [open]="!node().ui.collapsed" [attr.data-layout]="node().ui.layout ?? null">
        <summary>@if (node().label) {<span jsfLabel [node]="node()"></span>} @else {#{{ +node().key! + 1 }}}</summary>
        <ng-container [ngTemplateOutlet]="body" />
      </details>
    } @else {
      <fieldset class="jsf-object" [attr.data-layout]="node().ui.layout ?? null" [attr.aria-describedby]="describedBy()">
        @if (node().label) {
          <legend jsfLabel [node]="node()"></legend>
        }
        <ng-container [ngTemplateOutlet]="body" />
      </fieldset>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfObject extends JsfControl {
  readonly sections = computed(() => groupChildren(this.node()));
  readonly addError = signal<string | undefined>(undefined);

  add(input: HTMLInputElement): void {
    const name = input.value.trim();
    if (!name) return;
    const error = this.context.addProperty(this.node().pointer, name);
    this.addError.set(error);
    if (!error) input.value = '';
  }

  rename(child: FormNode, event: Event): void {
    const input = event.target as HTMLInputElement;
    const error = this.context.renameProperty(this.node().pointer, String(child.key), input.value.trim());
    if (error) input.value = String(child.key);
  }

  remove(child: FormNode): void {
    this.context.remove(child.pointer);
  }
}

/** Arrays: a `<fieldset>` with an ordered list of items, plus add / remove / move buttons. */
@Component({
  selector: 'jsf-array',
  imports: [JsfField, JsfLabel, JsfMessages],
  template: `
    <fieldset class="jsf-array" [attr.data-layout]="node().ui.layout ?? null" [attr.aria-describedby]="describedBy()">
      @if (node().label) {
        <legend jsfLabel [node]="node()"></legend>
      }
      <jsf-messages [node]="node()" />
      <ol class="jsf-items">
        @for (child of node().children; track child.pointer; let i = $index, first = $first, last = $last) {
          <li class="jsf-item">
            <jsf-field [node]="child" />
            @if (!node().readOnly) {
              <span class="jsf-item-actions">
                @if (node().sortable) {
                  <button type="button" class="jsf-move-up" [disabled]="first" [attr.aria-label]="texts().moveUp" (click)="move(i, i - 1)">↑</button>
                  <button type="button" class="jsf-move-down" [disabled]="last" [attr.aria-label]="texts().moveDown" (click)="move(i, i + 1)">↓</button>
                }
                @if (child.removable) {
                  <button type="button" class="jsf-remove" [attr.aria-label]="texts().remove" (click)="remove(child)">✕</button>
                }
              </span>
            }
          </li>
        }
      </ol>
      @if (node().canAdd) {
        <button type="button" class="jsf-add" (click)="add()">{{ texts().add }}</button>
      }
    </fieldset>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfArray extends JsfControl {
  add(): void {
    this.context.addItem(this.node().pointer);
  }

  remove(child: FormNode): void {
    this.context.remove(child.pointer);
  }

  move(from: number, to: number): void {
    this.context.move(this.node().pointer, from, to);
  }
}
