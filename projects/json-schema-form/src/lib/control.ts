import { ChangeDetectionStrategy, Component, computed, Directive, inject, input } from '@angular/core';
import type { FormNode } from '@dashjoin/json-schema-form-core';
import { defaultTexts } from './config';
import { JsfFormContext } from './form-context';

/**
 * Base class for renderers. Provides ids, error visibility and value updates; the template is
 * entirely up to the renderer.
 */
@Directive()
export abstract class JsfControl {
  readonly node = input.required<FormNode>();
  protected readonly context = inject(JsfFormContext);

  readonly id = computed(() => this.context.id(this.node().pointer));
  readonly helpId = computed(() => this.context.id(this.node().pointer, 'help'));
  readonly errorsId = computed(() => this.context.id(this.node().pointer, 'errors'));
  readonly showErrors = computed(() => this.node().errors.length > 0 && this.context.showErrors(this.node()));
  /** For `aria-describedby`. */
  readonly describedBy = computed(() => [this.node().description ? this.helpId() : '', this.showErrors() ? this.errorsId() : ''].filter(Boolean).join(' ') || null);
  readonly texts = computed(() => this.context.config()?.texts ?? defaultTexts);
  /** In arrays, cleared inputs keep an empty value instead of removing it. */
  readonly inArray = computed(() => typeof this.node().key === 'number');

  /** Sets this field's value. */
  set(value: unknown): void {
    this.context.update(this.node().pointer, value);
  }

  /** Marks the field as touched (call on blur). */
  touch(): void {
    this.context.touch(this.node().pointer);
  }
}

/** `<label jsfLabel [node] [for]>`: the label text plus a required marker. */
@Component({
  selector: 'label[jsfLabel], legend[jsfLabel], span[jsfLabel]',
  template: `{{ node().label }}@if (node().required && !node().readOnly && node().pointer && typeof node().key !== 'number') {<span class="jsf-required" aria-hidden="true">*</span>}`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'jsf-label' },
})
export class JsfLabel {
  readonly node = input.required<FormNode>();
}

/** Help text and (when they should show) validation errors of a node. */
@Component({
  selector: 'jsf-messages',
  template: `
    @if (node().description) {
      <span class="jsf-help" [id]="context.id(node().pointer, 'help')">{{ node().description }}</span>
    }
    @if (show()) {
      <span class="jsf-errors" role="alert" [id]="context.id(node().pointer, 'errors')">
        @for (error of node().errors; track $index) {
          <span class="jsf-error" [attr.data-keyword]="error.keyword">{{ error.message }}</span>
        }
      </span>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfMessages {
  readonly node = input.required<FormNode>();
  protected readonly context = inject(JsfFormContext);
  protected readonly show = computed(() => this.node().errors.length > 0 && this.context.showErrors(this.node()));
}
