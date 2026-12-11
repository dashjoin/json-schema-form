import { and, hasFormat, hasWidget, htmlRenderers, isKind, not, or, rankWith, withRenderers, withVariantPicker, type JsfFeature, type JsfRenderer } from '@dashjoin/json-schema-form';
import { MatAutocompleteRenderer, MatCheckboxesRenderer, MatChipsRenderer, MatRadioRenderer, MatSelectRenderer } from './choices';
import { MatArray, MatObject, MatVariantPicker } from './containers';
import { MatBoolean, MatDateInput, MatNumberInput, MatStringInput, MatTextarea } from './inputs';

export * from './choices';
export * from './containers';
export * from './inputs';

/**
 * Ranks are one above the corresponding HTML renderers so that, registered after them, Material
 * wins; renderers not covered here (file, JSON, null, …) fall back to the HTML ones.
 */
export const materialRenderers: JsfRenderer[] = [
  { name: 'mat-string', tester: rankWith(1.5, isKind('string')), component: MatStringInput },
  { name: 'mat-number', tester: rankWith(1.5, isKind('number', 'integer')), component: MatNumberInput },
  { name: 'mat-boolean', tester: rankWith(1.5, isKind('boolean')), component: MatBoolean },
  { name: 'mat-enum', tester: rankWith(1.5, isKind('enum')), component: MatSelectRenderer },
  { name: 'mat-object', tester: rankWith(1.5, isKind('object')), component: MatObject },
  { name: 'mat-array', tester: rankWith(1.5, isKind('array')), component: MatArray },
  { name: 'mat-date', tester: rankWith(2.5, and(isKind('string'), hasFormat('date'), not(hasWidget('text')))), component: MatDateInput },
  { name: 'mat-multi-select', tester: rankWith(2.5, and(isKind('array'), (node) => !!node.itemOptions)), component: MatSelectRenderer },
  { name: 'mat-dynamic-options', tester: rankWith(3.5, and((node) => !!node.ui.options, isKind('string', 'number', 'integer', 'enum'))), component: MatAutocompleteRenderer },
  { name: 'mat-dynamic-multi', tester: rankWith(3.5, and((node) => !!node.ui.options, isKind('array'))), component: MatChipsRenderer },
  { name: 'mat-textarea', tester: rankWith(5.5, and(hasWidget('textarea'), isKind('string'))), component: MatTextarea },
  { name: 'mat-select', tester: rankWith(5.5, and(hasWidget('select'), not(isKind('object')))), component: MatSelectRenderer },
  { name: 'mat-radio', tester: rankWith(5.5, hasWidget('radio')), component: MatRadioRenderer },
  { name: 'mat-checkboxes', tester: rankWith(5.5, and(hasWidget('checkboxes'), isKind('array'))), component: MatCheckboxesRenderer },
  { name: 'mat-chips', tester: rankWith(5.5, and(hasWidget('chips'), isKind('array'))), component: MatChipsRenderer },
  { name: 'mat-autocomplete', tester: rankWith(5.5, and(or(hasWidget('autocomplete')), isKind('string', 'number', 'integer', 'enum'))), component: MatAutocompleteRenderer },
];

/** Angular Material look: `provideJsonSchemaForm(withMaterial())`. Includes the HTML renderers as fallback. */
export function withMaterial(): JsfFeature {
  const renderers = withRenderers(htmlRenderers, materialRenderers);
  const picker = withVariantPicker(MatVariantPicker);
  return {
    apply(config) {
      renderers.apply(config);
      picker.apply(config);
    },
  };
}
