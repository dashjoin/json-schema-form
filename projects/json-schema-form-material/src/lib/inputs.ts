import { ChangeDetectionStrategy, Component, computed, Directive, effect, inject, input } from '@angular/core';
import type { Subject } from 'rxjs';
import { provideNativeDateAdapter, type ErrorStateMatcher } from '@angular/material/core';
import { MatAutocompleteModule, type MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldControl, MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { fromInputValue, inputTypeFor, JsfControl, toInputValue } from '@dashjoin/json-schema-form';

/** Error state of Material controls follows the form's error visibility, not Angular forms. */
export function errorState(control: JsfControl): ErrorStateMatcher {
  return { isErrorState: () => control.showErrors() };
}

/**
 * Material form field controls only re-evaluate their error state with Angular forms attached;
 * `[jsfErrorState]` pushes it from the form's error visibility instead.
 */
@Directive({ selector: '[jsfErrorState]' })
export class JsfErrorState {
  readonly jsfErrorState = input(false);

  constructor() {
    const control = inject(MatFormFieldControl);
    effect(() => {
      (control as { errorState: boolean }).errorState = this.jsfErrorState();
      (control.stateChanges as Subject<void> | undefined)?.next();
    });
  }
}

const FIELD_STYLES = `:host { display: block; } mat-form-field { width: 100%; }`;

@Component({
  selector: 'jsf-mat-string',
  imports: [MatFormFieldModule, MatInputModule, MatAutocompleteModule, JsfErrorState],
  template: `
    <mat-form-field [class.jsf-show-errors]="showErrors()">
      @if (node().label) {
        <mat-label>{{ node().label }}</mat-label>
      }
      <input
        matInput
        [id]="id()"
        [type]="type()"
        [value]="text()"
        [readonly]="node().readOnly"
        [required]="node().required && !node().readOnly"
        [placeholder]="node().ui.placeholder ?? ''"
        [attr.maxlength]="node().constraints.maxLength ?? null"
        [errorStateMatcher]="matcher" [jsfErrorState]="showErrors()"
        [matAutocomplete]="suggestions"
        [matAutocompleteDisabled]="!node().options?.length || node().readOnly"
        (input)="onInput($event)"
        (blur)="touch()"
      />
      <mat-autocomplete #suggestions (optionSelected)="onSelected($event)">
        @for (option of node().options; track $index) {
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
export class MatStringInput extends JsfControl {
  readonly matcher = errorState(this);
  readonly type = computed(() => inputTypeFor(this.node().ui.widget, this.node().constraints.format));
  readonly text = computed(() => toInputValue(this.node().value, this.type()));

  onInput(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.set(text === '' && !this.inArray() ? undefined : fromInputValue(text, this.type(), this.node().constraints.format));
  }

  onSelected(event: MatAutocompleteSelectedEvent): void {
    this.set(event.option.value);
  }
}

@Component({
  selector: 'jsf-mat-textarea',
  imports: [MatFormFieldModule, MatInputModule, JsfErrorState],
  template: `
    <mat-form-field [class.jsf-show-errors]="showErrors()">
      @if (node().label) {
        <mat-label>{{ node().label }}</mat-label>
      }
      <textarea
        matInput
        [id]="id()"
        [value]="node().value ?? ''"
        [readonly]="node().readOnly"
        [required]="node().required && !node().readOnly"
        [rows]="node().ui['rows'] ?? 4"
        [placeholder]="node().ui.placeholder ?? ''"
        [errorStateMatcher]="matcher" [jsfErrorState]="showErrors()"
        (input)="onInput($event)"
        (blur)="touch()"
      ></textarea>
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
export class MatTextarea extends JsfControl {
  readonly matcher = errorState(this);

  onInput(event: Event): void {
    const text = (event.target as HTMLTextAreaElement).value;
    this.set(text === '' && !this.inArray() ? undefined : text);
  }
}

@Component({
  selector: 'jsf-mat-number',
  imports: [MatFormFieldModule, MatInputModule, JsfErrorState],
  template: `
    <mat-form-field [class.jsf-show-errors]="showErrors()">
      @if (node().label) {
        <mat-label>{{ node().label }}</mat-label>
      }
      <input
        matInput
        type="number"
        [id]="id()"
        [value]="node().value ?? ''"
        [readonly]="node().readOnly"
        [required]="node().required && !node().readOnly"
        [attr.min]="node().constraints.minimum ?? node().constraints.exclusiveMinimum ?? null"
        [attr.max]="node().constraints.maximum ?? node().constraints.exclusiveMaximum ?? null"
        [attr.step]="node().constraints.multipleOf ?? (node().kind === 'integer' ? 1 : 'any')"
        [placeholder]="node().ui.placeholder ?? ''"
        [errorStateMatcher]="matcher" [jsfErrorState]="showErrors()"
        (input)="onInput($event)"
        (blur)="touch()"
      />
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
export class MatNumberInput extends JsfControl {
  readonly matcher = errorState(this);

  onInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.value === '') this.set(this.inArray() ? null : undefined);
    else if (!isNaN(input.valueAsNumber)) this.set(input.valueAsNumber);
  }
}

/** Datepicker for `format: date` (stores `YYYY-MM-DD`). */
@Component({
  selector: 'jsf-mat-date',
  imports: [MatFormFieldModule, MatInputModule, MatDatepickerModule, JsfErrorState],
  providers: [provideNativeDateAdapter()],
  template: `
    <mat-form-field [class.jsf-show-errors]="showErrors()">
      @if (node().label) {
        <mat-label>{{ node().label }}</mat-label>
      }
      <input
        matInput
        [id]="id()"
        [matDatepicker]="picker"
        [value]="date()"
        [readonly]="node().readOnly"
        [required]="node().required && !node().readOnly"
        [errorStateMatcher]="matcher" [jsfErrorState]="showErrors()"
        (dateChange)="onDate($event.value)"
        (blur)="touch()"
      />
      <mat-datepicker-toggle matIconSuffix [for]="picker" [disabled]="node().readOnly" />
      <mat-datepicker #picker />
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
export class MatDateInput extends JsfControl {
  readonly matcher = errorState(this);
  readonly date = computed(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(this.node().value ?? ''));
    return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
  });

  onDate(date: Date | null): void {
    if (!date) return this.set(this.inArray() ? '' : undefined);
    const pad = (n: number) => String(n).padStart(2, '0');
    this.set(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`);
  }
}

/** Checkbox, or slide toggle with `widget: toggle`. */
@Component({
  selector: 'jsf-mat-boolean',
  imports: [MatCheckboxModule, MatSlideToggleModule],
  template: `
    @if (node().ui.widget === 'toggle') {
      <mat-slide-toggle [id]="id()" [checked]="node().value === true" [disabled]="node().readOnly" [attr.aria-describedby]="describedBy()" (change)="set($event.checked); touch()">
        {{ node().label }}
      </mat-slide-toggle>
    } @else {
      <mat-checkbox [id]="id()" [checked]="node().value === true" [disabled]="node().readOnly" [attr.aria-describedby]="describedBy()" (change)="set($event.checked); touch()">
        {{ node().label }}
      </mat-checkbox>
    }
    @if (node().description) {
      <div class="mat-mdc-form-field-hint" [id]="helpId()">{{ node().description }}</div>
    }
    @if (showErrors()) {
      @for (error of node().errors; track $index) {
        <div class="mat-mdc-form-field-error" role="alert">{{ error.message }}</div>
      }
    }
  `,
  styles: `:host { display: block; margin-bottom: 12px; } div { font-size: var(--mat-sys-body-small-size, 12px); padding-left: 8px; }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatBoolean extends JsfControl {}
