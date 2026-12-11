import { signal } from '@angular/core';
import type { JsonSchema, UiSchema } from '@dashjoin/json-schema-form';

export interface PlaygroundState {
  schema: JsonSchema;
  uiSchema?: UiSchema;
  value?: unknown;
}

type Editor = 'schema' | 'ui';

/**
 * Editable schema and UI schema. Text is parsed shortly after typing stops; while it is not valid
 * JSON, the form keeps the last valid version and the editor shows the parse error.
 */
export class Playground {
  readonly schemaText = signal('');
  readonly uiText = signal('');
  readonly schema = signal<JsonSchema>(true);
  readonly uiSchema = signal<UiSchema | undefined>(undefined);
  readonly schemaError = signal<string | undefined>(undefined);
  readonly uiError = signal<string | undefined>(undefined);
  private readonly timers: Partial<Record<Editor, ReturnType<typeof setTimeout>>> = {};

  load(state: PlaygroundState): void {
    this.schemaText.set(JSON.stringify(state.schema, null, 2));
    this.uiText.set(JSON.stringify(state.uiSchema ?? {}, null, 2));
    this.parse('schema');
    this.parse('ui');
  }

  edit(editor: Editor, text: string): void {
    (editor === 'schema' ? this.schemaText : this.uiText).set(text);
    clearTimeout(this.timers[editor]);
    this.timers[editor] = setTimeout(() => this.parse(editor), 400);
  }

  private parse(editor: Editor): void {
    const text = (editor === 'schema' ? this.schemaText : this.uiText)().trim();
    const error = editor === 'schema' ? this.schemaError : this.uiError;
    try {
      const parsed = text ? JSON.parse(text) : editor === 'schema' ? true : {};
      if (editor === 'schema') {
        if (typeof parsed !== 'boolean' && (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))) {
          throw new Error('A JSON Schema must be an object or a boolean');
        }
        this.schema.set(parsed);
      } else {
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('The UI schema must be an object');
        this.uiSchema.set(parsed);
      }
      error.set(undefined);
    } catch (e) {
      error.set((e as Error).message);
    }
  }
}

/** Tab inserts two spaces instead of leaving the editor. */
export function indentOnTab(event: KeyboardEvent): void {
  if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  const area = event.target as HTMLTextAreaElement;
  area.setRangeText('  ', area.selectionStart, area.selectionEnd, 'end');
  area.dispatchEvent(new Event('input'));
}

const HASH = '#playground=';

/** Shareable link: the state is base64url-encoded into the URL fragment, so it never reaches a server. */
export function shareLink(state: PlaygroundState): string {
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  let binary = '';
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return location.origin + location.pathname + HASH + encoded;
}

export function stateFromLink(hash: string): PlaygroundState | undefined {
  if (!hash.startsWith(HASH)) return undefined;
  try {
    const binary = atob(hash.slice(HASH.length).replace(/-/g, '+').replace(/_/g, '/'));
    const state = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
    return state && typeof state === 'object' && 'schema' in state ? state : undefined;
  } catch {
    return undefined;
  }
}
