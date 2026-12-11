import { JsonPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, signal, viewChild } from '@angular/core';
import { JsonSchemaForm, staticOptions, withRenderers, withTexts, type JsfFeature, type JsfFormOptions, type JsonSchema, type ValidationError } from '@dashjoin/json-schema-form';
import { withMaterial } from '@dashjoin/json-schema-form-material';
import { cardArrayRenderer } from './card-array';
import { examples, type Example } from './examples';
import { indentOnTab, Playground, shareLink, stateFromLink } from './playground';

const CITIES: Record<string, string[]> = {
  de: ['Berlin', 'Hamburg', 'Munich', 'Cologne'],
  fr: ['Paris', 'Lyon', 'Marseille'],
  us: ['New York', 'Chicago', 'San Francisco'],
};
const LANGUAGES = ['English', 'German', 'French', 'Spanish', 'Italian', 'Portuguese', 'Dutch', 'Polish', 'Japanese', 'Chinese'];
const isSchema = (value: unknown) => typeof value === 'boolean' || (typeof value === 'object' && value !== null && !Array.isArray(value));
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
  /** Playground mode: the form shows the editable schema instead of an example. */
  readonly playground = signal(false);
  readonly pg = new Playground();
  readonly schema = computed(() => (this.playground() ? this.pg.schema() : this.example().schema));
  readonly uiSchema = computed(() => (this.playground() ? this.pg.uiSchema() : this.example().uiSchema));
  readonly code = computed(() => (this.playground() ? undefined : this.example().code));
  readonly copied = signal(false);
  readonly indentOnTab = indentOnTab;
  readonly look = signal<'plain' | 'material'>('plain');
  readonly features = computed<JsfFeature[]>(() => [
    ...(this.look() === 'material' ? [withMaterial()] : []),
    withRenderers(cardArrayRenderer),
  ]);
  /** The schema editor names its oneOf picker "Type", since each option is a type. */
  readonly editorFeatures = computed<JsfFeature[]>(() => (this.preview() ? [...this.features(), withTexts({ chooseOption: 'Type' })] : this.features()));
  readonly value = signal<unknown>(this.examples[0].value);
  readonly valid = signal(false);
  readonly errors = signal<readonly ValidationError[]>([]);
  readonly tab = signal<'value' | 'schema' | 'ui' | 'code' | 'preview'>('value');
  /** The Schema editor example: its value is a schema, rendered in the "Preview" tab. */
  readonly preview = computed(() => !this.playground() && !!this.example().preview);
  readonly previewSchema = computed(() => (this.preview() && isSchema(this.value()) ? (this.value() as JsonSchema) : true));
  readonly previewValue = signal<unknown>(undefined);
  readonly form = viewChild(JsonSchemaForm);

  /** Width slider of the Grid example; the label shows the measured width and the active breakpoint. */
  readonly formWidth = signal(1000);
  readonly slider = computed(() => !this.playground() && !!this.example().widthSlider);
  readonly measuredWidth = signal(0);
  readonly breakpoint = computed(() => {
    const w = this.measuredWidth();
    return w >= 960 ? 'xl' : w >= 720 ? 'lg' : w >= 560 ? 'md' : w >= 400 ? 'sm' : 'base';
  });
  private readonly formElement = viewChild(JsonSchemaForm, { read: ElementRef });

  /** Shown per example in the "Code" tab: keep `code` in examples.ts in sync. */
  readonly options: JsfFormOptions = {
    optionsProviders: {
      countries: staticOptions([
        { value: 'de', label: 'Germany' },
        { value: 'fr', label: 'France' },
        { value: 'us', label: 'United States' },
      ]),
      cities: { load: ({ deps }) => delay((CITIES[String(deps['country'])] ?? []).map((c) => ({ value: c, label: c }))) },
      languages: { load: ({ query }) => delay(LANGUAGES.filter((l) => l.toLowerCase().includes((query ?? '').toLowerCase())).map((l) => ({ value: l, label: l }))) },
      propertyNames: { load: ({ deps }) => Object.keys((deps['properties'] as object | undefined) ?? {}).map((name) => ({ value: name, label: name })) },
    },
    functions: {
      total: ({ get }) => Math.round(Number(get('1/price') ?? 0) * Number(get('1/quantity') ?? 0) * 100) / 100,
    },
  };

  constructor() {
    const observer = new ResizeObserver(([entry]) => this.measuredWidth.set(Math.round(entry.contentRect.width)));
    inject(DestroyRef).onDestroy(() => observer.disconnect());
    effect(() => {
      const element = this.formElement()?.nativeElement as HTMLElement | undefined;
      observer.disconnect();
      if (element) observer.observe(element);
    });

    const shared = stateFromLink(location.hash);
    if (shared) {
      this.pg.load(shared);
      this.value.set(shared.value);
      this.playground.set(true);
      this.tab.set('schema');
    } else {
      this.openRoute();
    }
    const onHash = () => this.openRoute();
    addEventListener('hashchange', onHash);
    inject(DestroyRef).onDestroy(() => removeEventListener('hashchange', onHash));
  }

  /** `#/schema` (and other example routes) open that example. */
  private openRoute(): void {
    const route = location.hash.match(/^#\/([\w-]+)/)?.[1];
    const index = this.examples.findIndex((e) => e.route === route);
    if (index >= 0 && (this.playground() || index !== this.index())) this.select(index);
  }

  select(index: number): void {
    const example = this.examples[index];
    this.playground.set(false);
    this.index.set(index);
    this.value.set(example.value);
    this.previewValue.set(undefined);
    this.tab.set(example.preview ? 'preview' : example.code ? 'code' : 'value');
    const hash = example.route ? `#/${example.route}` : '';
    if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname + location.search);
  }

  /** Opens the schema built in the Schema editor in the playground. */
  previewInPlayground(): void {
    this.pg.load({ schema: this.previewSchema() });
    this.value.set(this.previewValue());
    this.playground.set(true);
    this.tab.set('schema');
    history.replaceState(null, '', location.pathname + location.search);
  }

  /** Opens the playground, starting from an example (keeping its current value) or from scratch. */
  openPlayground(from?: Example): void {
    if (from) {
      this.pg.load({ schema: from.schema, uiSchema: from.uiSchema });
    } else {
      this.pg.load({ schema: { type: 'object', properties: { name: { type: 'string' } } } });
      this.value.set(undefined);
    }
    this.playground.set(true);
    this.tab.set('schema');
    if (location.hash.startsWith('#/')) history.replaceState(null, '', location.pathname + location.search);
  }

  startFrom(name: string): void {
    this.openPlayground(this.examples.find((e) => e.name === name));
    if (name) this.value.set(this.examples.find((e) => e.name === name)?.value);
  }

  async copyLink(): Promise<void> {
    const link = shareLink({ schema: this.pg.schema(), uiSchema: this.pg.uiSchema(), value: this.value() });
    history.replaceState(null, '', link);
    await navigator.clipboard?.writeText(link).catch(() => undefined);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2000);
  }

  submit(): void {
    this.form()?.submit();
  }
}
