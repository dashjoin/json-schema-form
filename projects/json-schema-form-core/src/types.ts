/** Any JSON value. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** A JSON Schema: either a boolean schema or a schema object (any dialect). */
export type JsonSchema = boolean | SchemaObject;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SchemaObject = { [keyword: string]: any };

/** Supported JSON Schema dialects. Detected from `$schema`, otherwise `FormOptions.defaultDialect`. */
export type Dialect = '2020-12' | '2019-09' | '7' | '6' | '4';

/** JSON types as used by the `type` keyword. */
export type JsonType = 'null' | 'boolean' | 'object' | 'array' | 'number' | 'integer' | 'string';

// ---------------------------------------------------------------------------------------------
// UI vocabulary
// ---------------------------------------------------------------------------------------------

/**
 * UI hints. They never change what data is valid (that is the job of the JSON Schema).
 *
 * UI hints come from two places, merged in this order (later wins):
 * 1. an `x-ui` keyword inside the JSON Schema (travels with reusable `$defs`)
 * 2. the separate {@link UiSchema}, keyed by instance location patterns
 *
 * Renderers may read additional, renderer-specific keys.
 */
export interface UiOptions {
  /**
   * Pick a specific widget, e.g. `textarea`, `password`, `radio`, `select`, `autocomplete`,
   * `chips`, `checkboxes`, `date`, `time`, `datetime`, `color`, `file`, `json`, `table`, `tabs`,
   * or the name of a custom renderer.
   */
  widget?: string;
  /** Label. Defaults to the schema `title`, then the humanized property name. `false` hides it. */
  label?: string | false;
  /** Help text. Defaults to the schema `description`. */
  help?: string;
  placeholder?: string;
  /** Do not render this field (its value is kept). */
  hidden?: boolean;
  /** Render read-only even if the schema allows editing. */
  readOnly?: boolean;
  /** Property order. `*` stands for all remaining properties. Unlisted properties are appended. */
  order?: string[];
  /** Groups properties into sections (fieldsets / tabs / columns, as the renderer sees fit). */
  groups?: UiGroup[];
  /**
   * Container layout hint, interpreted by the renderer (e.g. `vertical`, `horizontal`, `grid`, `tabs`, `table`).
   * `grid` is a 12-column grid whose children are sized with {@link UiOptions.span}.
   */
  layout?: string;
  /**
   * Width of this field in a `grid` container: 1–12 columns, or per container breakpoint, e.g.
   * `{ base: 12, md: 6 }`. Breakpoints refer to the width of the form container, not the viewport.
   * Defaults to 12 (full width). Larger breakpoints fall back to smaller ones.
   */
  span?: number | UiSpan;
  /** Column (1–12) this field starts in, in a `grid` container. `1` starts a new row. */
  start?: number;
  /** Whether a container can be collapsed, and whether it starts collapsed. */
  collapsible?: boolean;
  collapsed?: boolean;
  /** Dynamic options for selects / autocompletes. See {@link OptionsConfig}. */
  options?: OptionsConfig;
  /**
   * Name of a function registered in `FormOptions.functions`. Its result becomes the field's value
   * whenever the form value changes. Computed fields are read-only unless `readOnly: false`.
   */
  compute?: string;
  /** Replaces all validation messages of this field with this text. */
  errorMessage?: string;
  /** Passed through to the rendered element; the library itself adds no styling. */
  class?: string;
  attrs?: Record<string, string>;
  [rendererSpecific: string]: unknown;
}

/** Responsive column spans. Container widths: `sm` ≥ 400px, `md` ≥ 560px, `lg` ≥ 720px, `xl` ≥ 960px. */
export interface UiSpan {
  base?: number;
  sm?: number;
  md?: number;
  lg?: number;
  xl?: number;
}

export interface UiGroup {
  label?: string;
  /** Property names in this group. */
  fields: string[];
  /** Group-level hints (e.g. `layout`, `collapsible`). */
  ui?: UiOptions;
}

/**
 * UI schema: maps instance location patterns to {@link UiOptions}.
 *
 * Keys are JSON Pointers into the *data* (not the schema), where `*` matches any single
 * segment: `""` (root), `/name`, `/addresses/*` (every array item), `/addresses/* /street`.
 * More specific patterns win over wildcard patterns.
 */
export type UiSchema = Record<string, UiOptions>;

// ---------------------------------------------------------------------------------------------
// Options vocabulary (replaces choices, choicesUrl, choicesVerb, choicesUrlArgs, choicesLoad,
// displayWith, displayWithChoices and jsonata of v1)
// ---------------------------------------------------------------------------------------------

/**
 * Static options do not need this: they come from the JSON Schema itself:
 * - `enum` for plain values
 * - `oneOf` / `anyOf` of `{ "const": value, "title": "Label" }` for labelled values
 * - `examples` as non-binding suggestions for autocompletes
 *
 * Dynamic options come from a named {@link OptionsProvider} registered in `FormOptions.optionsProviders`.
 */
export interface OptionsConfig {
  /** Name of the registered options provider, e.g. `http`. */
  source: string;
  /** Provider-specific parameters, e.g. `{ url: "/api/cities?country={country}&q={query}" }`. */
  params?: Record<string, unknown>;
  /**
   * When options are loaded:
   * - `eager`: when the field is rendered
   * - `lazy` (default): when the field is first focused / opened
   * - `search`: on every typed query (debounced by the renderer); the query is passed to the provider
   */
  load?: 'eager' | 'lazy' | 'search';
  /**
   * Values of other fields the options depend on (e.g. cities depend on the country).
   * Maps a name to a JSON Pointer or relative JSON Pointer (`1/country` = sibling `country`).
   * Their values are passed to the provider as `request.deps`; changing them invalidates cached options.
   */
  dependsOn?: Record<string, string>;
  /** Only option values may be entered. Defaults to `true` for selects and `false` for autocompletes. */
  strict?: boolean;
}

export interface Option {
  value: Json;
  label: string;
  description?: string;
  disabled?: boolean;
  /** Renderers may group options by this. */
  group?: string;
}

export interface OptionsRequest {
  /** Instance location of the field. */
  pointer: string;
  /** Parameters from {@link OptionsConfig.params}. */
  params: Record<string, unknown>;
  /** Resolved {@link OptionsConfig.dependsOn} values. */
  deps: Record<string, unknown>;
  /** The typed query, for `load: "search"`. */
  query?: string;
  /** Current value of the field. */
  value: unknown;
  /** Current value of the whole form. */
  data: unknown;
  signal?: AbortSignal;
}

export interface OptionsProvider {
  /** Load options. */
  load(request: OptionsRequest): Promise<Option[]> | Option[];
  /**
   * Optional: resolve labels of stored values that are not (yet) among the loaded options,
   * e.g. to show "Germany" for a stored "de" without loading all countries.
   */
  labels?(values: Json[], request: OptionsRequest): Promise<Option[]> | Option[];
}

export interface ComputeContext {
  /** Instance location of the computed field. */
  pointer: string;
  /** Current value of the computed field. */
  value: unknown;
  /** Value of the whole form. */
  data: unknown;
  /** Resolve a JSON Pointer or relative JSON Pointer (relative to the computed field). */
  get(pointer: string): unknown;
}

export type ComputeFn = (context: ComputeContext) => unknown;

// ---------------------------------------------------------------------------------------------
// Form model
// ---------------------------------------------------------------------------------------------

export type NodeKind =
  | 'object'
  | 'array'
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'null'
  /** A fixed set of values (`enum`, `const`, or a `oneOf` of consts). */
  | 'enum'
  /** No usable type information (e.g. `{}` or `true`): edit as raw JSON. */
  | 'any'
  /** The `false` schema: no value is allowed here. */
  | 'never';

/** Constraints relevant for rendering inputs (merged from all applicable subschemas, strictest wins). */
export interface Constraints {
  format?: string;
  contentMediaType?: string;
  contentEncoding?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  multipleOf?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  minProperties?: number;
  maxProperties?: number;
}

export interface FieldError {
  /** Keyword that failed, e.g. `minLength`. */
  keyword: string;
  /** Human readable message (see `FormOptions.messages`). */
  message: string;
  /** Value of the failing keyword in the schema. */
  params?: unknown;
  /** Location of the failing keyword. */
  schemaLocation?: string;
}

/** A `oneOf` / `anyOf` whose branches the user chooses between. */
export interface VariantGroup {
  /** Identifies the group, pass to `FormEngine.selectVariant`. */
  id: string;
  keyword: 'oneOf' | 'anyOf';
  options: { index: number; label: string; description?: string }[];
  selected: number;
}

/** A field with more than one allowed (non-null) type, e.g. `"type": ["string", "number"]`. */
export interface TypeChoice {
  types: JsonType[];
  selected: JsonType;
}

export interface FormNode {
  /** Instance location (JSON Pointer), `""` for the root. */
  pointer: string;
  /** Property name or array index in the parent. */
  key?: string | number;
  kind: NodeKind;
  value: unknown;
  label?: string;
  description?: string;
  /** Present for kind `enum` and for fields with `examples` (as non-binding suggestions). */
  options?: Option[];
  /** Whether `options` restrict the value (enum / const) or are merely suggestions (examples). */
  optionsStrict?: boolean;
  examples?: unknown[];
  default?: unknown;
  constraints: Constraints;
  required: boolean;
  /** `null` is an allowed value. */
  nullable: boolean;
  readOnly: boolean;
  writeOnly: boolean;
  deprecated: boolean;
  /** Merged UI hints. */
  ui: UiOptions;
  /** Validation errors at this location (renderers decide when to show them). */
  errors: FieldError[];
  /** Errors in this node or any descendant. */
  invalid: boolean;
  variants?: VariantGroup[];
  typeChoice?: TypeChoice;
  children?: FormNode[];
  /** Object: properties can be added. Array: items can be added. */
  canAdd?: boolean;
  /** This node can be removed from its parent (array item or optional / additional property). */
  removable?: boolean;
  /** Array items can be reordered. */
  sortable?: boolean;
  /** Array whose items are a fixed set of values (e.g. multi-select / checkboxes / chips). */
  itemOptions?: Option[];
  /** Object property that is not declared in `properties` (additional / pattern property). */
  additional?: boolean;
}
