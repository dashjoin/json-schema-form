import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, Renderer2, RendererStyleFlags2 } from '@angular/core';
import type { FormNode, JsonType, UiOptions, UiSpan } from '@dashjoin/json-schema-form-core';
import { JsfControl } from './control';
import { JsfFormContext } from './form-context';

/** Default picker for `oneOf` / `anyOf` options and multi-type fields: a plain `<select>`. */
@Component({
  selector: 'jsf-variant-picker',
  template: `
    @for (group of node().variants ?? []; track group.id) {
      <select class="jsf-variant" [attr.aria-label]="(node().label ?? '') + ' ' + texts().chooseOption" [disabled]="node().readOnly" (change)="pick(group.id, $event)">
        @for (option of group.options; track option.index) {
          <option [value]="option.index" [selected]="option.index === group.selected">{{ option.label }}</option>
        }
      </select>
    }
    @if (node().typeChoice; as choice) {
      <select class="jsf-type" [attr.aria-label]="(node().label ?? '') + ' ' + texts().chooseType" [disabled]="node().readOnly" (change)="pickType($event)">
        @for (type of choice.types; track type) {
          <option [value]="type" [selected]="type === choice.selected">{{ type }}</option>
        }
      </select>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfVariantPicker extends JsfControl {
  pick(groupId: string, event: Event): void {
    this.context.selectVariant(this.node().pointer, groupId, Number((event.target as HTMLSelectElement).value));
  }

  pickType(event: Event): void {
    this.context.selectType(this.node().pointer, (event.target as HTMLSelectElement).value as JsonType);
  }
}

const BREAKPOINTS = ['sm', 'md', 'lg', 'xl'] as const;
const columns = (n: unknown) => String(Math.min(12, Math.max(1, Math.round(Number(n) || 12))));

/**
 * CSS variables for the 12-column grid (see `grid.css`): `--jsf-span`, `--jsf-span-sm` … `--jsf-span-xl`
 * and `--jsf-start`. Larger breakpoints are resolved from smaller ones here, so CSS needs no fallbacks.
 * Only set when the UI schema says so; grid containers reset them for everything else.
 */
export function gridVariables(ui: UiOptions): Record<string, string> {
  const vars: Record<string, string> = {};
  if (ui.span !== undefined && ui.span !== null) {
    const span: UiSpan = typeof ui.span === 'object' ? ui.span : { base: ui.span };
    let current = columns(span.base ?? 12);
    vars['--jsf-span'] = current;
    for (const bp of BREAKPOINTS) {
      if (span[bp] !== undefined) current = columns(span[bp]);
      vars[`--jsf-span-${bp}`] = current;
    }
  }
  if (ui.start !== undefined && ui.start !== null) vars['--jsf-start'] = columns(ui.start);
  return vars;
}

/**
 * Renders a node with the best matching renderer. Use `<jsf-field [node]="child" />` in container
 * renderers to render children.
 */
@Component({
  selector: 'jsf-field',
  imports: [NgComponentOutlet],
  template: `
    @if (!node().ui.hidden) {
      @if (node().variants?.length || node().typeChoice) {
        <ng-container *ngComponentOutlet="picker(); inputs: { node: node() }" />
      }
      @if (renderer(); as component) {
        <ng-container *ngComponentOutlet="component; inputs: { node: node() }" />
      } @else {
        <span class="jsf-no-renderer">No renderer for {{ node().pointer || '/' }} ({{ node().kind }})</span>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'jsf-field',
    '[attr.data-kind]': 'node().kind',
    '[attr.data-pointer]': 'node().pointer',
    '[attr.data-widget]': 'node().ui.widget ?? null',
    '[attr.data-invalid]': 'node().invalid ? "" : null',
    '[attr.data-required]': 'node().required ? "" : null',
    '[attr.data-readonly]': 'node().readOnly ? "" : null',
    '[hidden]': 'node().ui.hidden',
  },
})
export class JsfField {
  readonly node = input.required<FormNode>();
  private readonly context = inject(JsfFormContext);
  protected readonly renderer = computed(() => this.context.rendererFor(this.node()));
  protected readonly picker = computed(() => this.context.config()?.variantPicker ?? JsfVariantPicker);

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const renderer = inject(Renderer2);
    let classes: string[] = [];
    let attrs: string[] = [];
    let styles: string[] = [];
    // `ui.class` and `ui.attrs` are applied to the field element
    effect(() => {
      const ui = this.node().ui;
      for (const c of classes) renderer.removeClass(element, c);
      for (const a of attrs) renderer.removeAttribute(element, a);
      classes = (ui.class ?? '').split(/\s+/).filter(Boolean);
      attrs = Object.keys(ui.attrs ?? {});
      for (const c of classes) renderer.addClass(element, c);
      for (const [name, value] of Object.entries(ui.attrs ?? {})) renderer.setAttribute(element, name, value);
    });
    // `ui.span` and `ui.start` become CSS variables for grid containers
    effect(() => {
      const vars = gridVariables(this.node().ui);
      for (const s of styles) renderer.removeStyle(element, s, RendererStyleFlags2.DashCase);
      styles = Object.keys(vars);
      for (const [name, value] of Object.entries(vars)) renderer.setStyle(element, name, value, RendererStyleFlags2.DashCase);
    });
  }
}
