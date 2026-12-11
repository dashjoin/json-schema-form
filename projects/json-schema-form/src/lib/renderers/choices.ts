import { ChangeDetectionStrategy, Component, computed, Directive, effect, OnDestroy, signal, untracked } from '@angular/core';
import { filterOptions, pointer, type Json, type Option } from '@dashjoin/json-schema-form-core';
import { JsfControl, JsfLabel, JsfMessages } from '../control';

/**
 * Base for renderers with options: static ones from the schema (`enum`, `oneOf` of consts,
 * `examples`) or dynamic ones from an options provider (`ui.options`).
 */
@Directive()
export abstract class JsfOptionsControl extends JsfControl implements OnDestroy {
  readonly options = signal<Option[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal<string | undefined>(undefined);
  /** Labels of stored values that are not among the loaded options. */
  readonly knownLabels = signal<Option[]>([]);
  private controller?: AbortController;
  private lastKey?: string;
  private loadedOnce = false;
  /** Renderers that show all options at once (checkboxes) load search providers with an empty query. */
  protected readonly searchEagerly: boolean = false;

  constructor() {
    super();
    effect(() => {
      const node = this.node();
      const config = node.ui.options;
      if (!config) {
        this.options.set(this.staticOptions());
        return;
      }
      // reload when the configuration or the values it depends on change
      const engine = this.context.engine();
      const deps = Object.values(config.dependsOn ?? {}).map((p) => pointer.getIn(engine?.value, pointer.resolvePointer(p, node.pointer)));
      const key = JSON.stringify([config, deps]);
      if (key === this.lastKey) return;
      const changed = this.lastKey !== undefined;
      this.lastKey = key;
      if (config.load === 'search') {
        if (this.searchEagerly) untracked(() => this.load(''));
        return;
      }
      if (config.load === 'eager' || this.loadedOnce || changed || node.value !== undefined) untracked(() => this.load());
    });
  }

  /** Static options of this node (overridden by multi-selects to use item options). */
  protected staticOptions(): Option[] {
    return this.node().options ?? [];
  }

  /** Loads dynamic options (for `load: "search"` with the query). */
  load(query?: string): void {
    if (!this.node().ui.options) {
      this.options.set(filterOptions(this.staticOptions(), query));
      return;
    }
    this.controller?.abort();
    const controller = (this.controller = new AbortController());
    this.loadedOnce = true;
    this.loading.set(true);
    this.loadError.set(undefined);
    const engine = this.context.engine();
    if (!engine) return;
    engine.loadOptions(this.node().pointer, query, controller.signal).then(
      (options) => {
        if (controller.signal.aborted) return;
        this.options.set(options);
        this.loading.set(false);
        this.resolveLabels();
      },
      (error: Error) => {
        if (controller.signal.aborted) return;
        this.loading.set(false);
        this.loadError.set(error.message);
      },
    );
  }

  /** Loads lazily configured options on first use. */
  ensureLoaded(): void {
    const config = this.node().ui.options;
    if (config && config.load !== 'search' && !this.loadedOnce) this.load();
  }

  /** The label of a value: from the options, from resolved labels, or the value itself. */
  labelOf(value: unknown): string {
    if (value === undefined || value === null) return '';
    const option = [...this.options(), ...this.knownLabels()].find((o) => pointer.deepEqual(o.value, value));
    return option ? option.label : String(value);
  }

  /** Asks the provider for labels of stored values that are not among the options. */
  protected resolveLabels(): void {
    const value = this.node().value;
    const values = (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]) as Json[];
    const missing = values.filter((v) => ![...this.options(), ...this.knownLabels()].some((o) => pointer.deepEqual(o.value, v)));
    if (!missing.length || !this.node().ui.options) return;
    this.context
      .engine()
      ?.optionLabels(this.node().pointer, missing)
      .then(
        (labels) => this.knownLabels.update((known) => [...known, ...labels]),
        () => undefined,
      );
  }

  ngOnDestroy(): void {
    this.controller?.abort();
  }
}

/** `<select>` for enums and `widget: select`. */
@Component({
  selector: 'jsf-select',
  imports: [JsfLabel, JsfMessages],
  template: `
    @if (node().label) {
      <label jsfLabel [node]="node()" [for]="id()"></label>
    }
    <select
      class="jsf-select"
      [id]="id()"
      [disabled]="node().readOnly"
      [required]="node().required"
      [attr.aria-invalid]="showErrors()"
      [attr.aria-describedby]="describedBy()"
      [attr.aria-busy]="loading()"
      (focus)="ensureLoaded()"
      (change)="onChange($event)"
      (blur)="touch()"
    >
      @if (offerEmpty()) {
        <option value="" [selected]="selected() < 0 && node().value === undefined">{{ node().ui.placeholder ?? texts().empty }}</option>
      }
      @for (option of options(); track $index) {
        <option [value]="$index" [selected]="$index === selected()" [disabled]="option.disabled">{{ option.label }}</option>
      }
      @if (selected() < 0 && node().value !== undefined) {
        <option value="current" selected>{{ labelOf(node().value) }}</option>
      }
    </select>
    @if (loadError(); as error) {
      <span class="jsf-errors" role="alert">{{ error }}</span>
    }
    <jsf-messages [node]="node()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfSelect extends JsfOptionsControl {
  readonly selected = computed(() => this.options().findIndex((o) => pointer.deepEqual(o.value, this.node().value)));
  readonly offerEmpty = computed(() => !this.node().required || this.node().nullable || this.selected() < 0);

  onChange(event: Event): void {
    const raw = (event.target as HTMLSelectElement).value;
    if (raw === 'current') return;
    if (raw === '') this.set(this.node().nullable ? null : undefined);
    else this.set(this.options()[Number(raw)]?.value);
  }
}

/** Radio buttons (`widget: radio`). */
@Component({
  selector: 'jsf-radio',
  imports: [JsfLabel, JsfMessages],
  template: `
    <fieldset class="jsf-radio-group" [disabled]="node().readOnly" [attr.aria-describedby]="describedBy()">
      @if (node().label) {
        <legend jsfLabel [node]="node()"></legend>
      }
      @for (option of options(); track $index) {
        <label class="jsf-radio">
          <input type="radio" [name]="id()" [checked]="isSelected(option)" [disabled]="option.disabled" (change)="set(option.value); touch()" />
          {{ option.label }}
        </label>
      }
    </fieldset>
    <jsf-messages [node]="node()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfRadio extends JsfOptionsControl {
  isSelected(option: Option): boolean {
    return pointer.deepEqual(option.value, this.node().value);
  }
}

/** Checkboxes for arrays of enum values (or with `ui.options`). */
@Component({
  selector: 'jsf-checkboxes',
  imports: [JsfLabel, JsfMessages],
  template: `
    <fieldset class="jsf-checkbox-group" [disabled]="node().readOnly" [attr.aria-describedby]="describedBy()" (focusin)="ensureLoaded()">
      @if (node().label) {
        <legend jsfLabel [node]="node()"></legend>
      }
      @for (option of options(); track $index) {
        <label class="jsf-checkbox-option">
          <input type="checkbox" [checked]="isSelected(option)" [disabled]="option.disabled" (change)="toggle(option, $event)" />
          {{ option.label }}
        </label>
      }
    </fieldset>
    <jsf-messages [node]="node()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfCheckboxes extends JsfOptionsControl {
  protected override readonly searchEagerly = true;
  protected override staticOptions(): Option[] {
    return this.node().itemOptions ?? [];
  }

  private values(): unknown[] {
    const value = this.node().value;
    return Array.isArray(value) ? value : [];
  }

  isSelected(option: Option): boolean {
    return this.values().some((v) => pointer.deepEqual(v, option.value));
  }

  toggle(option: Option, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const without = this.values().filter((v) => !pointer.deepEqual(v, option.value));
    // keep the order of the options
    const next = checked ? this.options().filter((o) => o === option || without.some((v) => pointer.deepEqual(v, o.value))).map((o) => o.value) : without;
    this.set(next);
    this.touch();
  }
}

/**
 * Accessible combobox (input + listbox). Free text unless `ui.options.strict`; with
 * `ui.options.load: "search"` every (debounced) query goes to the provider.
 */
@Component({
  selector: 'jsf-autocomplete',
  imports: [JsfLabel, JsfMessages],
  template: `
    @if (node().label) {
      <label jsfLabel [node]="node()" [for]="id()"></label>
    }
    <span class="jsf-combobox">
      <input
        class="jsf-input"
        role="combobox"
        autocomplete="off"
        aria-autocomplete="list"
        [id]="id()"
        [value]="text()"
        [readOnly]="node().readOnly"
        [required]="node().required"
        [attr.placeholder]="node().ui.placeholder ?? null"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="id() + '--listbox'"
        [attr.aria-activedescendant]="active() >= 0 ? id() + '--option-' + active() : null"
        [attr.aria-invalid]="showErrors()"
        [attr.aria-describedby]="describedBy()"
        (input)="onInput($event)"
        (focus)="onFocus()"
        (blur)="onBlur()"
        (keydown)="onKey($event)"
      />
      @if (open()) {
        <ul class="jsf-listbox" role="listbox" [id]="id() + '--listbox'">
          @if (loading()) {
            <li class="jsf-listbox-status" aria-disabled="true">{{ texts().loading }}</li>
          } @else {
            @for (option of visible(); track $index) {
              <li role="option" [id]="id() + '--option-' + $index" [attr.aria-selected]="$index === active()" [attr.aria-disabled]="option.disabled || null" (mousedown)="$event.preventDefault(); choose(option)">
                {{ option.label }}
                @if (option.description) {
                  <small class="jsf-option-description">{{ option.description }}</small>
                }
              </li>
            } @empty {
              <li class="jsf-listbox-status" aria-disabled="true">{{ loadError() ?? texts().noOptions }}</li>
            }
          }
        </ul>
      }
    </span>
    <jsf-messages [node]="node()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsfAutocomplete extends JsfOptionsControl {
  /** What the user typed; undefined while not editing. */
  readonly query = signal<string | undefined>(undefined);
  readonly open = signal(false);
  readonly active = signal(-1);
  readonly strict = computed(() => this.node().ui.options?.strict ?? false);
  readonly text = computed(() => this.query() ?? this.labelOf(this.node().value));
  readonly visible = computed(() => (this.node().ui.options?.load === 'search' ? this.options() : filterOptions(this.options(), this.query())));
  private timer?: ReturnType<typeof setTimeout>;

  onFocus(): void {
    if (this.node().readOnly) return;
    this.ensureLoaded();
    if (this.node().ui.options?.load === 'search') this.load(this.query() ?? '');
    this.open.set(true);
  }

  onInput(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.query.set(text);
    this.open.set(true);
    this.active.set(-1);
    if (!this.strict()) this.set(text === '' ? (this.inArray() ? '' : undefined) : this.coerce(text));
    if (this.node().ui.options?.load === 'search') {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.load(text), Number(this.node().ui['debounce'] ?? 250));
    } else this.load(text);
  }

  onBlur(): void {
    this.open.set(false);
    const query = this.query();
    if (query !== undefined && this.strict()) {
      const match = this.options().find((o) => o.label.toLowerCase() === query.toLowerCase());
      if (match) this.set(match.value);
      else if (query === '') this.set(undefined);
    }
    this.query.set(undefined);
    this.touch();
  }

  onKey(event: KeyboardEvent): void {
    const count = this.visible().length;
    switch (event.key) {
      case 'ArrowDown':
        this.open.set(true);
        this.active.set(count ? (this.active() + 1) % count : -1);
        event.preventDefault();
        break;
      case 'ArrowUp':
        this.active.set(count ? (this.active() - 1 + count) % count : -1);
        event.preventDefault();
        break;
      case 'Enter':
        if (this.open() && this.active() >= 0) {
          this.choose(this.visible()[this.active()]);
          event.preventDefault();
        }
        break;
      case 'Escape':
        this.open.set(false);
        break;
    }
  }

  choose(option: Option): void {
    if (option.disabled) return;
    this.set(option.value);
    this.query.set(undefined);
    this.open.set(false);
    this.active.set(-1);
  }

  private coerce(text: string): unknown {
    const kind = this.node().kind;
    if ((kind === 'number' || kind === 'integer') && text.trim() !== '' && !isNaN(Number(text))) return Number(text);
    return text;
  }

  override ngOnDestroy(): void {
    clearTimeout(this.timer);
    super.ngOnDestroy();
  }
}
