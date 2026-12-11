import { JsonPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, signal, viewChild } from '@angular/core';
import { JsonSchemaForm, staticOptions, type JsfFeature, type JsfFormOptions, type ValidationError } from '@dashjoin/json-schema-form';
import { withMaterial } from '@dashjoin/json-schema-form-material';
import { examples } from './examples';

const CITIES: Record<string, string[]> = {
  de: ['Berlin', 'Hamburg', 'Munich', 'Cologne'],
  fr: ['Paris', 'Lyon', 'Marseille'],
  us: ['New York', 'Chicago', 'San Francisco'],
};
const LANGUAGES = ['English', 'German', 'French', 'Spanish', 'Italian', 'Portuguese', 'Dutch', 'Polish', 'Japanese', 'Chinese'];
const delay = <T,>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 300));

@Component({
  selector: 'app-root',
  imports: [JsonSchemaForm, JsonPipe],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  readonly examples = examples;
  readonly index = signal(0);
  readonly example = computed(() => this.examples[this.index()]);
  readonly look = signal<'plain' | 'material'>('plain');
  readonly features = computed<JsfFeature[]>(() => (this.look() === 'material' ? [withMaterial()] : []));
  readonly value = signal<unknown>(this.examples[0].value);
  readonly valid = signal(false);
  readonly errors = signal<readonly ValidationError[]>([]);
  readonly tab = signal<'value' | 'schema' | 'ui'>('value');
  readonly form = viewChild(JsonSchemaForm);

  readonly options: JsfFormOptions = {
    optionsProviders: {
      countries: staticOptions([
        { value: 'de', label: 'Germany' },
        { value: 'fr', label: 'France' },
        { value: 'us', label: 'United States' },
      ]),
      cities: { load: ({ deps }) => delay((CITIES[String(deps['country'])] ?? []).map((c) => ({ value: c, label: c }))) },
      languages: { load: ({ query }) => delay(LANGUAGES.filter((l) => l.toLowerCase().includes((query ?? '').toLowerCase())).map((l) => ({ value: l, label: l }))) },
    },
    functions: {
      total: ({ get }) => Math.round(Number(get('1/price') ?? 0) * Number(get('1/quantity') ?? 0) * 100) / 100,
    },
  };

  select(index: number): void {
    this.index.set(index);
    this.value.set(this.examples[index].value);
  }

  submit(): void {
    this.form()?.submit();
  }
}
