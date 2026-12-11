import { isLegacy, normalizeLocation, type Located, type SchemaRegistry } from './registry.js';
import { deepEqual, hasOwn, isObject, jsonTypeOf } from './pointer.js';
import type { Constraints, Json, JsonType, Option, SchemaObject, UiOptions } from './types.js';

/** A `oneOf` / `anyOf` at an instance location, with the branch chosen for the current value. */
export interface AppliedVariant {
  id: string;
  keyword: 'oneOf' | 'anyOf';
  branches: Located[];
  selected: number;
}

/** Everything that applies at one instance location, given the current value. */
export interface Applicable {
  /** Schema objects that apply (applicators such as `allOf`, `$ref`, `if` are already expanded). */
  parts: Located[];
  /** The `false` schema applies. */
  never: boolean;
  variants: AppliedVariant[];
}

/**
 * Remembers which `oneOf` / `anyOf` branch the user picked, per instance location and group.
 * Keys are `pointer|groupId`.
 */
export type VariantSelections = Map<string, number>;

export interface ApplyContext {
  registry: SchemaRegistry;
  selections: VariantSelections;
}

const CONST_BRANCH_KEYWORDS = new Set(['const', 'enum', 'title', 'description', '$comment', 'type', 'deprecated', 'examples', 'x-ui']);

/** Expands applicators for `locations` at an instance location holding `value`. */
export function applicable(context: ApplyContext, locations: Located[], value: unknown, pointer: string): Applicable {
  const result: Applicable = { parts: [], never: false, variants: [] };
  const seen = new Set<string>();
  const { registry } = context;

  const visit = (location: Located | undefined): void => {
    if (!location || location.schema === undefined || location.schema === true) return;
    if (location.schema === false) {
      result.never = true;
      return;
    }
    if (!isObject(location.schema) || seen.has(location.uri)) return;
    seen.add(location.uri);
    const schema = location.schema;

    if (typeof schema['$ref'] === 'string' && isLegacy(location.dialect)) {
      // draft 4-7: siblings of $ref are ignored
      visit(registry.resolveRef(schema['$ref'], location));
      return;
    }
    result.parts.push(location);
    if (typeof schema['$ref'] === 'string') visit(registry.resolveRef(schema['$ref'], location));
    // statically, a $dynamicRef resolves like a $ref (the validator evaluates it exactly)
    if (typeof schema['$dynamicRef'] === 'string') visit(registry.resolveRef(schema['$dynamicRef'], location));
    if (schema['$recursiveRef'] === '#') visit(registry.get(location.base));

    if (Array.isArray(schema['allOf'])) schema['allOf'].forEach((_: unknown, i: number) => visit(registry.step(location, 'allOf', i)));

    if (value !== undefined) {
      if ('if' in schema && ('then' in schema || 'else' in schema)) {
        const branch = registry.test(registry.step(location, 'if'), value) ? 'then' : 'else';
        if (branch in schema) visit(registry.step(location, branch));
      }
      if (isObject(value)) {
        for (const keyword of ['dependentSchemas', 'dependencies']) {
          if (!isObject(schema[keyword])) continue;
          for (const key of Object.keys(schema[keyword])) {
            if (hasOwn(value, key) && !Array.isArray(schema[keyword][key])) visit(registry.step(location, keyword, key));
          }
        }
      }
    }

    for (const keyword of ['oneOf', 'anyOf'] as const) {
      if (!Array.isArray(schema[keyword]) || !schema[keyword].length) continue;
      const branches = schema[keyword].map((_: unknown, i: number) => registry.step(location, keyword, i));
      if (constOptions(context, branches)) continue; // rendered as an enum, see effective()
      const id = normalizeLocation(location.uri) + '/' + keyword;
      const selected = selectBranch(context, branches, value, `${pointer}|${id}`);
      result.variants.push({ id, keyword, branches, selected });
      visit(branches[selected]);
    }
  };

  locations.forEach(visit);
  return result;
}

function resolveDirect(context: ApplyContext, location: Located): Located {
  let current = location;
  for (let i = 0; i < 20 && isObject(current.schema) && typeof current.schema['$ref'] === 'string'; i++) {
    const next = context.registry.resolveRef(current.schema['$ref'], current);
    if (!next) break;
    current = next;
  }
  return current;
}

/** Labels for `oneOf: [{const, title}]` style enums, or undefined if the branches are not all consts. */
export function constOptions(context: ApplyContext, branches: Located[]): Option[] | undefined {
  const options: Option[] = [];
  for (const branch of branches) {
    const schema = resolveDirect(context, branch).schema;
    if (!isObject(schema)) return undefined;
    if (Object.keys(schema).some((k) => !CONST_BRANCH_KEYWORDS.has(k))) return undefined;
    let value: Json;
    if ('const' in schema) value = schema['const'];
    else if (Array.isArray(schema['enum']) && schema['enum'].length === 1) value = schema['enum'][0];
    else return undefined;
    options.push({ value, label: schema['title'] ?? String(value), description: schema['description'], disabled: false });
  }
  return options;
}

function selectBranch(context: ApplyContext, branches: Located[], value: unknown, key: string): number {
  const explicit = context.selections.get(key);
  if (explicit !== undefined && explicit < branches.length) {
    if (value === undefined || typeMatches(context, branches[explicit], value)) return explicit;
    context.selections.delete(key);
  }
  if (value === undefined) return 0;
  const valid = branches.findIndex((b) => context.registry.test(b, value));
  if (valid >= 0) return valid;
  // best effort: most matching `const` discriminators, then matching type
  let best = -1;
  let bestScore = -1;
  branches.forEach((branch, i) => {
    let score = typeMatches(context, branch, value) ? 1 : 0;
    const schema = resolveDirect(context, branch).schema;
    if (isObject(schema) && isObject(schema['properties']) && isObject(value)) {
      for (const [k, s] of Object.entries(schema['properties'])) {
        if (isObject(s) && 'const' in s && k in value) score += deepEqual(s['const'], value[k]) ? 10 : -10;
      }
    }
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return Math.max(best, 0);
}

function typeMatches(context: ApplyContext, branch: Located, value: unknown): boolean {
  const types = declaredTypes(applicable(context, [branch], undefined, '').parts);
  if (!types) return true;
  const actual = jsonTypeOf(value);
  return !!actual && (types.includes(actual) || (actual === 'integer' && types.includes('number')));
}

function declaredTypes(parts: Located[]): JsonType[] | undefined {
  let types: JsonType[] | undefined;
  for (const part of parts) {
    const t = (part.schema as SchemaObject)['type'];
    if (t === undefined) continue;
    const list: JsonType[] = Array.isArray(t) ? t : [t];
    if (!types) {
      types = list;
      continue;
    }
    const next: JsonType[] = [];
    for (const x of types) {
      if (list.includes(x)) next.push(x);
      else if ((x === 'number' && list.includes('integer')) || (x === 'integer' && list.includes('number'))) next.push('integer');
    }
    types = next;
  }
  return types ? [...new Set(types)] : undefined;
}

/** The merged view of all applicable parts: annotations (first wins) and constraints (strictest wins). */
export interface Effective {
  types?: JsonType[];
  enum?: Json[];
  enumLabels?: Option[];
  title?: string;
  description?: string;
  default?: Json;
  examples?: Json[];
  readOnly: boolean;
  writeOnly: boolean;
  deprecated: boolean;
  required: Set<string>;
  constraints: Constraints;
  ui: UiOptions;
  /** Hints for type inference when `type` is absent. */
  looksLike?: JsonType;
}

const OBJECT_HINTS = ['properties', 'additionalProperties', 'patternProperties', 'required', 'minProperties', 'maxProperties', 'propertyNames', 'unevaluatedProperties', 'dependentRequired'];
const ARRAY_HINTS = ['items', 'prefixItems', 'additionalItems', 'minItems', 'maxItems', 'uniqueItems', 'contains', 'unevaluatedItems'];
const STRING_HINTS = ['minLength', 'maxLength', 'pattern', 'format', 'contentMediaType', 'contentEncoding'];
const NUMBER_HINTS = ['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf'];

export function effective(context: ApplyContext, applied: Applicable, value: unknown): Effective {
  const result: Effective = { readOnly: false, writeOnly: false, deprecated: false, required: new Set(), constraints: {}, ui: {} };
  const c = result.constraints;
  const uiParts: UiOptions[] = [];
  const max = (a: number | undefined, b: unknown) => (typeof b === 'number' ? (a === undefined ? b : Math.max(a, b)) : a);
  const min = (a: number | undefined, b: unknown) => (typeof b === 'number' ? (a === undefined ? b : Math.min(a, b)) : a);

  result.types = declaredTypes(applied.parts);
  for (const part of applied.parts) {
    const s = part.schema as SchemaObject;
    result.title ??= typeof s['title'] === 'string' ? s['title'] : undefined;
    result.description ??= typeof s['description'] === 'string' ? s['description'] : undefined;
    if (result.default === undefined && 'default' in s) result.default = s['default'];
    if (result.examples === undefined && Array.isArray(s['examples'])) result.examples = s['examples'];
    result.readOnly ||= s['readOnly'] === true;
    result.writeOnly ||= s['writeOnly'] === true;
    result.deprecated ||= s['deprecated'] === true;
    if (isObject(s['x-ui'])) uiParts.push(s['x-ui'] as UiOptions);

    // value sets
    let values: Json[] | undefined;
    if ('const' in s) values = [s['const']];
    else if (Array.isArray(s['enum'])) values = s['enum'];
    if (values) result.enum = result.enum ? result.enum.filter((v) => values!.some((w) => deepEqual(v, w))) : values;
    for (const keyword of ['oneOf', 'anyOf']) {
      if (!Array.isArray(s[keyword])) continue;
      const options = constOptions(context, s[keyword].map((_: unknown, i: number) => context.registry.step(part, keyword, i)));
      if (!options) continue;
      const optionValues = options.map((o) => o.value);
      result.enum = result.enum ? result.enum.filter((v) => optionValues.some((w) => deepEqual(v, w))) : optionValues;
      result.enumLabels = [...(result.enumLabels ?? []), ...options];
    }

    // constraints
    c.format ??= s['format'];
    c.contentMediaType ??= s['contentMediaType'];
    c.contentEncoding ??= s['contentEncoding'];
    c.pattern ??= s['pattern'];
    c.multipleOf ??= s['multipleOf'];
    c.minLength = max(c.minLength, s['minLength']);
    c.maxLength = min(c.maxLength, s['maxLength']);
    c.minItems = max(c.minItems, s['minItems']);
    c.maxItems = min(c.maxItems, s['maxItems']);
    c.minProperties = max(c.minProperties, s['minProperties']);
    c.maxProperties = min(c.maxProperties, s['maxProperties']);
    if (s['uniqueItems'] === true) c.uniqueItems = true;
    if (part.dialect === '4' && typeof s['exclusiveMinimum'] === 'boolean') {
      if (s['exclusiveMinimum']) c.exclusiveMinimum = max(c.exclusiveMinimum, s['minimum']);
      else c.minimum = max(c.minimum, s['minimum']);
    } else {
      c.minimum = max(c.minimum, s['minimum']);
      c.exclusiveMinimum = max(c.exclusiveMinimum, s['exclusiveMinimum']);
    }
    if (part.dialect === '4' && typeof s['exclusiveMaximum'] === 'boolean') {
      if (s['exclusiveMaximum']) c.exclusiveMaximum = min(c.exclusiveMaximum, s['maximum']);
      else c.maximum = min(c.maximum, s['maximum']);
    } else {
      c.maximum = min(c.maximum, s['maximum']);
      c.exclusiveMaximum = min(c.exclusiveMaximum, s['exclusiveMaximum']);
    }

    // required (incl. dependentRequired / array-form dependencies that are triggered)
    if (Array.isArray(s['required'])) s['required'].forEach((r: string) => result.required.add(r));
    for (const keyword of ['dependentRequired', 'dependencies']) {
      if (!isObject(s[keyword]) || !isObject(value)) continue;
      for (const [key, deps] of Object.entries(s[keyword])) {
        if (hasOwn(value, key) && Array.isArray(deps)) deps.forEach((d) => result.required.add(String(d)));
      }
    }

    if (!result.looksLike) {
      if (OBJECT_HINTS.some((k) => k in s)) result.looksLike = 'object';
      else if (ARRAY_HINTS.some((k) => k in s)) result.looksLike = 'array';
      else if (STRING_HINTS.some((k) => k in s)) result.looksLike = 'string';
      else if (NUMBER_HINTS.some((k) => k in s)) result.looksLike = 'number';
    }
  }
  for (const key of Object.keys(c) as (keyof Constraints)[]) if (c[key] === undefined) delete c[key];
  // outermost schema wins: parts are ordered outermost first
  for (const ui of uiParts.reverse()) Object.assign(result.ui, ui);
  return result;
}

/** Subschemas that apply to property `key` of an object, across all parts. */
export function propertySchemas(context: ApplyContext, parts: Located[], key: string): { locations: Located[]; declared: boolean; allowed: boolean } {
  const locations: Located[] = [];
  let declared = false;
  let allowed = true;
  let evaluated = false;
  const unevaluated: Located[] = [];
  for (const part of parts) {
    const s = part.schema as SchemaObject;
    let matched = false;
    if (isObject(s['properties']) && Object.prototype.hasOwnProperty.call(s['properties'], key)) {
      locations.push(context.registry.step(part, 'properties', key));
      matched = declared = true;
    }
    if (isObject(s['patternProperties'])) {
      for (const pattern of Object.keys(s['patternProperties'])) {
        if (safeRegExp(pattern)?.test(key)) {
          locations.push(context.registry.step(part, 'patternProperties', pattern));
          matched = true;
        }
      }
    }
    if (!matched && 'additionalProperties' in s) {
      if (s['additionalProperties'] === false) allowed = false;
      else locations.push(context.registry.step(part, 'additionalProperties'));
      matched = true;
    }
    evaluated ||= matched;
    if ('unevaluatedProperties' in s) unevaluated.push(context.registry.step(part, 'unevaluatedProperties'));
  }
  if (!evaluated) {
    for (const u of unevaluated) {
      if (u.schema === false) allowed = false;
      else locations.push(u);
    }
  }
  return { locations, declared, allowed };
}

/** Declared property names across all parts, in order of appearance. */
export function declaredProperties(parts: Located[]): string[] {
  const names: string[] = [];
  for (const part of parts) {
    const props = (part.schema as SchemaObject)['properties'];
    if (isObject(props)) for (const k of Object.keys(props)) if (!names.includes(k)) names.push(k);
  }
  return names;
}

/** Whether new (undeclared) properties can be added: only if the schema explicitly describes them. */
export function acceptsAdditional(parts: Located[]): boolean {
  let explicit = false;
  let anyDeclared = false;
  for (const part of parts) {
    const s = part.schema as SchemaObject;
    if (s['additionalProperties'] === false || s['unevaluatedProperties'] === false) {
      if (!isObject(s['patternProperties'])) return false;
    }
    if (isObject(s['patternProperties'])) explicit = true;
    if (isObject(s['additionalProperties']) || s['additionalProperties'] === true) explicit = true;
    if (isObject(s['unevaluatedProperties']) || s['unevaluatedProperties'] === true) explicit = true;
    if (isObject(s['properties'])) anyDeclared = true;
  }
  return explicit || !anyDeclared;
}

/** Subschemas that apply to array item `index`, across all parts. */
export function itemSchemas(context: ApplyContext, parts: Located[], index: number): { locations: Located[]; allowed: boolean; tuple: boolean } {
  const locations: Located[] = [];
  let allowed = true;
  let tuple = false;
  for (const part of parts) {
    const s = part.schema as SchemaObject;
    const legacyTuple = Array.isArray(s['items']);
    const prefix: unknown[] | undefined = legacyTuple ? s['items'] : Array.isArray(s['prefixItems']) ? s['prefixItems'] : undefined;
    let target: Located | undefined;
    if (prefix && index < prefix.length) {
      target = context.registry.step(part, legacyTuple ? 'items' : 'prefixItems', index);
      tuple = true;
    } else if (legacyTuple) {
      if ('additionalItems' in s) target = context.registry.step(part, 'additionalItems');
    } else if ('items' in s) target = context.registry.step(part, 'items');
    else if ('unevaluatedItems' in s && !prefix) target = context.registry.step(part, 'unevaluatedItems');
    if (!target) continue;
    if (target.schema === false) allowed = false;
    else locations.push(target);
  }
  return { locations, allowed, tuple };
}

export function safeRegExp(pattern: string): RegExp | undefined {
  try {
    return new RegExp(pattern, 'u');
  } catch {
    try {
      return new RegExp(pattern);
    } catch {
      return undefined;
    }
  }
}
