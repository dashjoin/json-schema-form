import { Injectable, signal, type Type } from '@angular/core';
import type { FormEngine, FormNode, JsonType } from '@dashjoin/json-schema-form-core';
import type { JsfConfig } from './config';

let forms = 0;

/** Per-form state shared by all renderers of one `<jsf-form>`. Inject it in custom renderers. */
@Injectable()
export class JsfFormContext {
  readonly engine = signal<FormEngine | undefined>(undefined);
  readonly root = signal<FormNode | undefined>(undefined);
  /** Pointers of fields the user has left (blurred) at least once. */
  readonly touched = signal<ReadonlySet<string>>(new Set());
  /** Set by `JsonSchemaForm.submit()`: show all errors. */
  readonly submitted = signal(false);
  readonly config = signal<JsfConfig | undefined>(undefined);
  private readonly prefix = `jsf${++forms}`;

  /** A DOM id for a node (plus an optional suffix such as `help` or `errors`). */
  id(pointer: string, suffix?: string): string {
    const safe = pointer.replace(/[^A-Za-z0-9_-]/g, (c) => (c === '/' ? '-' : '_' + c.charCodeAt(0).toString(16)));
    return this.prefix + safe + (suffix ? '--' + suffix : '');
  }

  /** Whether to show validation errors of a node: after it (or a descendant) was touched, or after submit. */
  showErrors(node: FormNode): boolean {
    if (this.submitted()) return true;
    const touched = this.touched();
    if (touched.has(node.pointer)) return true;
    if (!node.children) return false;
    const prefix = node.pointer + '/';
    for (const pointer of touched) if (pointer.startsWith(prefix)) return true;
    return false;
  }

  touch(pointer: string): void {
    if (this.touched().has(pointer)) return;
    this.touched.update((set) => new Set(set).add(pointer));
  }

  update(pointer: string, value: unknown): void {
    this.engine()?.update(pointer, value);
  }

  addItem(pointer: string, value?: unknown): void {
    this.engine()?.addItem(pointer, value);
  }

  remove(pointer: string): void {
    this.engine()?.remove(pointer);
  }

  move(pointer: string, from: number, to: number): void {
    this.engine()?.move(pointer, from, to);
  }

  addProperty(pointer: string, name: string): string | undefined {
    return this.engine()?.addProperty(pointer, name);
  }

  renameProperty(pointer: string, from: string, to: string): string | undefined {
    return this.engine()?.renameProperty(pointer, from, to);
  }

  selectVariant(pointer: string, groupId: string, index: number): void {
    this.engine()?.selectVariant(pointer, groupId, index);
  }

  selectType(pointer: string, type: JsonType): void {
    this.engine()?.selectType(pointer, type);
  }

  /** The component that renders `node` (highest tester rank, later registrations win ties). */
  rendererFor(node: FormNode): Type<unknown> | undefined {
    let best: Type<unknown> | undefined;
    let bestRank = -1;
    for (const renderer of this.config()?.renderers ?? []) {
      const rank = renderer.tester(node);
      if (rank >= 0 && rank >= bestRank) {
        best = renderer.component;
        bestRank = rank;
      }
    }
    return best;
  }
}
