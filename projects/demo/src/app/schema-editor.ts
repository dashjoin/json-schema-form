import type { JsonSchema } from '@dashjoin/json-schema-form';
import type { Example } from './examples';

/** Keywords every kind of schema can have. */
const annotations: Record<string, JsonSchema> = {
  title: { type: 'string', title: 'Title', 'x-ui': { span: { base: 12, md: 6 } } },
  description: { type: 'string', title: 'Description', 'x-ui': { span: { base: 12, md: 6 } } },
};

const count = (title: string): JsonSchema => ({ type: 'integer', minimum: 0, title, 'x-ui': { span: { base: 6, md: 3 } } });
const bound = (title: string): JsonSchema => ({ type: 'number', title, 'x-ui': { span: { base: 6, md: 3 } } });

/** The `type` of a variant: fixed, and hidden because the variant picker already shows it. */
const typeConst = (type: string): JsonSchema => ({ const: type, default: type, 'x-ui': { hidden: true } });

/**
 * A form-friendly subset of JSON Schema (2020-12) for editing schemas. Unlike the official
 * meta-schema, every type is its own `oneOf` option listing only the keywords that apply to it,
 * and the keywords have titles and a layout. What it produces is plain JSON Schema; the preview
 * compiles it, which also checks it against the official meta-schema.
 */
export const editorSchema: JsonSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Schema',
  $ref: '#/$defs/schema',
  $defs: {
    schema: {
      oneOf: [
        { $ref: '#/$defs/string' },
        { $ref: '#/$defs/number' },
        { $ref: '#/$defs/integer' },
        { $ref: '#/$defs/boolean' },
        { $ref: '#/$defs/object' },
        { $ref: '#/$defs/array' },
      ],
    },
    string: {
      title: 'String',
      type: 'object',
      required: ['type'],
      properties: {
        type: typeConst('string'),
        ...annotations,
        format: {
          title: 'Format',
          enum: ['date', 'time', 'date-time', 'email', 'uri', 'uuid', 'hostname', 'ipv4', 'ipv6', 'regex'],
          'x-ui': { span: { base: 12, md: 6 } },
        },
        pattern: { type: 'string', format: 'regex', title: 'Pattern (regular expression)', 'x-ui': { span: { base: 12, md: 6 } } },
        minLength: count('Min. length'),
        maxLength: count('Max. length'),
        default: { type: 'string', title: 'Default', 'x-ui': { span: { base: 12, md: 6 } } },
        enum: { type: 'array', title: 'Allowed values', uniqueItems: true, items: { type: 'string' }, 'x-ui': { widget: 'chips' } },
      },
      'x-ui': { layout: 'grid' },
    },
    number: {
      title: 'Number',
      type: 'object',
      required: ['type'],
      properties: {
        type: typeConst('number'),
        ...annotations,
        minimum: bound('Minimum'),
        maximum: bound('Maximum'),
        exclusiveMinimum: bound('Exclusive minimum'),
        exclusiveMaximum: bound('Exclusive maximum'),
        multipleOf: { type: 'number', exclusiveMinimum: 0, title: 'Multiple of', 'x-ui': { span: { base: 6, md: 3 } } },
        default: { type: 'number', title: 'Default', 'x-ui': { span: { base: 6, md: 3 } } },
      },
      'x-ui': { layout: 'grid' },
    },
    integer: {
      title: 'Integer',
      type: 'object',
      required: ['type'],
      properties: {
        type: typeConst('integer'),
        ...annotations,
        minimum: { type: 'integer', title: 'Minimum', 'x-ui': { span: { base: 6, md: 3 } } },
        maximum: { type: 'integer', title: 'Maximum', 'x-ui': { span: { base: 6, md: 3 } } },
        multipleOf: { type: 'integer', minimum: 1, title: 'Multiple of', 'x-ui': { span: { base: 6, md: 3 } } },
        default: { type: 'integer', title: 'Default', 'x-ui': { span: { base: 6, md: 3 } } },
      },
      'x-ui': { layout: 'grid' },
    },
    boolean: {
      title: 'Boolean',
      type: 'object',
      required: ['type'],
      properties: {
        type: typeConst('boolean'),
        ...annotations,
        default: { type: 'boolean', title: 'Checked by default' },
      },
      'x-ui': { layout: 'grid' },
    },
    object: {
      title: 'Object',
      type: 'object',
      required: ['type'],
      properties: {
        type: typeConst('object'),
        ...annotations,
        properties: {
          type: 'object',
          title: 'Properties',
          description: 'Add a property by name, then pick its type.',
          additionalProperties: { $ref: '#/$defs/schema' },
          'x-ui': { layout: 'tabs' },
        },
        required: {
          type: 'array',
          title: 'Required properties',
          uniqueItems: true,
          items: { type: 'string' },
          'x-ui': { widget: 'checkboxes', options: { source: 'propertyNames', load: 'eager', dependsOn: { properties: '1/properties' } } },
        },
        additionalProperties: {
          title: 'Other properties',
          description: 'Properties not listed above. Allowed unless set otherwise.',
          oneOf: [
            { const: true, title: 'Allowed' },
            { const: false, title: 'Not allowed' },
          ],
          'x-ui': { span: { base: 12, md: 6 } },
        },
      },
      'x-ui': { layout: 'grid' },
    },
    array: {
      title: 'Array',
      type: 'object',
      required: ['type', 'items'],
      properties: {
        type: typeConst('array'),
        ...annotations,
        minItems: count('Min. items'),
        maxItems: count('Max. items'),
        uniqueItems: { type: 'boolean', title: 'Items must be unique', 'x-ui': { span: { base: 12, md: 6 } } },
        items: { $ref: '#/$defs/schema', title: 'Items' },
      },
      'x-ui': { layout: 'grid' },
    },
  },
};

export const schemaEditor: Example = {
  name: 'Schema editor',
  route: 'schema',
  description:
    'Build a JSON Schema with a form that is itself generated from JSON Schema. The editor schema is a form-friendly subset of JSON Schema: ' +
    'each type is a oneOf option that lists only its own keywords, properties are a map shown as tabs, and the required list offers the ' +
    'property names from an options provider. The Preview tab renders the schema you build.',
  schema: editorSchema,
  preview: true,
  value: {
    type: 'object',
    title: 'Person',
    properties: {
      name: { type: 'string', title: 'Name', minLength: 1 },
      email: { type: 'string', title: 'Email', format: 'email' },
      age: { type: 'integer', title: 'Age', minimum: 0 },
      tags: { type: 'array', title: 'Tags', uniqueItems: true, items: { type: 'string' } },
    },
    required: ['name'],
  },
  code: `// The "required" list in the editor schema asks for options:
//   'x-ui': { widget: 'checkboxes',
//             options: { source: 'propertyNames', load: 'eager',
//                        dependsOn: { properties: '1/properties' } } }
// The app registers that provider; deps.properties is the sibling "properties" map:
const options: JsfFormOptions = {
  optionsProviders: {
    propertyNames: {
      load: ({ deps }) =>
        Object.keys((deps['properties'] as object | undefined) ?? {}).map((name) => ({ value: name, label: name })),
    },
  },
};

// The preview is a second form whose schema is the first form's value:
// <jsf-form [schema]="editorSchema" [options]="options" [(value)]="schema" />
// <jsf-form [schema]="schema()" />`,
};
