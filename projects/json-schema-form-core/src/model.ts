import {
  acceptsAdditional,
  applicable,
  declaredProperties,
  effective,
  itemSchemas,
  propertySchemas,
  type ApplyContext,
  type Effective,
} from './applicable.js';
import type { Located } from './registry.js';
import { appendPointer, isObject, jsonTypeOf } from './pointer.js';
import type { UiMatcher } from './ui.js';
import type { FormNode, Json, JsonType, NodeKind, Option, SchemaObject, TypeChoice, UiOptions, VariantGroup } from './types.js';

export interface BuildContext extends ApplyContext {
  ui: UiMatcher;
  /** Explicit type picks for multi-type fields, by pointer. */
  typeSelections: Map<string, JsonType>;
  /** Filled while building: selected branch per `pointer|groupId` (used to filter errors). */
  selectedBranches: Map<string, number>;
  /** Filled while building: schemas per instance location. */
  locations: Map<string, Located[]>;
  /** Filled while building: nodes per instance location. */
  nodes: Map<string, FormNode>;
}

interface NodeInfo {
  key?: string | number;
  required: boolean;
  parentReadOnly: boolean;
  removable: boolean;
  additional?: boolean;
}

const MAX_DEPTH = 64;

export function buildNode(context: BuildContext, locations: Located[], value: unknown, pointer: string, info: NodeInfo, depth = 0): FormNode {
  context.locations.set(pointer, locations);
  const applied = applicable(context, locations, value, pointer);
  const eff = effective(context, applied, value);
  const ui: UiOptions = { ...eff.ui, ...context.ui.match(pointer) };
  const readOnly = info.parentReadOnly || eff.readOnly || ui.readOnly === true || (!!ui.compute && ui.readOnly !== false);

  const node: FormNode = {
    pointer,
    key: info.key,
    kind: 'any',
    value,
    label: ui.label === false ? undefined : (ui.label ?? eff.title ?? (typeof info.key === 'number' ? undefined : humanize(info.key))),
    description: ui.help ?? eff.description,
    examples: eff.examples,
    default: eff.default,
    constraints: eff.constraints,
    required: info.required,
    nullable: false,
    readOnly,
    writeOnly: eff.writeOnly,
    deprecated: eff.deprecated,
    ui,
    errors: [],
    invalid: false,
    removable: info.removable,
    additional: info.additional,
  };
  context.nodes.set(pointer, node);

  if (applied.variants.length) {
    node.variants = applied.variants.map((variant): VariantGroup => {
      context.selectedBranches.set(`${pointer}|${variant.id}`, variant.selected);
      return {
        id: variant.id,
        keyword: variant.keyword,
        selected: variant.selected,
        options: variant.branches.map((branch, index) => ({ index, ...branchLabel(context, branch, index) })),
      };
    });
  }

  const { kind, nullable, typeChoice } = decideKind(context, applied.never && !applied.parts.length, eff, value, pointer);
  node.kind = kind;
  node.nullable = nullable;
  if (typeChoice) node.typeChoice = typeChoice;

  if (eff.enum) {
    node.options = eff.enum.map((v) => optionFor(v, eff.enumLabels));
    node.optionsStrict = true;
  } else if (eff.examples?.length && (kind === 'string' || kind === 'number' || kind === 'integer')) {
    node.options = eff.examples.map((v) => optionFor(v));
    node.optionsStrict = false;
  }

  if (depth >= MAX_DEPTH) return node;

  if (kind === 'object') {
    const object = isObject(value) ? value : {};
    const declared = declaredProperties(applied.parts);
    const names = applyOrder([...declared, ...Object.keys(object).filter((k) => !declared.includes(k))], ui.order);
    node.children = [];
    for (const name of names) {
      const property = propertySchemas(context, applied.parts, name);
      const present = Object.prototype.hasOwnProperty.call(object, name);
      if (!present && (!property.allowed || property.locations.every((l) => l.schema === false))) continue;
      const required = eff.required.has(name);
      node.children.push(
        buildNode(
          context,
          property.locations,
          object[name],
          appendPointer(pointer, name),
          { key: name, required, parentReadOnly: readOnly, removable: !readOnly && (!property.declared || !required), additional: !property.declared },
          depth + 1,
        ),
      );
    }
    const count = Object.keys(object).length;
    node.canAdd = !readOnly && acceptsAdditional(applied.parts) && (eff.constraints.maxProperties === undefined || count < eff.constraints.maxProperties);
  } else if (kind === 'array') {
    const array = Array.isArray(value) ? value : [];
    const min = eff.constraints.minItems ?? 0;
    let tuple = false;
    node.children = array.map((item, index) => {
      const items = itemSchemas(context, applied.parts, index);
      tuple ||= items.tuple;
      return buildNode(
        context,
        items.locations,
        item,
        appendPointer(pointer, index),
        { key: index, required: true, parentReadOnly: readOnly, removable: !readOnly && array.length > min },
        depth + 1,
      );
    });
    const next = itemSchemas(context, applied.parts, array.length);
    const nextEff = effective(context, applicable(context, next.locations, undefined, appendPointer(pointer, array.length)), undefined);
    if (nextEff.enum?.every((v) => v === null || typeof v !== 'object')) node.itemOptions = nextEff.enum.map((v) => optionFor(v, nextEff.enumLabels));
    node.canAdd = !readOnly && next.allowed && (eff.constraints.maxItems === undefined || array.length < eff.constraints.maxItems);
    node.sortable = !readOnly && !tuple && !next.tuple;
  }
  return node;
}

function decideKind(
  context: BuildContext,
  never: boolean,
  eff: Effective,
  value: unknown,
  pointer: string,
): { kind: NodeKind; nullable: boolean; typeChoice?: TypeChoice } {
  if (never) return { kind: 'never', nullable: false };
  const types = eff.types;
  const nullable = !!types?.includes('null');
  if (eff.enum && eff.enum.every((v) => v === null || typeof v !== 'object')) return { kind: 'enum', nullable };
  if (!types) return { kind: eff.looksLike ?? 'any', nullable: false };
  const nonNull = types.filter((t) => t !== 'null');
  if (!nonNull.length) return { kind: 'null', nullable: true };
  if (nonNull.length === 1) return { kind: nonNull[0], nullable };
  const actual = jsonTypeOf(value);
  let selected: JsonType | undefined;
  if (actual && actual !== 'null') selected = nonNull.includes(actual) ? actual : actual === 'integer' && nonNull.includes('number') ? 'number' : undefined;
  selected ??= context.typeSelections.get(pointer);
  selected ??= nonNull[0];
  return { kind: selected, nullable, typeChoice: { types: nonNull, selected } };
}

function branchLabel(context: BuildContext, branch: Located, index: number): { label: string; description?: string } {
  const own = isObject(branch.schema) ? branch.schema : undefined;
  if (own?.['title']) return { label: own['title'], description: own['description'] };
  const parts = applicable(context, [branch], undefined, '').parts;
  for (const part of parts) {
    const s = part.schema as SchemaObject;
    if (typeof s['title'] === 'string') return { label: s['title'], description: s['description'] };
  }
  const ref = own?.['$ref'];
  if (typeof ref === 'string') return { label: humanize(decodeURIComponent(ref.slice(ref.lastIndexOf('/') + 1)))! };
  const type = own?.['type'];
  if (typeof type === 'string') return { label: humanize(type)! };
  return { label: `Option ${index + 1}` };
}

function optionFor(value: Json, labels?: Option[]): Option {
  const labelled = labels?.find((o) => o.value === value || JSON.stringify(o.value) === JSON.stringify(value));
  if (labelled) return labelled;
  return { value, label: value === null ? '—' : typeof value === 'string' ? value : JSON.stringify(value) };
}

function applyOrder(names: string[], order?: string[]): string[] {
  if (!order?.length) return names;
  const listed = order.filter((n) => n !== '*' && names.includes(n));
  const rest = names.filter((n) => !listed.includes(n));
  const star = order.indexOf('*');
  if (star < 0) return [...listed, ...rest];
  const before = order.slice(0, star).filter((n) => names.includes(n));
  const after = order.slice(star + 1).filter((n) => names.includes(n));
  return [...before, ...rest, ...after];
}

/** `firstName` / `first_name` → `First name` */
export function humanize(key: string | number | undefined): string | undefined {
  if (key === undefined) return undefined;
  if (typeof key === 'number') return `#${key + 1}`;
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Initial value for a schema: explicit defaults, consts, required containers. Undefined if nothing applies. */
export function defaultValue(context: ApplyContext, locations: Located[], pointer = '', depth = 0): unknown {
  if (depth > 8) return undefined;
  const applied = applicable(context, locations, undefined, pointer);
  const eff = effective(context, applied, undefined);
  if (eff.default !== undefined) return structuredClone(eff.default);
  if (eff.enum?.length === 1) return structuredClone(eff.enum[0]);
  const type = eff.types?.find((t) => t !== 'null') ?? eff.looksLike;
  if (type === 'object') {
    const result: Record<string, unknown> = {};
    for (const name of declaredProperties(applied.parts)) {
      const d = defaultValue(context, propertySchemas(context, applied.parts, name).locations, appendPointer(pointer, name), depth + 1);
      if (d === undefined) continue;
      const empty = (isObject(d) && !Object.keys(d).length) || (Array.isArray(d) && !d.length);
      if (eff.required.has(name) || !empty) result[name] = d;
    }
    return result;
  }
  if (type === 'array') {
    const min = eff.constraints.minItems ?? 0;
    return Array.from({ length: min }, (_, i) => emptyValue(context, itemSchemas(context, applied.parts, i).locations, appendPointer(pointer, i), depth + 1));
  }
  return undefined;
}

/** A value for a new array item / newly chosen option: the default, or an empty value of the right type. */
export function emptyValue(context: ApplyContext, locations: Located[], pointer = '', depth = 0): unknown {
  const d = defaultValue(context, locations, pointer, depth);
  if (d !== undefined) return d;
  const applied = applicable(context, locations, undefined, pointer);
  const eff = effective(context, applied, undefined);
  if (eff.enum?.length) return structuredClone(eff.enum[0]);
  return emptyOfType(eff.types?.find((t) => t !== 'null') ?? eff.looksLike, eff);
}

export function emptyOfType(type: JsonType | undefined, eff?: Effective): unknown {
  switch (type) {
    case 'string':
      return '';
    case 'number':
    case 'integer':
      return Math.max(0, eff?.constraints.minimum ?? 0);
    case 'boolean':
      return false;
    case 'object':
      return {};
    case 'array':
      return [];
    default:
      return null;
  }
}
