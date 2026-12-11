import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { MatAutocompleteModule, type MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule, type MatChipInputEvent } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { filterOptions, JsfOptionsControl, pointer, type Option } from '@dashjoin/json-schema-form';
import { errorState, JsfErrorState } from './inputs';

const FIELD_STYLES = `:host { display: block; } mat-form-field { width: 100%; }`;
const same = (a: unknown, b: unknown) => pointer.deepEqual(a, b);

/** `mat-select` for enums, `widget: select`, and (with `multiple`) arrays of enum values. */
@Component({
  selector: 'jsf-mat-select',
  imports: [MatFormFieldModule, MatSelectModule, JsfErrorState],
  template: `
    <mat-form-field [class.jsf-show-errors]="showErrors()">
      @if (node().label) {
        <mat-label>{{ node().label }}</mat-label>
      }
      <mat-select
        [id]="id()"
        [value]="node().value"
        [multiple]="multiple()"
        [compareWith]="same"
        [disabled]="node().readOnly"
        [required]="node().required && !node().readOnly"
        [placeholder]="node().ui.placeholder ?? ''"
        [errorStateMatcher]="matcher" [jsfErrorState]="showErrors()"
        (openedChange)="$event ? ensureLoaded() : touch()"
        (selectionChange)="set($event.value)"
      >
        @if (!multiple() && (!node().required || node().nullable)) {
          <mat-option [value]="node().nullable ? null : undefined">{{ texts().empty }}</mat-option>
        }
        @for (option of options(); track $index) {
          <mat-option [value]="option.value" [disabled]="option.disabled">{{ option.label }}</mat-option>
        }
        @if (!multiple() && missing()) {
          <mat-option [value]="node().value">{{ labelOf(node().value) }}</mat-option>
        }
      </mat-select>
      @if (node().description) {
        <mat-hint>{{ node().description }}</mat-hint>
      }
      @for (error of node().errors; track $index) {
        <mat-error>{{ error.message }}</mat-error>
      }
      @if (loadError(); as error) {
        <mat-error>{{ error }}</mat-error>
      }
    </mat-form-field>
  `,
  styles: FIELD_STYLES,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatSelectRenderer extends JsfOptionsControl {
  readonly matcher = errorState(this);
  readonly same = same;
  readonly multiple = computed(() => this.node().kind === 'array');
  readonly missing = computed(() => this.node().value !== undefined && this.node().value !== null && !this.options().some((o) => same(o.value, this.node().value)));

  protected override staticOptions(): Option[] {
    return this.node().kind === 'array' ? (this.node().itemOptions ?? []) : (this.node().options ?? []);
  }
}

@Component({
  selector: 'jsf-mat-radio',
  imports: [MatRadioModule],
  template: `
    <div class="jsf-mat-radio" role="group" [attr.aria-labelledby]="id() + '--label'" [attr.aria-describedby]="describedBy()">
      @if (node().label) {
        <div class="label" [id]="id() + '--label'">{{ node().label }}</div>
      }
      <mat-radio-group [value]="node().value" [disabled]="node().readOnly" (change)="set($event.value); touch()">
        @for (option of options(); track $index) {
          <mat-radio-button [value]="option.value" [disabled]="option.disabled">{{ option.label }}</mat-radio-button>
        }
      </mat-radio-group>
      @if (node().description) {
        <div class="hint" [id]="helpId()">{{ node().description }}</div>
      }
      @if (showErrors()) {
        @for (error of node().errors; track $index) {
          <div class="error" role="alert">{{ error.message }}</div>
        }
      }
    </div>
  `,
  styles: `:host { display: block; margin-bottom: 12px; } .hint, .error { font-size: 12px; } .error { color: var(--mat-sys-error, #b00020); }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatRadioRenderer extends JsfOptionsControl {}

@Component({
  selector: 'jsf-mat-checkboxes',
  imports: [MatCheckboxModule],
  template: `
    <div role="group" [attr.aria-labelledby]="id() + '--label'" [attr.aria-describedby]="describedBy()" (focusin)="ensureLoaded()">
      @if (node().label) {
        <div class="label" [id]="id() + '--label'">{{ node().label }}</div>
      }
      @for (option of options(); track $index) {
        <mat-checkbox [checked]="isSelected(option)" [disabled]="node().readOnly || option.disabled" (change)="toggle(option, $event.checked)">{{ option.label }}</mat-checkbox>
      }
      @if (showErrors()) {
        @for (error of node().errors; track $index) {
          <div class="error" role="alert">{{ error.message }}</div>
        }
      }
    </div>
  `,
  styles: `:host { display: block; margin-bottom: 12px; } .error { font-size: 12px; color: var(--mat-sys-error, #b00020); }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatCheckboxesRenderer extends JsfOptionsControl {
  protected override readonly searchEagerly = true;
  protected override staticOptions(): Option[] {
    return this.node().itemOptions ?? [];
  }

  private values(): unknown[] {
    return Array.isArray(this.node().value) ? (this.node().value as unknown[]) : [];
  }

  isSelected(option: Option): boolean {
    return this.values().some((v) => same(v, option.value));
  }

  toggle(option: Option, checked: boolean): void {
    const without = this.values().filter((v) => !same(v, option.value));
    this.set(checked ? this.options().filter((o) => o === option || without.some((v) => same(v, o.value))).map((o) => o.value) : without);
    this.touch();
  }
}

/** Autocomplete for dynamic options (`ui.options`) or `widget: autocomplete`. */
@Component({
  selector: 'jsf-mat-autocomplete',
  imports: [MatFormFieldModule, MatInputModule, MatAutocompleteModule, JsfErrorState],
  template: `
    <mat-form-field [class.jsf-show-errors]="showErrors()">
      @if (node().label) {
        <mat-label>{{ node().label }}</mat-label>
      }
      <input
        matInput
        [id]="id()"
        [value]="text()"
        [readonly]="node().readOnly"
        [required]="node().required && !node().readOnly"
        [placeholder]="node().ui.placeholder ?? ''"
        [errorStateMatcher]="matcher" [jsfErrorState]="showErrors()"
        [matAutocomplete]="auto"
        [matAutocompleteDisabled]="node().readOnly"
        (input)="onInput($event)"
        (focus)="onFocus()"
        (blur)="onBlur()"
      />
      <mat-autocomplete #auto [displayWith]="display" (optionSelected)="onSelected($event)">
        @if (loading()) {
          <mat-option disabled>{{ texts().loading }}</mat-option>
        }
        @for (option of visible(); track $index) {
          <mat-option [value]="option.value" [disabled]="option.disabled">{{ option.label }}</mat-option>
        }
      </mat-autocomplete>
      @if (node().description) {
        <mat-hint>{{ node().description }}</mat-hint>
      }
      @for (error of node().errors; track $index) {
        <mat-error>{{ error.message }}</mat-error>
      }
    </mat-form-field>
  `,
  styles: FIELD_STYLES,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatAutocompleteRenderer extends JsfOptionsControl {
  readonly matcher = errorState(this);
  readonly query = signal<string | undefined>(undefined);
  readonly text = computed(() => this.query() ?? this.labelOf(this.node().value));
  readonly visible = computed(() => (this.node().ui.options?.load === 'search' ? this.options() : filterOptions(this.options(), this.query())));
  readonly display = (value: unknown) => this.labelOf(value);
  private timer?: ReturnType<typeof setTimeout>;

  onFocus(): void {
    this.ensureLoaded();
    if (this.node().ui.options?.load === 'search') this.load(this.query() ?? '');
  }

  onInput(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.query.set(text);
    if (!this.node().ui.options?.strict) this.set(text === '' ? undefined : text);
    clearTimeout(this.timer);
    if (this.node().ui.options?.load === 'search') this.timer = setTimeout(() => this.load(text), Number(this.node().ui['debounce'] ?? 250));
    else this.load(text);
  }

  onSelected(event: MatAutocompleteSelectedEvent): void {
    this.query.set(undefined);
    this.set(event.option.value);
  }

  onBlur(): void {
    // keep typed text until the panel's selection (if any) has been processed
    setTimeout(() => {
      this.query.set(undefined);
      this.touch();
    }, 150);
  }

  override ngOnDestroy(): void {
    clearTimeout(this.timer);
    super.ngOnDestroy();
  }
}

/** Chips for arrays of strings (`widget: chips`), with suggestions from enum items or `ui.options`. */
@Component({
  selector: 'jsf-mat-chips',
  imports: [MatFormFieldModule, MatChipsModule, MatAutocompleteModule, JsfErrorState],
  template: `
    <mat-form-field [class.jsf-show-errors]="showErrors()">
      @if (node().label) {
        <mat-label>{{ node().label }}</mat-label>
      }
      <mat-chip-grid #grid [disabled]="node().readOnly" [errorStateMatcher]="matcher" [jsfErrorState]="showErrors()">
        @for (value of values(); track $index) {
          <mat-chip-row (removed)="remove($index)">
            {{ labelOf(value) }}
            <button matChipRemove [attr.aria-label]="texts().remove + ' ' + labelOf(value)">✕</button>
          </mat-chip-row>
        }
        <input
          [id]="id()"
          [matChipInputFor]="grid"
          [matAutocomplete]="auto"
          [placeholder]="node().ui.placeholder ?? ''"
          (matChipInputTokenEnd)="onToken($event)"
          (input)="query.set($any($event.target).value); load($any($event.target).value)"
          (focus)="ensureLoaded()"
          (blur)="touch()"
        />
      </mat-chip-grid>
      <mat-autocomplete #auto (optionSelected)="onSelected($event)">
        @for (option of suggestions(); track $index) {
          <mat-option [value]="option.value">{{ option.label }}</mat-option>
        }
      </mat-autocomplete>
      @if (node().description) {
        <mat-hint>{{ node().description }}</mat-hint>
      }
      @for (error of node().errors; track $index) {
        <mat-error>{{ error.message }}</mat-error>
      }
    </mat-form-field>
  `,
  styles: FIELD_STYLES,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatChipsRenderer extends JsfOptionsControl {
  readonly matcher = errorState(this);
  readonly query = signal('');
  readonly values = computed(() => (Array.isArray(this.node().value) ? (this.node().value as unknown[]) : []));
  readonly strict = computed(() => !!this.node().itemOptions || !!this.node().ui.options?.strict);
  readonly suggestions = computed(() => filterOptions(this.options(), this.query()).filter((o) => !this.values().some((v) => same(v, o.value))));

  protected override staticOptions(): Option[] {
    return this.node().itemOptions ?? [];
  }

  onToken(event: MatChipInputEvent): void {
    const text = event.value.trim();
    event.chipInput.clear();
    this.query.set('');
    if (!text) return;
    const match = this.options().find((o) => o.label.toLowerCase() === text.toLowerCase());
    if (match) this.add(match.value);
    else if (!this.strict()) this.add(text);
  }

  onSelected(event: MatAutocompleteSelectedEvent): void {
    this.add(event.option.value);
    this.query.set('');
  }

  add(value: unknown): void {
    if (this.values().some((v) => same(v, value))) return;
    this.set([...this.values(), value]);
  }

  remove(index: number): void {
    const next = this.values().slice();
    next.splice(index, 1);
    this.set(next);
  }
}
