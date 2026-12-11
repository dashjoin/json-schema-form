import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { FormEngine, pointer, type FormOptions, type JsonSchema, type UiSchema, type ValidationError } from '@dashjoin/json-schema-form-core';
import { createConfig, JSF_CONFIG, type JsfFeature } from './config';
import { JsfField } from './field';
import { JsfFormContext } from './form-context';
import { htmlRenderers } from './renderers';

/** Per-form engine options. */
export type JsfFormOptions = Omit<FormOptions, 'value' | 'uiSchema'>;

/**
 * Renders a form for a JSON Schema.
 *
 * ```html
 * <jsf-form [schema]="schema" [uiSchema]="ui" [(value)]="value" (validChange)="valid = $event" />
 * ```
 *
 * The component adds no styling. It renders no `<form>` element either, so it can be placed in
 * any form or layout; call {@link submit} to reveal all validation errors.
 */
@Component({
  selector: 'jsf-form',
  imports: [JsfField],
  providers: [JsfFormContext],
  template: `
    @if (context.root(); as root) {
      <jsf-field [node]="root" />
    } @else if (loadError(); as message) {
      <div class="jsf-load-error" role="alert">{{ message }}</div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'jsf-form', '[attr.aria-busy]': '!context.root()' },
})
export class JsonSchemaForm {
  /** The JSON Schema (any dialect from draft 4 to 2020-12). */
  readonly schema = input.required<JsonSchema>();
  /** UI hints by instance location pattern. */
  readonly uiSchema = input<UiSchema>();
  /** Engine options for this form (merged over those from `provideJsonSchemaForm`). */
  readonly options = input<JsfFormOptions>();
  /** Features for this form only (e.g. other renderers), applied over the injected configuration. */
  readonly features = input<JsfFeature[]>([]);
  /** The value, two-way bindable. */
  readonly value = model<unknown>();

  readonly validChange = output<boolean>();
  readonly errorsChange = output<readonly ValidationError[]>();
  /** Emits the engine once the schema is loaded (and after every schema change). */
  readonly ready = output<FormEngine>();

  protected readonly context = inject(JsfFormContext);
  private readonly injected = inject(JSF_CONFIG, { optional: true }) ?? undefined;
  protected readonly loadError = signal<string | undefined>(undefined);

  readonly valid = signal(false);
  readonly errors = signal<readonly ValidationError[]>([]);
  readonly engine = computed(() => this.context.engine());
  private readonly config = computed(() => {
    const config = createConfig(this.injected, this.features());
    // The HTML renderers are always the base; registered renderers outrank them or replace them by name.
    const names = new Set(config.renderers.map((r) => r.name));
    config.renderers = [...htmlRenderers.filter((r) => !names.has(r.name)), ...config.renderers];
    return config;
  });
  private published = false;

  constructor() {
    effect((onCleanup) => {
      const schema = this.schema();
      const uiSchema = this.uiSchema();
      const options = this.options();
      const config = this.config();
      this.context.config.set(config);
      const value = untracked(this.value);
      let cancelled = false;
      let engine: FormEngine | undefined;
      let unsubscribe: (() => void) | undefined;
      this.loadError.set(undefined);

      FormEngine.create(schema, {
        ...config.options,
        ...options,
        optionsProviders: { ...config.options.optionsProviders, ...options?.optionsProviders },
        functions: { ...config.options.functions, ...options?.functions },
        messages: { ...config.options.messages, ...options?.messages },
        uiSchema,
        value,
      }).then(
        (created) => {
          if (cancelled) {
            created.destroy();
            return;
          }
          engine = created;
          unsubscribe = created.subscribe(() => this.publish(created));
          this.context.engine.set(created);
          this.publish(created);
          this.ready.emit(created);
        },
        (error: Error) => {
          if (!cancelled) this.loadError.set(error.message);
        },
      );

      onCleanup(() => {
        cancelled = true;
        unsubscribe?.();
        engine?.destroy();
        this.context.engine.set(undefined);
        this.context.root.set(undefined);
      });
    });

    // value changes from outside
    effect(() => {
      const value = this.value();
      const engine = this.context.engine();
      if (engine && !pointer.deepEqual(value, engine.value)) engine.setValue(value);
    });
  }

  /** Reveals all validation errors. Returns whether the value is valid. */
  submit(): boolean {
    this.context.submitted.set(true);
    return this.context.engine()?.valid ?? false;
  }

  /** Hides validation errors again (e.g. after resetting the value). */
  resetValidationDisplay(): void {
    this.context.submitted.set(false);
    this.context.touched.set(new Set());
  }

  private publish(engine: FormEngine): void {
    this.context.root.set(engine.root);
    if (!pointer.deepEqual(untracked(this.value), engine.value)) this.value.set(engine.value);
    if (!this.published || untracked(this.valid) !== engine.valid) this.validChange.emit(engine.valid);
    this.published = true;
    this.valid.set(engine.valid);
    this.errors.set(engine.errors);
    this.errorsChange.emit(engine.errors);
  }
}
