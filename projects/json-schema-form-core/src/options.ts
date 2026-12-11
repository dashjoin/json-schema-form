import { getIn, isObject, resolvePointer } from './pointer.js';
import type { FormNode, Json, Option, OptionsProvider, OptionsRequest } from './types.js';

/** Loads (and caches) options of fields with `ui.options`. */
export class OptionsLoader {
  private readonly cache = new Map<string, Promise<Option[]>>();

  constructor(private readonly providers: Record<string, OptionsProvider>) {}

  /** Options for `node`: from its provider if `ui.options` is set, otherwise the static options from the schema. */
  load(node: FormNode, data: unknown, query?: string, signal?: AbortSignal): Promise<Option[]> {
    const config = node.ui.options;
    if (!config) return Promise.resolve(filterOptions(node.options ?? [], query));
    const provider = this.provider(config.source);
    const request = this.request(node, data, query, signal);
    const key = JSON.stringify([config.source, config.params ?? null, request.deps, config.load === 'search' ? (query ?? '') : null]);
    let result = this.cache.get(key);
    if (!result) {
      result = Promise.resolve(provider.load(request)).catch((error) => {
        this.cache.delete(key);
        throw error;
      });
      this.cache.set(key, result);
      if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value!);
    }
    // non-search providers return everything; filter locally
    return config.load === 'search' ? result : result.then((options) => filterOptions(options, query));
  }

  /** Labels for stored values (uses the provider's `labels` if it has one, otherwise loads all options). */
  async labels(node: FormNode, data: unknown, values: Json[]): Promise<Option[]> {
    const config = node.ui.options;
    if (!config) return (node.options ?? []).filter((o) => values.some((v) => sameValue(v, o.value)));
    const provider = this.provider(config.source);
    if (provider.labels) return provider.labels(values, this.request(node, data));
    if (config.load === 'search') return values.map((v) => ({ value: v, label: String(v) }));
    const options = await this.load(node, data);
    return options.filter((o) => values.some((v) => sameValue(v, o.value)));
  }

  /** Forget cached options (e.g. after the backing data changed). */
  clear(): void {
    this.cache.clear();
  }

  private provider(source: string): OptionsProvider {
    const provider = this.providers[source];
    if (!provider) throw new Error(`No options provider registered as "${source}"`);
    return provider;
  }

  private request(node: FormNode, data: unknown, query?: string, signal?: AbortSignal): OptionsRequest {
    const config = node.ui.options!;
    const deps: Record<string, unknown> = {};
    for (const [name, pointer] of Object.entries(config.dependsOn ?? {})) deps[name] = getIn(data, resolvePointer(pointer, node.pointer));
    return { pointer: node.pointer, params: config.params ?? {}, deps, query, value: node.value, data, signal };
  }
}

function sameValue(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** Case-insensitive substring filter on label (and value). */
export function filterOptions(options: Option[], query?: string): Option[] {
  if (!query) return options;
  const q = query.toLowerCase();
  return options.filter((o) => o.label.toLowerCase().includes(q) || String(o.value).toLowerCase().includes(q));
}

/**
 * Turns common response shapes into options: an array of scalars, or of objects with
 * `value`/`id` and `label`/`name`/`title`. `items` is a JSON Pointer to the array inside the response.
 */
export function toOptions(data: unknown, shape: { items?: string; value?: string; label?: string } = {}): Option[] {
  const list = shape.items ? getIn(data, shape.items) : data;
  if (!Array.isArray(list)) throw new Error('Options response is not an array' + (shape.items ? ` at ${shape.items}` : ''));
  return list.map((item): Option => {
    if (!isObject(item)) return { value: item as Json, label: String(item) };
    const value = (shape.value ? getIn(item, shape.value) : (item['value'] ?? item['id'] ?? item['name'])) as Json;
    const label = shape.label ? getIn(item, shape.label) : (item['label'] ?? item['name'] ?? item['title']);
    return { value, label: String(label ?? value), description: typeof item['description'] === 'string' ? item['description'] : undefined };
  });
}

/** A provider for a fixed list, e.g. `optionsProviders: { countries: staticOptions(['de', 'fr']) }`. */
export function staticOptions(options: (Option | string | number)[]): OptionsProvider {
  const list = options.map((o) => (typeof o === 'object' ? o : { value: o, label: String(o) }));
  return { load: ({ query }) => filterOptions(list, query) };
}

export interface HttpOptionsInit {
  fetch?: typeof fetch;
  /** Extra headers, e.g. authorization. */
  headers?: Record<string, string> | (() => Record<string, string>);
  /** Custom response mapping (e.g. JSONata). Defaults to {@link toOptions}. */
  map?: (response: unknown, request: OptionsRequest) => Option[] | Promise<Option[]>;
}

/**
 * Parameters (`ui.options.params`) understood by {@link httpOptions}:
 * - `url`: may contain `{query}` and `{dep}` placeholders for `dependsOn` names (URL-encoded)
 * - `method`: defaults to POST if `body` is set, otherwise GET
 * - `body`: JSON body; string values may contain placeholders too
 * - `items`, `value`, `label`: JSON Pointers for {@link toOptions}
 */
export interface HttpOptionsParams {
  url: string;
  method?: string;
  body?: unknown;
  items?: string;
  value?: string;
  label?: string;
}

/** Loads options from a JSON HTTP endpoint. Register it, e.g. as `optionsProviders: { http: httpOptions() }`. */
export function httpOptions(init: HttpOptionsInit = {}): OptionsProvider {
  return {
    async load(request) {
      const params = request.params as unknown as HttpOptionsParams;
      if (!params.url) throw new Error('httpOptions: params.url is required');
      const vars: Record<string, unknown> = { ...request.deps, query: request.query ?? '' };
      const url = params.url.replace(/\{(\w+)\}/g, (_, name) => encodeURIComponent(String(vars[name] ?? '')));
      const body = params.body === undefined ? undefined : JSON.stringify(fill(params.body, vars));
      const headers = typeof init.headers === 'function' ? init.headers() : (init.headers ?? {});
      const response = await (init.fetch ?? fetch)(url, {
        method: (params.method ?? (body === undefined ? 'GET' : 'POST')).toUpperCase(),
        headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
        body,
        signal: request.signal,
      });
      if (!response.ok) throw new Error(`Loading options failed: ${response.status} ${response.statusText}`);
      const json = await response.json();
      return init.map ? init.map(json, request) : toOptions(json, params);
    },
  };
}

function fill(value: unknown, vars: Record<string, unknown>): unknown {
  if (typeof value === 'string') {
    const whole = /^\{(\w+)\}$/.exec(value);
    if (whole) return vars[whole[1]];
    return value.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''));
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, vars));
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, vars)]));
  return value;
}
