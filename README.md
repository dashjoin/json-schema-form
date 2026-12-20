# json-schema-form

Generate forms from [JSON Schema](https://json-schema.org). Version 2 is a rewrite. It has no backwards compatibility with 1.x.

* **Standards compliant.** Validation uses [Hyperjump](https://github.com/hyperjump-io/json-schema) and covers drafts 4, 6, 7, 2019-09 and 2020-12: `$ref` and `$dynamicRef`, remote references, `if`/`then`/`else`, `dependentSchemas`, `unevaluated*` and formats. The form engine passes the official JSON-Schema-Test-Suite through its own API. The only failures are a few edge cases that also fail in the underlying validator.
* **Style agnostic.** The default renderers emit plain semantic HTML: `fieldset`, `legend`, `label`, native inputs, ARIA attributes, `jsf-*` classes and `data-*` attributes, with no CSS. Use your own styles, pick the optional Angular Material renderers, or register your own components.
* **Headless core.** All schema logic lives in a framework-free TypeScript engine. The Angular binding is a thin layer on top, and other bindings can be added.

**[Live demo and playground](https://dashjoin.github.io/)** (the 1.x demo is at [/v1/](https://dashjoin.github.io/v1/)). The demo also has a [schema editor](https://dashjoin.github.io/#/schema): a form, generated from a form-friendly subset of JSON Schema, that builds JSON Schemas and previews them ([source](projects/demo/src/app/schema-editor.ts)). A minimal app to fork: [open in StackBlitz](https://stackblitz.com/github/dashjoin/json-schema-form/tree/master/examples/stackblitz?file=src%2Fapp%2Fapp.ts) ([source](examples/stackblitz)).

| Package | What it is |
| --- | --- |
| `@dashjoin/json-schema-form-core` | Framework-free engine: schema loading, validation, form tree, options, computed fields |
| `@dashjoin/json-schema-form` | Angular component (signals, standalone) with unstyled HTML renderers; re-exports the core |
| `@dashjoin/json-schema-form-material` | Optional Angular Material renderers |

## Quick start (Angular)

```bash
npm install @dashjoin/json-schema-form
```

```ts
// app.config.ts
import { provideJsonSchemaForm } from '@dashjoin/json-schema-form';
export const appConfig = { providers: [provideJsonSchemaForm()] };
```

```ts
import { Component, signal, viewChild } from '@angular/core';
import { JsonSchemaForm, type JsonSchema } from '@dashjoin/json-schema-form';

@Component({
  imports: [JsonSchemaForm],
  template: `
    <jsf-form [schema]="schema" [(value)]="value" (validChange)="valid.set($event)" />
    <button (click)="save()" [disabled]="!valid()">Save</button>`,
})
export class Example {
  schema: JsonSchema = {
    type: 'object',
    required: ['name'],
    properties: { name: { type: 'string' }, email: { type: 'string', format: 'email' } },
  };
  value = signal<unknown>({});
  valid = signal(false);
  form = viewChild.required(JsonSchemaForm);
  save() { if (this.form().submit()) console.log(this.value()); }
}
```

> **Bundler note.** `@hyperjump/browser` declares its browser entry point only in the legacy `browser` field, and the Angular esbuild builder does not read that field. Add this to your application's build options in `angular.json`:
>
> ```json
> "fileReplacements": [{ "replace": "node_modules/@hyperjump/browser/lib/index.js", "with": "node_modules/@hyperjump/browser/lib/index.browser.js" }],
> "allowedCommonJsDependencies": ["content-type", "idn-hostname"]
> ```
>
> The second entry only silences build warnings.

### `<jsf-form>`

| | |
| --- | --- |
| `schema` (required) | The JSON Schema (object or boolean). |
| `[(value)]` | The instance. Two-way bound. |
| `uiSchema` | UI hints keyed by instance location (see below). |
| `options` | `JsfFormOptions`: `baseUri`, `defaultDialect`, `schemas` (preloaded schemas by URI), `loadSchema` (fetches unknown `$ref`s, `fetch` by default), `optionsProviders`, `functions`, `messages`, `assertFormats` (default `true`). |
| `features` | Per-form features, e.g. `[withMaterial()]`; these override `provideJsonSchemaForm(...)`. |
| `validChange`, `errorsChange`, `ready` | Outputs. `ready` emits the `FormEngine`. |
| `submit()` | Shows all errors and returns `valid`. |
| `resetValidationDisplay()` | Hides errors again (for example after a reset). |

Errors show after a field loses focus, or for every field after `submit()`.

## How the schema maps to the form

* Each node in the instance is a field. Its **kind** comes from `type`, or else is inferred from `properties`, `items`, `enum` and similar keywords.
* `$ref`, `allOf`, `if`/`then`/`else`, `dependentSchemas` and draft-7 `dependencies` are evaluated **against the current value**, so conditional fields appear and disappear as the user types.
* `oneOf` / `anyOf` become a **variant picker**. The selected branch is the one the user picked; otherwise the best match by `const` discriminators; otherwise the first valid branch. Errors from branches that are not selected are suppressed. A `oneOf` of `{ const, title }` entries becomes a labelled select.
* Multi-type fields such as `["number", "string"]` get a **type picker**. A `null` in the list only marks the field as nullable.
* Objects: `properties`, `patternProperties`, `additionalProperties`, `propertyNames`, `required` and `dependentRequired`. Users can add, rename and remove additional properties.
* Arrays: `items`, `prefixItems` (tuples), `minItems`/`maxItems`, `contains` and `uniqueItems`. Arrays of an enum become a multi-select.
* `title` sets the label, `description` the help text, and `default` the initial value. `examples` become suggestions. `readOnly`, `writeOnly` and `deprecated` are honoured. `format` picks the input type: date, time, date-time, email, uri, color and others.
* Constructs that have no form representation, such as `not` or a `false` schema, still validate. They show up as errors and as a read-only "never" field.

## UI hints

UI hints never change what is valid. They come from an `x-ui` keyword inside the schema, which travels with reusable `$defs`, and from a separate **UI schema** keyed by instance-pointer patterns. `*` matches one segment. The more specific pattern wins, and the UI schema wins over `x-ui`.

```ts
uiSchema = {
  '':            { order: ['firstName', 'lastName', '*'] },
  '/bio':        { widget: 'textarea', placeholder: 'Tell us something' },
  '/contacts':   { layout: 'table' },
  '/tags/*':     { class: 'tag' },
};
```

| Key | Meaning |
| --- | --- |
| `widget` | Pick a renderer: `textarea`, `password`, `radio`, `select`, `checkboxes`, `autocomplete`, `chips`, `toggle`, `date`, `color`, `file`, `json`, or the name of your own renderer. |
| `label` | Label text, or `false` to hide the label. |
| `help`, `placeholder` | Help text and placeholder. |
| `hidden`, `readOnly` | Hide the field or make it read-only. |
| `order` | Property order; `*` stands for all others. |
| `groups` | `[{ label, fields: [...] }]` to group the properties of an object. |
| `layout` | Container layout: `grid` (12 columns, see below), `horizontal`, `tabs`, `table`. Exposed as `data-layout`. On objects, `tabs` makes one tab per `groups` entry, or per property when there are no groups; `table` shows one row per property with the key in the first column, which suits maps (`additionalProperties` / `patternProperties`). |
| `span`, `start` | Width (1–12 columns, optionally per breakpoint) and first column of a field in a `grid` container. |
| `collapsible`, `collapsed` | Collapsible objects (`<details>` / expansion panel). |
| `options` | Dynamic options (see below). |
| `compute` | Name of a registered function that computes the value (see below). |
| `errorMessage` | Replaces all validation messages of this field. |
| `class`, `attrs` | Extra CSS classes and attributes on the field host. |

## 12-column grid

```ts
uiSchema = {
  '/address':         { layout: 'grid' },
  '/address/street':  { span: { base: 9, md: 10 } },
  '/address/number':  { span: { base: 3, md: 2 } },
  '/address/city':    { span: { base: 12, md: 6 } },
  '/address/country': { span: { base: 12, md: 6 } },
  '/address/note':    { span: 8, start: 1 },          // start: 1 begins a new row
};
```

* `span` is 1–12, or an object with `base`, `sm`, `md`, `lg` and `xl`. Larger breakpoints fall back to smaller ones, and fields without a `span` are full width.
* **Breakpoints refer to the width of the grid container**, not the viewport: `sm` ≥ 400px, `md` ≥ 560px, `lg` ≥ 720px, `xl` ≥ 960px. A form in a narrow dialog stacks even on a wide screen.
* The HTML renderers only set CSS variables (`--jsf-span`, `--jsf-span-sm` … `--jsf-span-xl`, `--jsf-start`). The optional stylesheet turns them into a grid:

  ```css
  @import '@dashjoin/json-schema-form/grid.css';
  ```

  Or add `node_modules/@dashjoin/json-schema-form/grid.css` to `styles` in `angular.json`. It is about 30 lines; copy it if you want other breakpoints. Change the gap with `--jsf-grid-gap`.
* The Material renderers include the same grid; no import is needed.
* Tailwind or Bootstrap users can map the variables in their own CSS. Writing their class names into `ui.class` also works, but only if the classes are in your build: Tailwind only generates classes it finds in your source files, so classes in UI schemas loaded at runtime do nothing unless you safelist them.

## Options

Static options come straight from the schema: `enum`, `oneOf` of `{ const, title }`, and `examples` as non-binding suggestions. Dynamic options are loaded by named **options providers**:

```ts
uiSchema = {
  '/country': { options: { source: 'countries', strict: true } },
  '/city':    { options: { source: 'http', params: { url: '/api/cities?country={country}&q={query}' },
                           load: 'search', dependsOn: { country: '1/country' } } },
};

options: JsfFormOptions = {
  optionsProviders: {
    countries: staticOptions([{ value: 'de', label: 'Germany' }, { value: 'fr', label: 'France' }]),
    http: httpOptions({ headers: { Authorization: 'Bearer …' } }),
    custom: { load: async ({ params, deps, query }) => [{ value: 1, label: 'One' }],
              labels: async (values) => values.map((v) => ({ value: v, label: String(v) })) },
  },
};
```

* `load`: `eager`, `lazy` (the default; loads on first focus) or `search` (asks the provider on each query).
* `dependsOn`: maps names to JSON Pointers or relative JSON Pointers. The values reach the provider as `deps`, and when they change the cached options are invalidated.
* `strict`: when true, only option values are accepted. This is the default for selects.
* `httpOptions` fills `{query}` and `{dep}` placeholders into `url` and `body`. It reads the result through the `items`, `value` and `label` JSON Pointers in `params`.
* `labels` (optional) resolves the labels of values that are already stored, without loading all options.

## Computed fields

```ts
uiSchema = { '/total': { compute: 'total' } };
options = { functions: { total: ({ get }) => get('1/price') * get('1/quantity') } };
```

A compute function receives `{ pointer, value, data, get(pointer) }`. `get` also accepts relative pointers. Computed fields are read-only unless `readOnly: false` is set.

## Messages

`options.messages` overrides messages per keyword, with `*` as the fallback. Each entry is a string or a function of `{ keyword, params, value, schema }`. English is the default. Button and other UI texts come from `withTexts({...})`.

## Styling

The HTML renderers ship no CSS. Every field host is a `jsf-field` element with `data-kind`, `data-pointer`, `data-widget`, `data-invalid`, `data-required` and `data-readonly`. Inside it are elements with `jsf-label`, `jsf-input`, `jsf-help`, `jsf-errors`, `jsf-items`, `jsf-item` and similar classes. [projects/demo/src/styles.css](projects/demo/src/styles.css) is a complete example in about 40 lines.

## Angular Material

```bash
npm install @dashjoin/json-schema-form-material @angular/material
```

```ts
provideJsonSchemaForm(withMaterial())   // globally, or per form: [features]="[withMaterial()]"
```

The Material package adds form fields, selects, autocompletes, chips, slide toggles, datepickers, expansion panels, and tabs and table layouts for arrays and maps (objects with user-defined keys, which can be added, renamed and removed). Anything it does not cover falls back to the HTML renderers.

## Custom renderers

A renderer is a component that extends `JsfControl`. It has a `node` input (the `FormNode`) and the helpers `set(value)`, `touch()`, `id()`, `showErrors()` and `describedBy()`. A **tester** ranks it; the highest rank wins, and on a tie the later registration wins.

```ts
@Component({
  selector: 'my-stars',
  template: `@for (n of [1,2,3,4,5]; track n) { <button (click)="set(n)">{{ n <= +node().value! ? '★' : '☆' }}</button> }`,
})
class Stars extends JsfControl {}

provideJsonSchemaForm(withRenderers({ name: 'stars', tester: rankWith(RANK.widget, hasWidget('stars')), component: Stars }));
```

The HTML renderers are always registered underneath, so a custom renderer only has to cover what it changes. A renderer with the same `name` as a built-in one (for example `array`) replaces it everywhere. The demo's **Layouts** example shows a complete custom array renderer, [card-array.ts](projects/demo/src/app/card-array.ts).

Tester helpers: `rankWith`, `isKind`, `hasWidget`, `hasFormat`, `hasDynamicOptions`, `and`, `or`, `not`. Containers render children with `<jsf-field [node]="child" />`. `withVariantPicker(component)` replaces the oneOf/type picker.

## Using the core without Angular

```ts
import { FormEngine } from '@dashjoin/json-schema-form-core';

const engine = await FormEngine.create(schema, { value: {} });
engine.subscribe(() => render(engine.root));        // FormNode tree: kind, label, value, errors, children, ...
engine.setValue('/name', 'Ada');
engine.addItem('/tags'); engine.selectVariant('/payment', groupId, 1);
engine.valid; engine.errors;                        // [{ pointer, keyword, message, params, schemaLocation }]
```

## Development

```bash
npm install
npm test               # core unit tests (set JSON_SCHEMA_TEST_SUITE=<path to a JSON-Schema-Test-Suite checkout> to also run the official suite)
npm start              # builds the libraries and serves the demo at http://localhost:4200
npm run build          # builds all packages into dist/
```

## License

Apache 2.0

## Built by Dashjoin

Built by [Dashjoin](https://dashjoin.com), the team behind the [Dashjoin platform](https://github.com/dashjoin/platform): build the software you need with AI, on an open ontology of your data. Verifiable agentic engineering, open source.
