import { InjectionToken, makeEnvironmentProviders, type EnvironmentProviders, type Provider, type Type } from '@angular/core';
import type { FormNode, FormOptions } from '@dashjoin/json-schema-form-core';

/** Decides which component renders a node. The highest-ranked renderer wins; on ties, the one registered last. */
export interface JsfRenderer {
  /** For debugging and for overriding: a renderer with the same name replaces an earlier one. */
  name: string;
  /** Returns a rank (higher wins), or a negative number if the renderer does not apply. */
  tester: (node: FormNode) => number;
  /** A component with a required `node` input (extend {@link JsfControl}). */
  component: Type<unknown>;
}

/** Texts of the default renderers. */
export interface JsfTexts {
  add: string;
  remove: string;
  moveUp: string;
  moveDown: string;
  addProperty: string;
  propertyName: string;
  value: string;
  rename: string;
  empty: string;
  invalidJson: string;
  noOptions: string;
  loading: string;
  chooseOption: string;
  chooseType: string;
  file: (name: string | undefined, size: number) => string;
}

export const defaultTexts: JsfTexts = {
  add: 'Add',
  remove: 'Remove',
  moveUp: 'Move up',
  moveDown: 'Move down',
  addProperty: 'Add property',
  propertyName: 'Property name',
  value: 'Value',
  rename: 'Rename',
  empty: '—',
  invalidJson: 'Invalid JSON',
  noOptions: 'No options',
  loading: 'Loading…',
  chooseOption: 'Option',
  chooseType: 'Type',
  file: (name, size) => `${name ?? 'File'} (${size} bytes)`,
};

/** Engine options that apply to every form in the injector. Per-form options override them. */
export type JsfGlobalOptions = Pick<FormOptions, 'optionsProviders' | 'functions' | 'messages' | 'assertFormats' | 'loadSchema' | 'defaultDialect'>;

export interface JsfConfig {
  renderers: JsfRenderer[];
  options: JsfGlobalOptions;
  texts: JsfTexts;
  /** Component rendering the `oneOf` / `anyOf` / multi-type picker of a node. */
  variantPicker?: Type<unknown>;
}

export const JSF_CONFIG = new InjectionToken<JsfConfig>('JSF_CONFIG');

export interface JsfFeature {
  apply(config: JsfConfig): void;
}

/** Adds renderers. Later registrations win ties, so they can override built-in ones. */
export function withRenderers(...renderers: (JsfRenderer | JsfRenderer[])[]): JsfFeature {
  return {
    apply: (config) => {
      for (const renderer of renderers.flat()) {
        config.renderers = config.renderers.filter((r) => r.name !== renderer.name);
        config.renderers.push(renderer);
      }
    },
  };
}

/** Engine options for all forms: options providers, compute functions, messages, schema loading. */
export function withOptions(options: JsfGlobalOptions): JsfFeature {
  return {
    apply: (config) => {
      config.options = {
        ...config.options,
        ...options,
        optionsProviders: { ...config.options.optionsProviders, ...options.optionsProviders },
        functions: { ...config.options.functions, ...options.functions },
        messages: { ...config.options.messages, ...options.messages },
      };
    },
  };
}

/** Overrides texts of the default renderers (e.g. for translation). */
export function withTexts(texts: Partial<JsfTexts>): JsfFeature {
  return { apply: (config) => (config.texts = { ...config.texts, ...texts }) };
}

/** Replaces the component that lets users pick a `oneOf` / `anyOf` option or a type. */
export function withVariantPicker(component: Type<unknown>): JsfFeature {
  return { apply: (config) => (config.variantPicker = component) };
}

/** Creates the configuration; used by {@link provideJsonSchemaForm} and by `JsonSchemaForm.features`. */
export function createConfig(base: JsfConfig | undefined, features: JsfFeature[]): JsfConfig {
  const config: JsfConfig = base
    ? { ...base, renderers: [...base.renderers], options: { ...base.options }, texts: { ...base.texts } }
    : { renderers: [], options: {}, texts: defaultTexts };
  for (const feature of features) feature.apply(config);
  return config;
}

/**
 * Configures json-schema-form, e.g.
 *
 * ```ts
 * provideJsonSchemaForm(
 *   withRenderers(htmlRenderers),
 *   withOptions({ optionsProviders: { http: httpOptions() } }),
 * )
 * ```
 *
 * The unstyled HTML renderers are always registered first. Renderers added with `withRenderers`
 * replace one of the same name, or win where their tester ranks higher (on ties, the later one wins).
 */
export function provideJsonSchemaForm(...features: JsfFeature[]): EnvironmentProviders {
  return makeEnvironmentProviders([jsfConfigProvider(features)]);
}

/** Like {@link provideJsonSchemaForm}, as a plain provider for component-level `providers`. */
export function jsfConfigProvider(features: JsfFeature[]): Provider {
  return { provide: JSF_CONFIG, useFactory: () => createConfig(undefined, features) };
}

// --------------------------------------------------------------------------------------------
// Tester helpers
// --------------------------------------------------------------------------------------------

export type Predicate = (node: FormNode) => boolean;

export const rankWith =
  (rank: number, predicate: Predicate) =>
  (node: FormNode): number =>
    predicate(node) ? rank : -1;

export const isKind =
  (...kinds: FormNode['kind'][]): Predicate =>
  (node) =>
    kinds.includes(node.kind);

export const hasWidget =
  (...widgets: string[]): Predicate =>
  (node) =>
    !!node.ui.widget && widgets.includes(node.ui.widget);

export const hasFormat =
  (...formats: string[]): Predicate =>
  (node) =>
    !!node.constraints.format && formats.includes(node.constraints.format);

export const hasDynamicOptions: Predicate = (node) => !!node.ui.options;

export const and =
  (...predicates: Predicate[]): Predicate =>
  (node) =>
    predicates.every((p) => p(node));

export const or =
  (...predicates: Predicate[]): Predicate =>
  (node) =>
    predicates.some((p) => p(node));

export const not =
  (predicate: Predicate): Predicate =>
  (node) =>
    !predicate(node);

/** Conventional ranks: by kind < by format / options < by widget < custom. */
export const RANK = { kind: 1, format: 2, options: 3, widget: 5, custom: 10 } as const;
