import { and, hasDynamicOptions, hasWidget, isKind, not, or, rankWith, RANK, type JsfRenderer } from '../config';
import { JsfAutocomplete, JsfCheckboxes, JsfRadio, JsfSelect } from './choices';
import { JsfArray, JsfObject } from './containers';
import { JsfCheckbox, JsfFileInput, JsfJsonEditor, JsfNever, JsfNull, JsfNumberInput, JsfStringInput, JsfTextarea } from './inputs';

export * from './choices';
export * from './containers';
export * from './inputs';

const isFile = or(hasWidget('file'), (node) => node.kind === 'string' && (!!node.constraints.contentEncoding || (!!node.constraints.contentMediaType && !node.constraints.contentMediaType.startsWith('text/'))));

/** Unstyled renderers using plain, accessible HTML. Style them via the `jsf-*` classes and `data-*` attributes. */
export const htmlRenderers: JsfRenderer[] = [
  { name: 'string', tester: rankWith(RANK.kind, isKind('string')), component: JsfStringInput },
  { name: 'number', tester: rankWith(RANK.kind, isKind('number', 'integer')), component: JsfNumberInput },
  { name: 'boolean', tester: rankWith(RANK.kind, isKind('boolean')), component: JsfCheckbox },
  { name: 'null', tester: rankWith(RANK.kind, isKind('null')), component: JsfNull },
  { name: 'never', tester: rankWith(RANK.kind, isKind('never')), component: JsfNever },
  { name: 'any', tester: rankWith(RANK.kind, isKind('any')), component: JsfJsonEditor },
  { name: 'object', tester: rankWith(RANK.kind, isKind('object')), component: JsfObject },
  { name: 'array', tester: rankWith(RANK.kind, isKind('array')), component: JsfArray },
  { name: 'enum', tester: rankWith(RANK.kind, isKind('enum')), component: JsfSelect },
  { name: 'multi-select', tester: rankWith(RANK.format, and(isKind('array'), (node) => !!node.itemOptions)), component: JsfCheckboxes },
  { name: 'file', tester: rankWith(RANK.format, isFile), component: JsfFileInput },
  { name: 'dynamic-options', tester: rankWith(RANK.options, and(hasDynamicOptions, isKind('string', 'number', 'integer', 'enum'))), component: JsfAutocomplete },
  { name: 'dynamic-multi-select', tester: rankWith(RANK.options, and(hasDynamicOptions, isKind('array'))), component: JsfCheckboxes },
  { name: 'textarea', tester: rankWith(RANK.widget, and(hasWidget('textarea'), isKind('string'))), component: JsfTextarea },
  { name: 'select', tester: rankWith(RANK.widget, and(hasWidget('select'), not(isKind('array', 'object')))), component: JsfSelect },
  { name: 'radio', tester: rankWith(RANK.widget, hasWidget('radio')), component: JsfRadio },
  { name: 'checkboxes', tester: rankWith(RANK.widget, and(hasWidget('checkboxes', 'chips'), isKind('array'))), component: JsfCheckboxes },
  { name: 'autocomplete', tester: rankWith(RANK.widget, and(hasWidget('autocomplete'), isKind('string', 'number', 'integer', 'enum'))), component: JsfAutocomplete },
  { name: 'json', tester: rankWith(RANK.widget, hasWidget('json')), component: JsfJsonEditor },
];
