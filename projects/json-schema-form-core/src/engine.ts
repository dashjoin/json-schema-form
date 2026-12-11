import { applicable, itemSchemas, propertySchemas, type VariantSelections } from './applicable.js';
import { defaultMessages, mapErrors, type Messages } from './errors.js';
import { buildNode, defaultValue, emptyOfType, emptyValue, type BuildContext } from './model.js';
import { OptionsLoader } from './options.js';
import { appendPointer, deepEqual, getIn, isObject, parentPointer, removeIn, resolvePointer, setIn } from './pointer.js';
import { SchemaRegistry, type Located } from './registry.js';
import { UiMatcher } from './ui.js';
import type { ComputeFn, Dialect, FieldError, FormNode, Json, JsonSchema, JsonType, Option, OptionsProvider, UiSchema } from './types.js';

export interface FormOptions {
  /** Initial value. If undefined, the value is initialized from schema defaults. */
  value?: unknown;
  /** UI hints by instance location pattern. */
  uiSchema?: UiSchema;
  /** Retrieval URI of the schema; relative `$ref`s resolve against it. */
  baseUri?: string;
  /** Dialect for schemas without `$schema`. Default: 2020-12. */
  defaultDialect?: Dialect;
  /** Additional schema documents by URI, so they need not be loaded. */
  schemas?: Record<string, JsonSchema>;
  /** Loads referenced schema documents that are not known yet. Default: `fetch`. */
  loadSchema?: (uri: string) => Promise<JsonSchema>;
  /** Named options providers for `ui.options.source`. */
  optionsProviders?: Record<string, OptionsProvider>;
  /** Named functions for `ui.compute`. */
  functions?: Record<string, ComputeFn>;
  /** Message overrides per keyword (`*` = fallback). */
  messages?: Partial<Messages>;
  /**
   * Treat `format` as an assertion (e.g. reject invalid emails). JSON Schema 2019-09+ makes this
   * optional for validators; for forms it is usually what users expect. Default: true.
   */
  assertFormats?: boolean;
}

export interface ValidationError extends FieldError {
  pointer: string;
}

export type FormListener = (engine: FormEngine) => void;

let counter = 0;

async function fetchSchema(uri: string): Promise<JsonSchema> {
  const response = await fetch(uri, { headers: { Accept: 'application/schema+json, application/json' } });
  if (!response.ok) throw new Error(`Loading schema ${uri} failed: ${response.status}`);
  return response.json();
}

/**
 * Framework-independent form state: holds the value, derives the {@link FormNode} tree from the
 * schema and the value, and validates. Bindings (Angular, React, …) render the tree and call the
 * mutation methods; every mutation produces a new value and a new tree and notifies subscribers.
 */
export class FormEngine {
  private _value: unknown;
  private _root!: FormNode;
  private _errors: ValidationError[] = [];
  private readonly listeners = new Set<FormListener>();
  private readonly selections: VariantSelections = new Map();
  private readonly typeSelections = new Map<string, JsonType>();
  private context!: BuildContext;
  private readonly ui: UiMatcher;
  private readonly messages: Messages;
  private readonly optionsLoader: OptionsLoader;

  /** Loads referenced schemas, compiles, and builds the initial model. */
  static async create(schema: JsonSchema, options: FormOptions = {}): Promise<FormEngine> {
    const registry = new SchemaRegistry(options.defaultDialect ?? '2020-12', options.assertFormats ?? true);
    const root = registry.add(schema, options.baseUri ?? `https://json-schema-form.local/${++counter}/schema.json`);
    for (const [uri, document] of Object.entries(options.schemas ?? {})) registry.add(document, uri);
    const load = options.loadSchema ?? fetchSchema;
    for (let round = 0; round < 20; round++) {
      const missing = registry.missingResources();
      if (!missing.length) break;
      for (const uri of missing) registry.add(await load(uri), uri);
    }
    await registry.compile();
    return new FormEngine(registry, root, options);
  }

  private constructor(
    private readonly registry: SchemaRegistry,
    private readonly rootLocation: Located,
    private readonly options: FormOptions,
  ) {
    this.ui = new UiMatcher(options.uiSchema);
    this.messages = { ...defaultMessages, ...(options.messages as Messages) };
    this.optionsLoader = new OptionsLoader(options.optionsProviders ?? {});
    let value = options.value;
    if (value === undefined) value = defaultValue({ registry, selections: this.selections }, [rootLocation]);
    this._value = value;
    this.refresh();
  }

  /** Current value. Treat as immutable. */
  get value(): unknown {
    return this._value;
  }

  /** Root of the current form model. */
  get root(): FormNode {
    return this._root;
  }

  get valid(): boolean {
    return this._errors.length === 0;
  }

  /** All current validation errors. */
  get errors(): readonly ValidationError[] {
    return this._errors;
  }

  /** The node at `pointer`, if rendered. */
  node(pointer: string): FormNode | undefined {
    return this.context.nodes.get(pointer);
  }

  subscribe(listener: FormListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Replaces the whole value. */
  setValue(value: unknown): void {
    if (deepEqual(value, this._value)) return;
    this._value = value;
    this.refresh();
  }

  /** Sets the value at `pointer`. `undefined` removes an object property. */
  update(pointer: string, value: unknown): void {
    if (deepEqual(getIn(this._value, pointer), value)) return;
    this._value = setIn(this._value, pointer, value);
    this.refresh();
  }

  /** Appends an item (default: an empty item of the right schema) to the array at `pointer`. */
  addItem(pointer: string, value?: unknown): void {
    const array = getIn(this._value, pointer);
    const items = Array.isArray(array) ? array : [];
    if (value === undefined) {
      const parts = this.partsAt(pointer);
      value = emptyValue(this.context, itemSchemas(this.context, parts, items.length).locations, appendPointer(pointer, items.length));
    }
    this.update(pointer, [...items, value]);
  }

  /** Removes an array item or object property. */
  remove(pointer: string): void {
    this._value = removeIn(this._value, pointer);
    // selections below a removed array item would now apply to its successor
    for (const key of [...this.selections.keys()]) if (key.startsWith(parentPointer(pointer) + '/')) this.selections.delete(key);
    this.refresh();
  }

  /** Moves an array item. */
  move(pointer: string, from: number, to: number): void {
    const array = getIn(this._value, pointer);
    if (!Array.isArray(array) || from === to || to < 0 || to >= array.length) return;
    const copy = array.slice();
    copy.splice(to, 0, ...copy.splice(from, 1));
    for (const key of [...this.selections.keys()]) if (key.startsWith(pointer + '/')) this.selections.delete(key);
    this.update(pointer, copy);
  }

  /**
   * Adds a property to the object at `pointer`. Returns an error message if the name is not
   * allowed (already present, or rejected by `additionalProperties` / `propertyNames`).
   */
  addProperty(pointer: string, name: string, value?: unknown): string | undefined {
    const object = getIn(this._value, pointer);
    if (isObject(object) && name in object) return 'Property already exists';
    const parts = this.partsAt(pointer);
    const property = propertySchemas(this.context, parts, name);
    if (!property.allowed) return 'Property is not allowed';
    for (const part of parts) {
      if (isObject(part.schema) && 'propertyNames' in part.schema) {
        const names = this.registry.step(part, 'propertyNames');
        if (!this.registry.test(names, name) && !this.validatesStandalone(names, name)) return this.messages['propertyNames']({ keyword: 'propertyNames', params: names.schema, value: name });
      }
    }
    if (value === undefined) value = emptyValue(this.context, property.locations, appendPointer(pointer, name));
    this.update(appendPointer(pointer, name), value);
    return undefined;
  }

  /** Renames a property, keeping its position. */
  renameProperty(pointer: string, from: string, to: string): string | undefined {
    const object = getIn(this._value, pointer);
    if (!isObject(object) || !(from in object)) return 'Property does not exist';
    if (from === to) return undefined;
    if (to in object) return 'Property already exists';
    const renamed = Object.fromEntries(Object.entries(object).map(([k, v]) => [k === from ? to : k, v]));
    this.update(pointer, renamed);
    return undefined;
  }

  /** Picks a `oneOf` / `anyOf` branch for the field at `pointer` and adapts its value. */
  selectVariant(pointer: string, groupId: string, index: number): void {
    const key = `${pointer}|${groupId}`;
    if (this.context.selectedBranches.get(key) === index) return;
    this.selections.set(key, index);
    const locations = this.context.locations.get(pointer) ?? [];
    const fresh = emptyValue(this.context, locations, pointer);
    const current = getIn(this._value, pointer);
    let next = fresh;
    if (isObject(current) && isObject(fresh)) {
      // keep values of properties the new option declares as well
      const parts = applicable(this.context, locations, fresh, pointer).parts;
      next = { ...fresh };
      for (const [k, v] of Object.entries(current)) {
        if (!(k in fresh) && propertySchemas(this.context, parts, k).declared) (next as Record<string, unknown>)[k] = v;
      }
    }
    this._value = setIn(this._value, pointer, next);
    this.refresh();
  }

  /** Picks the type of a multi-type field and resets its value accordingly. */
  selectType(pointer: string, type: JsonType): void {
    this.typeSelections.set(pointer, type);
    this.update(pointer, emptyOfType(type));
  }

  /** Options for a select / autocomplete (dynamic via `ui.options`, or static from the schema). */
  loadOptions(pointer: string, query?: string, signal?: AbortSignal): Promise<Option[]> {
    const node = this.node(pointer);
    if (!node) return Promise.resolve([]);
    return this.optionsLoader.load(node, this._value, query, signal);
  }

  /** Labels for stored option values. */
  optionLabels(pointer: string, values: Json[]): Promise<Option[]> {
    const node = this.node(pointer);
    if (!node) return Promise.resolve([]);
    return this.optionsLoader.labels(node, this._value, values);
  }

  /** Forget cached options. */
  clearOptionsCache(): void {
    this.optionsLoader.clear();
  }

  /** Unregisters schemas and listeners. */
  destroy(): void {
    this.listeners.clear();
    this.registry.dispose();
  }

  private partsAt(pointer: string) {
    return applicable(this.context, this.context.locations.get(pointer) ?? [], getIn(this._value, pointer), pointer).parts;
  }

  private validatesStandalone(location: Located, value: string): boolean {
    // propertyNames subschemas are not precompiled; fall back to a pattern check
    const schema = location.schema;
    if (!isObject(schema)) return schema !== false;
    if (typeof schema['pattern'] === 'string' && !new RegExp(schema['pattern'], 'u').test(value)) return false;
    if (typeof schema['maxLength'] === 'number' && value.length > schema['maxLength']) return false;
    if (typeof schema['minLength'] === 'number' && value.length < schema['minLength']) return false;
    return true;
  }

  private build(): void {
    this.context = {
      registry: this.registry,
      selections: this.selections,
      typeSelections: this.typeSelections,
      ui: this.ui,
      selectedBranches: new Map(),
      locations: new Map(),
      nodes: new Map(),
    };
    this._root = buildNode(this.context, [this.rootLocation], this._value, '', { required: false, parentReadOnly: false, removable: false });
  }

  private refresh(): void {
    this.build();
    // computed fields: apply until stable
    const functions = this.options.functions ?? {};
    for (let round = 0; round < 5; round++) {
      let changed = false;
      for (const node of this.context.nodes.values()) {
        if (!node.ui.compute) continue;
        const fn = functions[node.ui.compute];
        if (!fn) throw new Error(`No function registered as "${node.ui.compute}"`);
        const data = this._value;
        const result = fn({ pointer: node.pointer, value: node.value, data, get: (p) => getIn(data, resolvePointer(p, node.pointer)) });
        if (!deepEqual(result, node.value)) {
          this._value = setIn(this._value, node.pointer, result);
          changed = true;
        }
      }
      if (!changed) break;
      this.build();
    }

    // validation
    const units = this._value === undefined ? [] : this.registry.validate(this.rootLocation, this._value);
    const byPointer = mapErrors(units, this.registry, this._value, this.context.selectedBranches, this.messages);
    this._errors = [];
    for (const [pointer, errors] of byPointer) {
      let target = pointer;
      while (!this.context.nodes.has(target) && target !== '') target = parentPointer(target);
      const node = this.context.nodes.get(target)!;
      const list = node.ui.errorMessage ? [{ ...errors[0], message: node.ui.errorMessage }] : errors;
      node.errors.push(...list.filter((e) => !node.errors.some((x) => x.message === e.message)));
      this._errors.push(...errors.map((e) => ({ ...e, pointer })));
    }
    if (this._value === undefined) {
      const error = { keyword: 'required', message: this.messages['required']({ keyword: 'required', params: undefined, value: undefined }) };
      this._root.errors.push(error);
      this._errors.push({ ...error, pointer: '' });
    }
    markInvalid(this._root);
    for (const listener of this.listeners) listener(this);
  }
}

function markInvalid(node: FormNode): boolean {
  let invalid = node.errors.length > 0;
  for (const child of node.children ?? []) invalid = markInvalid(child) || invalid;
  node.invalid = invalid;
  return invalid;
}

