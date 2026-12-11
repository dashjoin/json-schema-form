import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { pointer } from '@dashjoin/json-schema-form-core';
import { JsfControl, JsfLabel, JsfMessages } from '../control';

const INPUT_TYPES = new Set(['password', 'email', 'url', 'tel', 'color', 'date', 'time', 'datetime-local', 'month', 'week', 'search']);

/** HTML input type for a string node: from `ui.widget`, else from `format`. */
export function inputTypeFor(widget: string | undefined, format: string | undefined): string {
  if (widget === 'datetime') return 'datetime-local';
  if (widget && INPUT_TYPES.has(widget)) return widget;
  switch (format) {
    case 'email':
    case 'idn-email':
      return 'email';
    case 'uri':
    case 'iri':
      return 'url';
    case 'date':
      return 'date';
    case 'time':
      return 'time';
    case 'date-time':
      return 'datetime-local';
    default:
      return 'text';
  }
}

/** Converts between JSON Schema `format`s and the values of `<input type=…>`. */
export function toInputValue(value: unknown, type: string): string {
  if (value === undefined || value === null) return '';
  const text = String(value);
  if (type === 'datetime-local' && text) {
    const date = new Date(text);
    if (isNaN(date.getTime())) return text;
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }
  if (type === 'time') return text.slice(0, 5);
  return text;
}

export function fromInputValue(text: string, type: string, format: string | undefined): string {
  if (!text) return text;
  // RFC 3339 date-time / full-time need seconds and an offset
  if (type === 'datetime-local' && format === 'date-time') return new Date(text).toISOString();
  if (type === 'time' && format === 'time') return text.length === 5 ? `${text}:00Z` : text;
  return text;
}

/** `<input>` for strings; `examples` become suggestions (`<datalist>`). */
@Component({
  selector: 'jsf-string',
  imports: [JsfLabel, JsfMessages],
  template: `
    @if (node().label) {
      <label jsfLabel [node]="node()" [for]="id()"></label>
    }
    <input
      class="jsf-input"
      [id]="id()"
      [type]="type()"
      [value]="text()"
      [readOnly]="node().readOnly"
      [required]="node().required"
      [attr.minlength]="node().constraints.minLength ?? null"
      [attr.maxlength]="node().constraints.maxLength ?? null"
      [attr.placeholder]="node().ui.placeholder ?? null"
      [attr.list]="node().options?.length ? id() + '--list' : null"
      [attr.aria-invalid]="showErrors()"
      [attr.aria-describedby]="describedBy()"
      [attr.aria-label]="node().label ? null : node().pointer"
      (input)="onInput($event)"
      (blur)="touch()"
    />
    @if (node().options?.length) {
      <datalist [id]="id() + '--list'">
        @for (option of node().options; track $index) {
          <option [value]="option.value">{{ option.label }}</option>
        }
      </datalist>
    }
    <jsf-messages [node]="node()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfStringInput extends JsfControl {
  readonly type = computed(() => inputTypeFor(this.node().ui.widget, this.node().constraints.format));
  readonly text = computed(() => toInputValue(this.node().value, this.type()));

  onInput(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.set(text === '' && !this.inArray() ? undefined : fromInputValue(text, this.type(), this.node().constraints.format));
  }
}

@Component({
  selector: 'jsf-textarea',
  imports: [JsfLabel, JsfMessages],
  template: `
    @if (node().label) {
      <label jsfLabel [node]="node()" [for]="id()"></label>
    }
    <textarea
      class="jsf-textarea"
      [id]="id()"
      [value]="node().value ?? ''"
      [readOnly]="node().readOnly"
      [required]="node().required"
      [attr.rows]="node().ui['rows'] ?? null"
      [attr.maxlength]="node().constraints.maxLength ?? null"
      [attr.placeholder]="node().ui.placeholder ?? null"
      [attr.aria-invalid]="showErrors()"
      [attr.aria-describedby]="describedBy()"
      (input)="onInput($event)"
      (blur)="touch()"
    ></textarea>
    <jsf-messages [node]="node()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfTextarea extends JsfControl {
  onInput(event: Event): void {
    const text = (event.target as HTMLTextAreaElement).value;
    this.set(text === '' && !this.inArray() ? undefined : text);
  }
}

@Component({
  selector: 'jsf-number',
  imports: [JsfLabel, JsfMessages],
  template: `
    @if (node().label) {
      <label jsfLabel [node]="node()" [for]="id()"></label>
    }
    <input
      class="jsf-input"
      type="number"
      [id]="id()"
      [value]="node().value ?? ''"
      [readOnly]="node().readOnly"
      [required]="node().required"
      [attr.min]="node().constraints.minimum ?? node().constraints.exclusiveMinimum ?? null"
      [attr.max]="node().constraints.maximum ?? node().constraints.exclusiveMaximum ?? null"
      [attr.step]="step()"
      [attr.placeholder]="node().ui.placeholder ?? null"
      [attr.aria-invalid]="showErrors()"
      [attr.aria-describedby]="describedBy()"
      (input)="onInput($event)"
      (blur)="touch()"
    />
    <jsf-messages [node]="node()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfNumberInput extends JsfControl {
  readonly step = computed(() => this.node().constraints.multipleOf ?? (this.node().kind === 'integer' ? 1 : 'any'));

  onInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.value === '') this.set(this.inArray() ? null : undefined);
    else if (!isNaN(input.valueAsNumber)) this.set(input.valueAsNumber);
  }
}

@Component({
  selector: 'jsf-checkbox',
  imports: [JsfLabel, JsfMessages],
  template: `
    <input
      class="jsf-checkbox"
      type="checkbox"
      [id]="id()"
      [checked]="node().value === true"
      [disabled]="node().readOnly"
      [attr.aria-invalid]="showErrors()"
      [attr.aria-describedby]="describedBy()"
      (change)="onChange($event)"
      (blur)="touch()"
    />
    @if (node().label) {
      <label jsfLabel [node]="node()" [for]="id()"></label>
    }
    <jsf-messages [node]="node()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfCheckbox extends JsfControl {
  onChange(event: Event): void {
    this.set((event.target as HTMLInputElement).checked);
    this.touch();
  }
}

/**
 * File input. Stores base64 if `contentEncoding: base64`, text for textual `contentMediaType`s,
 * otherwise a data URL.
 */
@Component({
  selector: 'jsf-file',
  imports: [JsfLabel, JsfMessages],
  template: `
    @if (node().label) {
      <label jsfLabel [node]="node()" [for]="id()"></label>
    }
    <input
      class="jsf-file"
      type="file"
      [id]="id()"
      [disabled]="node().readOnly"
      [attr.accept]="node().constraints.contentMediaType ?? node().ui['accept'] ?? null"
      [attr.aria-invalid]="showErrors()"
      [attr.aria-describedby]="describedBy()"
      (change)="onChange($event)"
    />
    @if (node().value) {
      <span class="jsf-file-info">{{ texts().file(fileName(), size()) }}</span>
      @if (!node().readOnly) {
        <button type="button" class="jsf-remove" (click)="set(undefined)">{{ texts().remove }}</button>
      }
    }
    <jsf-messages [node]="node()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfFileInput extends JsfControl {
  readonly fileName = signal<string | undefined>(undefined);
  readonly size = computed(() => String(this.node().value ?? '').length);

  onChange(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    this.touch();
    if (!file) return;
    this.fileName.set(file.name);
    const { contentEncoding, contentMediaType } = this.node().constraints;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      this.set(contentEncoding === 'base64' ? result.slice(result.indexOf(',') + 1) : result);
    };
    const textual = !contentEncoding && contentMediaType && /^text\/|json|xml|csv/.test(contentMediaType);
    if (textual) reader.readAsText(file);
    else reader.readAsDataURL(file);
  }
}

/** Raw JSON editor, for schemas without usable type information. */
@Component({
  selector: 'jsf-json',
  imports: [JsfLabel, JsfMessages],
  template: `
    @if (node().label) {
      <label jsfLabel [node]="node()" [for]="id()"></label>
    }
    <textarea
      class="jsf-json"
      spellcheck="false"
      [id]="id()"
      [value]="text()"
      [readOnly]="node().readOnly"
      [attr.aria-invalid]="showErrors() || parseError()"
      [attr.aria-describedby]="describedBy()"
      (input)="onInput($event)"
      (blur)="touch()"
    ></textarea>
    @if (parseError()) {
      <span class="jsf-errors" role="alert">{{ texts().invalidJson }}</span>
    }
    <jsf-messages [node]="node()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfJsonEditor extends JsfControl {
  readonly parseError = signal(false);
  /** What the user typed, kept as long as it still describes the value (no reformatting while typing). */
  private readonly local = signal<{ text: string; value: unknown } | undefined>(undefined);
  readonly text = computed(() => {
    const value = this.node().value;
    const local = this.local();
    if (local && pointer.deepEqual(local.value, value)) return local.text;
    return value === undefined ? '' : JSON.stringify(value, null, 2);
  });

  onInput(event: Event): void {
    const text = (event.target as HTMLTextAreaElement).value;
    if (text.trim() === '') {
      const empty = this.inArray() ? null : undefined;
      this.parseError.set(false);
      this.local.set({ text, value: empty });
      this.set(empty);
      return;
    }
    try {
      const value = JSON.parse(text);
      this.parseError.set(false);
      this.local.set({ text, value });
      this.set(value);
    } catch {
      this.parseError.set(true);
    }
  }
}

/** `type: null`: nothing to edit. */
@Component({
  selector: 'jsf-null',
  imports: [JsfLabel],
  template: `
    @if (node().label) {
      <span jsfLabel [node]="node()"></span>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfNull extends JsfControl {}

/** The `false` schema: shows why the value is not allowed. */
@Component({
  selector: 'jsf-never',
  imports: [JsfLabel, JsfMessages],
  template: `
    @if (node().label) {
      <span jsfLabel [node]="node()"></span>
    }
    <jsf-messages [node]="node()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfNever extends JsfControl {}
