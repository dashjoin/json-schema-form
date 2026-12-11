import { registerSchema, unregisterSchema, hasSchema, validate, setShouldValidateFormat, getShouldValidateFormat, type Validator, type OutputUnit } from '@hyperjump/json-schema/draft-2020-12';
import '@hyperjump/json-schema/draft-2019-09';
import '@hyperjump/json-schema/draft-07';
import '@hyperjump/json-schema/draft-06';
import '@hyperjump/json-schema/draft-04';
import '@hyperjump/json-schema/formats-lite';
import { DETAILED } from '@hyperjump/json-schema/experimental';
import { resolveIri } from '@hyperjump/uri';
import type { Dialect, JsonSchema, SchemaObject } from './types.js';
import { escapeSegment, isObject, unescapeSegment } from './pointer.js';

export const DIALECT_URIS: Record<Dialect, string> = {
  '2020-12': 'https://json-schema.org/draft/2020-12/schema',
  '2019-09': 'https://json-schema.org/draft/2019-09/schema',
  '7': 'http://json-schema.org/draft-07/schema',
  '6': 'http://json-schema.org/draft-06/schema',
  '4': 'http://json-schema.org/draft-04/schema',
};

export function dialectOf($schema: unknown): Dialect | undefined {
  if (typeof $schema !== 'string') return undefined;
  const uri = $schema.replace(/#$/, '').replace(/^https:\/\/json-schema\.org\/draft-0/, 'http://json-schema.org/draft-0');
  return (Object.keys(DIALECT_URIS) as Dialect[]).find((d) => DIALECT_URIS[d] === uri);
}

export function isLegacy(dialect: Dialect): boolean {
  return dialect === '4' || dialect === '6' || dialect === '7';
}

/** A schema together with where it lives: needed to resolve references and to address it. */
export interface Located {
  schema: JsonSchema;
  /** Canonical URI: resource base + `#` + JSON Pointer within the resource. */
  uri: string;
  /** Base URI of the enclosing schema resource (no fragment). */
  base: string;
  /** JSON Pointer within the resource. */
  ptr: string;
  dialect: Dialect;
  /** The document (as registered with the validator) and the JSON Pointer from its root. */
  doc: string;
  docPtr: string;
}

/** Keywords whose value is a subschema. */
const SCHEMA_KEYWORDS = ['additionalItems', 'additionalProperties', 'contains', 'else', 'if', 'not', 'propertyNames', 'then', 'unevaluatedItems', 'unevaluatedProperties', 'contentSchema'];
/** Keywords whose value is an array of subschemas. */
const ARRAY_KEYWORDS = ['allOf', 'anyOf', 'oneOf', 'prefixItems'];
/** Keywords whose value is a map of subschemas. */
const MAP_KEYWORDS = ['$defs', 'definitions', 'properties', 'patternProperties', 'dependentSchemas'];

function stripFragment(uri: string): string {
  const i = uri.indexOf('#');
  return i < 0 ? uri : uri.slice(0, i);
}

function resolveUri(reference: string, base: string): string {
  try {
    return resolveIri(reference, base);
  } catch {
    return reference.startsWith('#') ? stripFragment(base) + reference : reference;
  }
}

function validatorKey(location: Located): string {
  return location.uri;
}

function encodeFragment(ptr: string): string {
  return ptr.split('/').map((s) => encodeURIComponent(s).replace(/%24/g, '$')).join('/');
}

/** Normalizes a URI for comparisons (decodes the fragment). */
export function normalizeLocation(uri: string): string {
  const i = uri.indexOf('#');
  if (i < 0) return uri;
  try {
    return uri.slice(0, i) + '#' + decodeURIComponent(uri.slice(i + 1));
  } catch {
    return uri;
  }
}

/**
 * Holds all schema documents of a form, resolves references synchronously, and validates
 * (via Hyperjump, a fully spec-compliant validator) synchronously once compiled.
 */
export class SchemaRegistry {
  private resources = new Map<string, Located>();
  private anchors = new Map<string, Located>();
  private documents: { uri: string; retrievalUri: string; schema: JsonSchema; dialect: Dialect }[] = [];
  private references = new Set<string>();
  private validators = new Map<string, Validator>();
  private compileTargets = new Map<string, Located>();


  constructor(
    private readonly defaultDialect: Dialect = '2020-12',
    private readonly assertFormats = true,
  ) {}

  /** Adds a schema document. Returns where it lives. */
  add(schema: JsonSchema, retrievalUri: string): Located {
    const dialect = (isObject(schema) && dialectOf(schema['$schema'])) || this.defaultDialect;
    const retrieval = stripFragment(retrievalUri);
    const docUri = isObject(schema) && typeof schema[dialect === '4' ? 'id' : '$id'] === 'string' ? stripFragment(resolveUri(schema[dialect === '4' ? 'id' : '$id'], retrieval)) : retrieval;
    const root = this.locate(schema, retrieval, '', dialect, docUri, '');
    this.resources.set(retrieval, root);
    this.documents.push({ uri: docUri, retrievalUri: retrieval, schema, dialect });
    this.index(root);
    this.target(root);
    return root;
  }

  /** Base URIs that are referenced but not (yet) known. */
  missingResources(): string[] {
    return [...this.references].filter(
      (uri) => !this.resources.has(uri) && !Object.values(DIALECT_URIS).some((d) => d === uri.replace(/#$/, '')) && !uri.startsWith('https://json-schema.org/'),
    );
  }

  /** Registers all documents with the validator and compiles everything needed for synchronous evaluation. */
  async compile(): Promise<void> {
    // The validator resolves embedded resources (nested `$id`) only from within their document. To
    // compile subschemas inside them, the document gets an extra definition referencing each one
    // (definitions do not affect validation).
    const embeddedTargets = new Map<string, Map<string, string>>();
    for (const [uri, location] of this.compileTargets) {
      if (location.base === location.doc) continue;
      const targets = embeddedTargets.get(location.doc) ?? new Map<string, string>();
      targets.set(uri, 't' + targets.size);
      embeddedTargets.set(location.doc, targets);
    }
    const compileUris = new Map<string, string>([...this.compileTargets.keys()].map((uri) => [uri, uri]));

    // later documents were loaded because earlier ones reference them (possibly as meta-schema)
    for (const doc of [...this.documents].reverse()) {
      for (const uri of new Set([doc.uri, doc.retrievalUri])) if (hasSchema(uri)) unregisterSchema(uri);
      let schema = doc.schema;
      const targets = embeddedTargets.get(doc.uri);
      if (targets && isObject(schema)) {
        const defs = isLegacy(doc.dialect) ? 'definitions' : '$defs';
        const extra: Record<string, unknown> = {};
        for (const [uri, name] of targets) {
          extra[name] = { $ref: uri };
          compileUris.set(uri, `${doc.uri}#/${defs}/__json_schema_form__/${name}`);
        }
        schema = { ...schema, [defs]: { ...(schema[defs] ?? {}), __json_schema_form__: extra } };
      }
      // the validator identifies documents by their `$id`
      registerSchema(schema as never, doc.uri, DIALECT_URIS[doc.dialect]);
      if (doc.retrievalUri !== doc.uri && this.references.has(doc.retrievalUri)) {
        // referenced by the URI it was retrieved from, which differs from its `$id`
        registerSchema({ $schema: DIALECT_URIS[doc.dialect], $ref: doc.uri } as never, doc.retrievalUri);
      }
    }
    // loading documents first makes the validator aware of their embedded resources
    for (const doc of this.documents) await validate(doc.uri);
    for (const [uri, compileUri] of compileUris) {
      if (!this.validators.has(uri)) this.validators.set(uri, await validate(compileUri));
    }
  }

  /** Unregisters all documents from the (global) validator registry. */
  dispose(): void {
    for (const doc of this.documents) {
      for (const uri of new Set([doc.uri, doc.retrievalUri])) if (hasSchema(uri)) unregisterSchema(uri);
    }
  }

  private target(location: Located): void {
    this.compileTargets.set(location.uri, location);
  }

  /** Synchronous check of a value against a compiled subschema. Unknown subschemas count as valid. */
  test(location: Located, value: unknown): boolean {
    if (location.schema === true) return true;
    if (location.schema === false) return false;
    const validator = this.validators.get(validatorKey(location));
    if (!validator) return true;
    try {
      return this.withFormats(() => validator(value as never).valid);
    } catch {
      // a subschema evaluated out of its dynamic scope ($recursiveRef / $dynamicRef) may not be
      // evaluable on its own; this only guides the UI, validation of the whole value stays exact
      return true;
    }
  }

  /** Validates against the root of the first document, returning detailed (nested) output units. */
  validate(root: Located, value: unknown): OutputUnit[] {
    const validator = this.validators.get(validatorKey(root));
    if (!validator) return [];
    const output = this.withFormats(() => validator(value as never, DETAILED));
    return output.valid ? [] : (output.errors ?? []);
  }

  private withFormats<T>(fn: () => T): T {
    const previous = getShouldValidateFormat();
    setShouldValidateFormat(this.assertFormats);
    try {
      return fn();
    } finally {
      setShouldValidateFormat(previous);
    }
  }

  /** Builds a {@link Located} for a schema at `ptr` within resource `base`, honoring its own `$id`. */
  locate(schema: JsonSchema, base: string, ptr: string, dialect: Dialect, doc: string, docPtr: string): Located {
    if (isObject(schema)) {
      dialect = dialectOf(schema['$schema']) ?? dialect;
      const id = schema[dialect === '4' ? 'id' : '$id'];
      // draft 4-7: `$ref` makes all siblings (including the id) ignored
      const ignored = isLegacy(dialect) && typeof schema['$ref'] === 'string';
      if (typeof id === 'string' && !id.startsWith('#') && !ignored) {
        base = stripFragment(resolveUri(id, base));
        ptr = '';
      }
    }
    return { schema, base, ptr, dialect, doc, docPtr, uri: base + '#' + encodeFragment(ptr) };
  }

  /** Steps into a subschema of `location`, e.g. `step(loc, 'properties', 'name')`. */
  step(location: Located, ...path: (string | number)[]): Located {
    let schema: unknown = location.schema;
    let ptr = location.ptr;
    let docPtr = location.docPtr;
    for (const segment of path) {
      schema = isObject(schema) || Array.isArray(schema) ? (schema as Record<string, unknown>)[segment] : undefined;
      ptr += '/' + escapeSegment(segment);
      docPtr += '/' + escapeSegment(segment);
    }
    return this.locate(schema as JsonSchema, location.base, ptr, location.dialect, location.doc, docPtr);
  }

  /** Resolves a reference (`$ref`, `$dynamicRef`) relative to `from`. */
  resolveRef(reference: string, from: Located): Located | undefined {
    return this.get(resolveUri(reference, from.base));
  }

  /** Looks up a schema (or any value inside a schema document) by absolute URI. */
  get(uri: string): Located | undefined {
    const hash = uri.indexOf('#');
    const base = hash < 0 ? uri : uri.slice(0, hash);
    const fragment = hash < 0 ? '' : decodeURIComponent(uri.slice(hash + 1));
    if (fragment !== '' && !fragment.startsWith('/')) return this.anchors.get(base + '#' + fragment);
    const resource = this.resources.get(base);
    if (!resource) return undefined;
    if (!fragment) return resource;
    let current = resource;
    for (const segment of fragment.slice(1).split('/').map(unescapeSegment)) {
      if (!isObject(current.schema) && !Array.isArray(current.schema)) return undefined;
      // walking through raw keyword values (arrays, maps) must not apply `$id`s of non-schemas;
      // `locate` only applies them to objects, which is right for schemas and harmless otherwise.
      current = this.step(current, segment);
      if (current.schema === undefined) return undefined;
    }
    return current;
  }

  private index(location: Located): void {
    const schema = location.schema;
    if (!isObject(schema)) return;
    const legacy = isLegacy(location.dialect);
    if (location.ptr === '' && !this.resources.has(location.base)) this.resources.set(location.base, location);
    const id = schema[location.dialect === '4' ? 'id' : '$id'];
    if (legacy && typeof id === 'string' && id.startsWith('#')) this.anchors.set(location.base + id, location);
    for (const keyword of ['$anchor', '$dynamicAnchor']) {
      if (typeof schema[keyword] === 'string') this.anchors.set(location.base + '#' + schema[keyword], location);
    }
    if (typeof schema['$schema'] === 'string' && !dialectOf(schema['$schema'])) this.references.add(stripFragment(resolveUri(schema['$schema'], location.base)));
    for (const keyword of ['$ref', '$dynamicRef']) {
      if (typeof schema[keyword] === 'string') this.references.add(stripFragment(resolveUri(schema[keyword], location.base)));
    }
    if (isObject(schema['if'])) this.target(this.step(location, 'if'));
    for (const keyword of ['oneOf', 'anyOf']) {
      if (Array.isArray(schema[keyword])) schema[keyword].forEach((_: unknown, i: number) => this.target(this.step(location, keyword, i)));
    }
    for (const keyword of SCHEMA_KEYWORDS) if (keyword in schema) this.index(this.step(location, keyword));
    for (const keyword of ARRAY_KEYWORDS) if (Array.isArray(schema[keyword])) schema[keyword].forEach((_: unknown, i: number) => this.index(this.step(location, keyword, i)));
    if (Array.isArray(schema['items'])) schema['items'].forEach((_: unknown, i: number) => this.index(this.step(location, 'items', i)));
    else if ('items' in schema) this.index(this.step(location, 'items'));
    for (const keyword of MAP_KEYWORDS) {
      if (isObject(schema[keyword])) for (const key of Object.keys(schema[keyword])) this.index(this.step(location, keyword, key));
    }
    if (isObject(schema['dependencies'])) {
      for (const key of Object.keys(schema['dependencies'])) {
        if (!Array.isArray(schema['dependencies'][key])) this.index(this.step(location, 'dependencies', key));
      }
    }
  }
}

export type { OutputUnit };

export function asObject(schema: JsonSchema | undefined): SchemaObject | undefined {
  return isObject(schema) ? schema : undefined;
}
