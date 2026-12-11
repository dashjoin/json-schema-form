import type { JsonSchema, UiSchema } from '@dashjoin/json-schema-form';
import { schemaEditor } from './schema-editor';

export interface Example {
  name: string;
  description: string;
  schema: JsonSchema;
  uiSchema?: UiSchema;
  value?: unknown;
  /**
   * The JavaScript the app registers for this example (shown in the "Code" tab).
   * Keep in sync with `options` in app.ts.
   */
  code?: string;
  /** Shows a slider that sets the form's width, to demonstrate width-based breakpoints. */
  widthSlider?: boolean;
  /** The value is a JSON Schema: a "Preview" tab renders it as a form. */
  preview?: boolean;
  /** Opens this example at `#/<route>`. */
  route?: string;
}

export const examples: Example[] = [
  {
    name: 'Basics',
    description: 'Types, formats, required fields, defaults and constraints. Every label, input type and validation message comes from the plain JSON Schema.',
    schema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'Person',
      type: 'object',
      required: ['firstName', 'email'],
      properties: {
        firstName: { type: 'string', minLength: 2 },
        lastName: { type: 'string' },
        email: { type: 'string', format: 'email' },
        birthday: { type: 'string', format: 'date' },
        age: { type: 'integer', minimum: 0, maximum: 150 },
        role: { enum: ['user', 'admin', 'guest'], default: 'user' },
        country: {
          title: 'Country',
          oneOf: [
            { const: 'de', title: 'Germany' },
            { const: 'fr', title: 'France' },
            { const: 'us', title: 'United States' },
          ],
        },
        bio: { type: 'string', maxLength: 500, description: 'A few words about yourself' },
        newsletter: { type: 'boolean', title: 'Subscribe to the newsletter' },
        website: { type: ['string', 'null'], format: 'uri' },
      },
    },
    uiSchema: {
      '': { order: ['firstName', 'lastName', '*'] },
      '/bio': { widget: 'textarea', placeholder: 'Tell us something' },
      '/role': { widget: 'radio' },
    },
  },
  {
    name: 'Conditionals',
    description: 'if / then / else and dependentSchemas: fields appear and become required depending on other values.',
    schema: {
      type: 'object',
      properties: {
        country: { enum: ['US', 'DE', 'Other'], default: 'US' },
        creditCard: { type: 'string', title: 'Credit card number' },
      },
      if: { properties: { country: { const: 'US' } } },
      then: { properties: { zip: { type: 'string', pattern: '^\\d{5}$', title: 'ZIP code' } }, required: ['zip'] },
      else: { properties: { postalCode: { type: 'string', title: 'Postal code' } } },
      dependentSchemas: {
        creditCard: { properties: { billingAddress: { type: 'string' } }, required: ['billingAddress'] },
      },
    },
  },
  {
    name: 'Variants (oneOf)',
    description: 'oneOf / anyOf become a picker. Errors are only reported for the option the user picked.',
    schema: {
      type: 'object',
      properties: {
        payment: {
          title: 'Payment',
          oneOf: [
            {
              title: 'Credit card',
              type: 'object',
              properties: { method: { const: 'card' }, number: { type: 'string', minLength: 12 }, expires: { type: 'string', pattern: '^\\d{2}/\\d{2}$', examples: ['12/30'] } },
              required: ['method', 'number', 'expires'],
            },
            {
              title: 'Invoice',
              type: 'object',
              properties: { method: { const: 'invoice' }, email: { type: 'string', format: 'email' } },
              required: ['method', 'email'],
            },
          ],
        },
        amount: { title: 'Amount', type: ['number', 'string'], description: 'A number, or a formula as text' },
      },
    },
    uiSchema: { '/payment/method': { hidden: true } },
  },
  {
    name: 'Arrays',
    description: 'Lists, tuples (prefixItems), multi-selects for enum items, and table / tabs layouts.',
    schema: {
      type: 'object',
      properties: {
        tags: { type: 'array', uniqueItems: true, items: { enum: ['red', 'green', 'blue', 'yellow'] } },
        contacts: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            required: ['name'],
            properties: { name: { type: 'string' }, phone: { type: 'string' }, primary: { type: 'boolean' } },
          },
        },
        point: { type: 'array', title: 'Point (x, y)', prefixItems: [{ type: 'number', title: 'x' }, { type: 'number', title: 'y' }], items: false, minItems: 2 },
        notes: { type: 'array', items: { type: 'string' }, maxItems: 3 },
      },
    },
    uiSchema: { '/contacts': { layout: 'table' } },
    value: { contacts: [{ name: 'Ada', phone: '555-0100', primary: true }], notes: ['first'] },
  },
  {
    name: 'Recursion & $ref',
    description: '$defs, $ref and recursive schemas.',
    schema: {
      $defs: {
        node: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string' },
            children: { type: 'array', items: { $ref: '#/$defs/node' } },
          },
        },
      },
      $ref: '#/$defs/node',
    },
    uiSchema: { '/children/*': { collapsible: true } },
    value: { name: 'root', children: [{ name: 'child', children: [] }] },
  },
  {
    name: 'Dynamic options',
    description: 'Options from registered providers: cities depend on the selected country; search queries go to the provider.',
    schema: {
      type: 'object',
      properties: {
        country: { type: 'string' },
        city: { type: 'string' },
        languages: { type: 'array', items: { type: 'string' }, uniqueItems: true },
      },
    },
    uiSchema: {
      '/country': { options: { source: 'countries', strict: true } },
      '/city': { options: { source: 'cities', dependsOn: { country: '1/country' } }, placeholder: 'Type to search' },
      '/languages': { options: { source: 'languages', load: 'search' } },
    },
    value: { country: 'de' },
    code: `// The UI schema only names a source ("countries", "cities", "languages").
// The app registers a provider under each name:
const options: JsfFormOptions = {
  optionsProviders: {
    // a fixed list
    countries: staticOptions([
      { value: 'de', label: 'Germany' },
      { value: 'fr', label: 'France' },
      { value: 'us', label: 'United States' },
    ]),

    // depends on another field: dependsOn { country: '1/country' }
    // puts the sibling's value into request.deps
    cities: {
      load: ({ deps }) => delay(
        (CITIES[String(deps['country'])] ?? []).map((c) => ({ value: c, label: c }))),
    },

    // load: 'search' passes what the user typed as request.query
    languages: {
      load: ({ query }) => delay(
        LANGUAGES.filter((l) => l.toLowerCase().includes((query ?? '').toLowerCase()))
                 .map((l) => ({ value: l, label: l }))),
    },

    // a real API needs no code per field, e.g.
    //   http: httpOptions()
    // with { source: 'http', params: { url: '/api/cities?country={country}&q={query}' } }
  },
};

// <jsf-form [schema]="schema" [uiSchema]="uiSchema" [options]="options" />`,
  },
  {
    name: 'Computed & maps',
    description: 'A computed field (ui.compute) and an object with additionalProperties, which users can add to.',
    schema: {
      type: 'object',
      properties: {
        price: { type: 'number', minimum: 0, default: 10 },
        quantity: { type: 'integer', minimum: 1, default: 1 },
        total: { type: 'number' },
        labels: { type: 'object', title: 'Labels', additionalProperties: { type: 'string' }, propertyNames: { pattern: '^[a-z]+$' } },
      },
    },
    uiSchema: { '/total': { compute: 'total' } },
    value: { price: 10, quantity: 2, labels: { env: 'prod' } },
    code: `// The UI schema only names a function: '/total': { compute: 'total' }.
// The app registers it:
const options: JsfFormOptions = {
  functions: {
    // ctx = { pointer, value, data, get }
    // get() accepts absolute or relative JSON Pointers:
    // '1/price' = go up one level from /total, then read price
    total: ({ get }) =>
      Math.round(Number(get('1/price') ?? 0) * Number(get('1/quantity') ?? 0) * 100) / 100,
  },
};

// The engine re-runs it on every change and writes the result to /total.
// Computed fields are read-only unless the UI schema sets readOnly: false.

// <jsf-form [schema]="schema" [uiSchema]="uiSchema" [options]="options" />`,
  },
  {
    name: 'Maps',
    description: 'Objects whose keys the user chooses (additionalProperties / patternProperties). layout "table" shows one row per entry with the key in the first column; layout "tabs" shows one tab per entry. Keys can be added, renamed and removed. Tabs and tables come with the Material renderers; the HTML renderers list the entries and expose data-layout for your CSS.',
    schema: {
      title: 'Deployment',
      type: 'object',
      properties: {
        translations: {
          type: 'object',
          title: 'Translations',
          description: 'Keys are two-letter language codes.',
          patternProperties: { '^[a-z]{2}$': { type: 'string' } },
          additionalProperties: false,
        },
        environments: {
          type: 'object',
          title: 'Environments',
          additionalProperties: {
            type: 'object',
            required: ['url'],
            properties: { url: { type: 'string', format: 'uri', title: 'URL' }, replicas: { type: 'integer', minimum: 1, default: 1 } },
          },
        },
        services: {
          type: 'object',
          title: 'Services',
          additionalProperties: {
            type: 'object',
            properties: {
              image: { type: 'string' },
              port: { type: 'integer', minimum: 1, maximum: 65535 },
              env: { type: 'object', title: 'Environment variables', additionalProperties: { type: 'string' } },
            },
          },
        },
      },
    },
    uiSchema: {
      '/translations': { layout: 'table' },
      '/environments': { layout: 'table' },
      '/services': { layout: 'tabs' },
      '/services/*/env': { layout: 'table' },
    },
    value: {
      translations: { en: 'Hello', de: 'Hallo', fr: 'Bonjour' },
      environments: { staging: { url: 'https://staging.example.com', replicas: 1 }, production: { url: 'https://example.com', replicas: 3 } },
      services: { web: { image: 'nginx:1.27', port: 80, env: { TZ: 'UTC' } }, api: { image: 'example/api:2.0', port: 8080 } },
    },
  },
  {
    name: 'Grid',
    description: 'A 12-column grid from the UI schema alone: layout "grid" on a container, span (1-12, or per breakpoint) and start on its fields. Breakpoints follow the width of the form, not the window: drag the slider to watch the fields reflow.',
    widthSlider: true,
    schema: {
      title: 'Employee',
      type: 'object',
      required: ['firstName', 'lastName'],
      properties: {
        salutation: { enum: ['Ms', 'Mr', 'Mx', 'Dr'] },
        firstName: { type: 'string' },
        lastName: { type: 'string' },
        birthday: { type: 'string', format: 'date' },
        contact: {
          type: 'object',
          required: ['email'],
          properties: { email: { type: 'string', format: 'email' }, phone: { type: 'string' } },
        },
        job: {
          type: 'object',
          properties: {
            department: { enum: ['Engineering', 'Sales', 'Support', 'Finance'] },
            startDate: { type: 'string', format: 'date' },
          },
        },
        address: {
          type: 'object',
          properties: {
            street: { type: 'string' },
            number: { type: 'string', title: 'No.' },
            zip: { type: 'string' },
            city: { type: 'string' },
          },
        },
        remote: { type: 'boolean', title: 'Works remotely' },
        manager: { type: 'boolean', title: 'Is a manager' },
        notes: { type: 'string' },
      },
    },
    uiSchema: {
      '': { layout: 'grid' },
      '/salutation': { span: { base: 4, md: 2 } },
      '/firstName': { span: { base: 8, md: 5 } },
      '/lastName': { span: { base: 12, md: 5 } },
      '/birthday': { span: { base: 12, sm: 6, md: 4 } },
      // nested objects are grid cells and grids themselves
      '/contact': { layout: 'grid', span: { base: 12, lg: 6 }, start: 1 },
      '/contact/email': { span: { base: 12, sm: 7 } },
      '/contact/phone': { span: { base: 12, sm: 5 } },
      '/job': { layout: 'grid', span: { base: 12, lg: 6 } },
      '/job/department': { span: { base: 12, sm: 6 } },
      '/job/startDate': { span: { base: 12, sm: 6 } },
      '/address': { layout: 'grid' },
      '/address/street': { span: { base: 9, md: 5 } },
      '/address/number': { span: { base: 3, md: 2 } },
      '/address/zip': { span: { base: 4, md: 2 } },
      '/address/city': { span: { base: 8, md: 3 } },
      '/remote': { span: { base: 12, sm: 6 } },
      '/manager': { span: { base: 12, sm: 6 } },
      '/notes': { widget: 'textarea' },
    },
    value: { salutation: 'Dr', firstName: 'Grace', lastName: 'Hopper', contact: { email: 'grace@example.com' }, job: { department: 'Engineering' } },
  },
  {
    name: 'Layouts',
    description: 'Layout options from the UI schema: groups, a responsive 12-column grid (ui.span, resize the window to see it reflow), a horizontal row, a collapsible section and a table, plus a custom card renderer for the contacts. Material shows the groups as tabs; the HTML renderers expose every layout as data-layout for your CSS.',
    schema: {
      title: 'Order',
      type: 'object',
      required: ['customer'],
      properties: {
        customer: {
          type: 'object',
          required: ['firstName', 'lastName'],
          properties: { firstName: { type: 'string' }, lastName: { type: 'string' }, email: { type: 'string', format: 'email' } },
        },
        address: {
          type: 'object',
          properties: {
            street: { type: 'string' },
            number: { type: 'string', title: 'No.' },
            zip: { type: 'string' },
            city: { type: 'string' },
            country: { enum: ['DE', 'FR', 'US'] },
            note: { type: 'string', title: 'Address note' },
          },
        },
        lines: {
          type: 'array',
          title: 'Order lines',
          minItems: 1,
          items: {
            type: 'object',
            required: ['product'],
            properties: { product: { type: 'string' }, quantity: { type: 'integer', minimum: 1, default: 1 }, price: { type: 'number', minimum: 0 } },
          },
        },
        contacts: {
          type: 'array',
          maxItems: 4,
          items: {
            type: 'object',
            required: ['name'],
            properties: { name: { type: 'string' }, role: { enum: ['Buyer', 'Billing', 'Delivery'] } },
          },
        },
        delivery: {
          type: 'object',
          properties: { date: { type: 'string', format: 'date' }, express: { type: 'boolean' }, instructions: { type: 'string' } },
        },
      },
    },
    uiSchema: {
      '': {
        layout: 'tabs',
        groups: [
          { label: 'Customer', fields: ['customer', 'address'] },
          { label: 'Items', fields: ['lines', 'contacts'] },
          { label: 'Delivery', fields: ['delivery'] },
        ],
      },
      '/customer': { layout: 'grid' },
      '/customer/firstName': { span: { base: 12, sm: 6, lg: 4 } },
      '/customer/lastName': { span: { base: 12, sm: 6, lg: 4 } },
      '/customer/email': { span: { base: 12, lg: 4 } },
      '/address': { layout: 'grid' },
      '/address/street': { span: { base: 9, md: 10 } },
      '/address/number': { span: { base: 3, md: 2 } },
      '/address/zip': { span: { base: 4, md: 3 } },
      '/address/city': { span: { base: 8, md: 5 } },
      '/address/country': { span: { base: 12, md: 4 } },
      '/address/note': { span: { base: 12, md: 8 }, start: 1 },
      '/delivery': { collapsible: true, collapsed: true, label: 'Delivery options (click to open)', layout: 'horizontal' },
      '/lines': { layout: 'table' },
      '/contacts': { widget: 'cards' },
      '/delivery/instructions': { widget: 'textarea' },
    },
    value: {
      customer: { firstName: 'Ada', lastName: 'Lovelace' },
      lines: [{ product: 'Analytical engine', quantity: 1, price: 1843 }],
      contacts: [{ name: 'Charles', role: 'Buyer' }, { name: 'Mary', role: 'Billing' }],
    },
    code: `// Built-in layouts need no code: they are all in the UI schema.
// The contacts use a custom renderer, selected by { widget: 'cards' }:

@Component({
  selector: 'app-card-array',
  imports: [JsfField, JsfMessages],
  template: \`
    <span class="title">{{ node().label }}</span>
    <jsf-messages [node]="node()" />
    <div class="cards">
      @for (item of node().children; track item.pointer) {
        <article class="card">
          @if (item.removable) {
            <button (click)="remove(item.pointer)">✕</button>
          }
          <jsf-field [node]="item" />   <!-- item rendered by HTML or Material -->
        </article>
      }
      @if (node().canAdd) {            <!-- respects maxItems: 4 -->
        <button class="card add" (click)="add()">+ Add</button>
      }
    </div>\`,
  styles: \`.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); }\`,
})
export class CardArray extends JsfControl {
  add() { this.context.addItem(this.node().pointer); }
  remove(pointer: string) { this.context.remove(pointer); }
}

export const cardArrayRenderer: JsfRenderer = {
  name: 'cards',
  tester: rankWith(RANK.widget, and(hasWidget('cards'), isKind('array'))),
  component: CardArray,
};

// Register it for all forms ...
provideJsonSchemaForm(withRenderers(cardArrayRenderer));
// ... or for one form:
// <jsf-form [features]="[withRenderers(cardArrayRenderer)]" ... />

// Full source: projects/demo/src/app/card-array.ts`,
  },
  schemaEditor,
];
