import type { JsonSchema, UiSchema } from '@dashjoin/json-schema-form';

export interface Example {
  name: string;
  description: string;
  schema: JsonSchema;
  uiSchema?: UiSchema;
  value?: unknown;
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
  },
];
