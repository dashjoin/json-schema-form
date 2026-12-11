import { parsePointer } from './pointer.js';
import type { UiOptions, UiSchema } from './types.js';

interface CompiledEntry {
  segments: string[];
  specificity: number;
  options: UiOptions;
}

/** Matches instance locations against the patterns of a {@link UiSchema}. */
export class UiMatcher {
  private readonly entries: CompiledEntry[];

  constructor(uiSchema: UiSchema = {}) {
    this.entries = Object.entries(uiSchema)
      .map(([pattern, options]) => {
        const segments = pattern === '/' ? [] : parsePointer(pattern);
        return { segments, specificity: segments.filter((s) => s !== '*').length, options };
      })
      .sort((a, b) => a.specificity - b.specificity);
  }

  /** Merged options of all patterns matching `pointer`; more specific patterns win. */
  match(pointer: string): UiOptions {
    const segments = parsePointer(pointer);
    const result: UiOptions = {};
    for (const entry of this.entries) {
      if (entry.segments.length === segments.length && entry.segments.every((s, i) => s === '*' || s === segments[i])) {
        Object.assign(result, entry.options);
      }
    }
    return result;
  }
}
