import { normalizeLocation, type OutputUnit, type SchemaRegistry } from './registry.js';
import { appendPointer, getIn, hasOwn, isObject } from './pointer.js';
import type { FieldError } from './types.js';

export interface MessageContext {
  keyword: string;
  /** Value of the keyword in the schema. */
  params: unknown;
  /** Value at the failing location. */
  value: unknown;
}

export type Messages = Record<string, (context: MessageContext) => string>;

const list = (v: unknown) => (Array.isArray(v) ? v.join(' or ') : String(v));

/** Default (English) messages per keyword. Override any of them via `FormOptions.messages`. */
export const defaultMessages: Messages = {
  type: ({ params }) => `Must be of type ${list(params)}`,
  required: () => 'Required',
  dependentRequired: () => 'Required',
  minLength: ({ params }) => `Must be at least ${params} characters`,
  maxLength: ({ params }) => `Must be at most ${params} characters`,
  pattern: () => 'Invalid format',
  format: ({ params }) => `Must be a valid ${params}`,
  minimum: ({ params }) => `Must be ≥ ${params}`,
  maximum: ({ params }) => `Must be ≤ ${params}`,
  exclusiveMinimum: ({ params }) => `Must be > ${params}`,
  exclusiveMaximum: ({ params }) => `Must be < ${params}`,
  multipleOf: ({ params }) => `Must be a multiple of ${params}`,
  enum: () => 'Must be one of the allowed values',
  const: ({ params }) => `Must be ${JSON.stringify(params)}`,
  minItems: ({ params }) => `Must have at least ${params} items`,
  maxItems: ({ params }) => `Must have at most ${params} items`,
  uniqueItems: () => 'Items must be unique',
  contains: () => 'Does not contain a required item',
  minContains: ({ params }) => `Must contain at least ${params} matching items`,
  maxContains: ({ params }) => `Must contain at most ${params} matching items`,
  minProperties: ({ params }) => `Must have at least ${params} properties`,
  maxProperties: ({ params }) => `Must have at most ${params} properties`,
  additionalProperties: () => 'Property is not allowed',
  unevaluatedProperties: () => 'Property is not allowed',
  unevaluatedItems: () => 'Item is not allowed',
  propertyNames: () => 'Invalid property name',
  oneOf: () => 'Must match exactly one option',
  anyOf: () => 'Must match at least one option',
  not: () => 'Value is not allowed',
  false: () => 'No value is allowed here',
  '*': () => 'Invalid value',
};

/** Keywords whose nested errors do not help the user (they describe why items / branches did not match). */
const LEAF_KEYWORDS = new Set(['oneOf', 'anyOf', 'not', 'contains', 'propertyNames', 'minContains', 'maxContains']);

/** `https://json-schema.org/keyword/draft-04/maximum` → `maximum` */
export function keywordName(keywordUri: string): string {
  const name = keywordUri.slice(keywordUri.lastIndexOf('/') + 1);
  if (name === 'ref') return '$ref';
  if (name === 'validate') return 'false';
  return name;
}

function instancePointer(instanceLocation: string): string {
  if (instanceLocation === '#' || instanceLocation === '') return '';
  return instanceLocation.startsWith('#') ? decodeURIComponent(instanceLocation.slice(1)) : instanceLocation;
}

/**
 * Turns the validator's detailed output into errors per instance location.
 * Errors from `oneOf` / `anyOf` branches other than the selected one are dropped, so users only
 * see what is wrong with the option they picked.
 *
 * @param selected maps `pointer|groupId` to the selected branch index
 */
export function mapErrors(units: OutputUnit[], registry: SchemaRegistry, data: unknown, selected: Map<string, number>, messages: Messages): Map<string, FieldError[]> {
  const result = new Map<string, FieldError[]>();
  const add = (pointer: string, error: FieldError) => {
    const errors = result.get(pointer) ?? [];
    if (!errors.some((e) => e.keyword === error.keyword && e.message === error.message)) errors.push(error);
    result.set(pointer, errors);
  };
  const make = (keyword: string, params: unknown, value: unknown, schemaLocation?: string): FieldError => {
    const message = (messages[keyword] ?? messages['*'] ?? defaultMessages['*'])({ keyword, params, value });
    return { keyword, message, params, schemaLocation };
  };

  const walk = (unitList: OutputUnit[]) => {
    for (const unit of unitList) {
      const keyword = keywordName(unit.keyword);
      const pointer = instancePointer(unit.instanceLocation);
      const location = unit.absoluteKeywordLocation;
      if ((keyword === 'oneOf' || keyword === 'anyOf') && unit.errors?.length) {
        const index = selected.get(`${pointer}|${normalizeLocation(location)}`);
        if (index !== undefined) {
          const prefix = normalizeLocation(location) + '/' + index + '/';
          const mine = unit.errors.filter((e: OutputUnit) => normalizeLocation(e.absoluteKeywordLocation).startsWith(prefix));
          if (mine.length) {
            walk(mine);
            continue;
          }
        }
      }
      if (unit.errors?.length && !LEAF_KEYWORDS.has(keyword)) {
        walk(unit.errors);
        continue;
      }
      const params = registry.get(location)?.schema;
      const value = getIn(data, pointer);
      if (keyword === 'required' && Array.isArray(params) && isObject(value)) {
        for (const name of params) if (!hasOwn(value, name)) add(appendPointer(pointer, name), make('required', name, undefined, location));
      } else if ((keyword === 'dependentRequired' || keyword === 'dependencies') && isObject(params) && isObject(value)) {
        for (const [key, deps] of Object.entries(params)) {
          if (hasOwn(value, key) && Array.isArray(deps)) for (const dep of deps) if (!hasOwn(value, dep)) add(appendPointer(pointer, dep), make('required', dep, undefined, location));
        }
      } else {
        add(pointer, make(keyword, params, value, location));
      }
    }
  };
  walk(units);
  return result;
}
