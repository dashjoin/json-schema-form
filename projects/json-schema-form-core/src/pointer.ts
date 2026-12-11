/** JSON Pointer (RFC 6901) and Relative JSON Pointer helpers. Values are treated immutably. */

export function escapeSegment(segment: string | number): string {
  return String(segment).replace(/~/g, '~0').replace(/\//g, '~1');
}

export function unescapeSegment(segment: string): string {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~');
}

export function parsePointer(pointer: string): string[] {
  if (pointer === '' || pointer === '#') return [];
  if (pointer.startsWith('#')) pointer = decodeURIComponent(pointer.slice(1));
  if (!pointer.startsWith('/')) throw new Error(`Invalid JSON Pointer: ${pointer}`);
  return pointer.slice(1).split('/').map(unescapeSegment);
}

export function compilePointer(segments: (string | number)[]): string {
  return segments.map((s) => '/' + escapeSegment(s)).join('');
}

export function appendPointer(pointer: string, ...segments: (string | number)[]): string {
  return pointer + compilePointer(segments);
}

export function parentPointer(pointer: string): string {
  return pointer.slice(0, pointer.lastIndexOf('/'));
}

export function getIn(value: unknown, pointer: string | string[]): unknown {
  const segments = typeof pointer === 'string' ? parsePointer(pointer) : pointer;
  let current: unknown = value;
  for (const segment of segments) {
    if (Array.isArray(current)) current = current[Number(segment)];
    else if (isObject(current)) current = Object.prototype.hasOwnProperty.call(current, segment) ? current[segment] : undefined;
    else return undefined;
  }
  return current;
}

/**
 * Returns a copy of `root` with the value at `pointer` replaced. Setting `undefined` removes an
 * object property (array items become `null`). Missing containers are created.
 */
export function setIn(root: unknown, pointer: string | string[], value: unknown): unknown {
  const segments = typeof pointer === 'string' ? parsePointer(pointer) : pointer;
  if (segments.length === 0) return value;
  const [head, ...rest] = segments;
  const child = getIn(root, [head]);
  const next = rest.length ? setIn(child, rest, value) : value;
  if (Array.isArray(root)) {
    const copy = root.slice();
    copy[Number(head)] = next === undefined ? null : next;
    return copy;
  }
  const copy: Record<string, unknown> = isObject(root) ? { ...root } : {};
  if (next === undefined) delete copy[head];
  else Object.defineProperty(copy, head, { value: next, enumerable: true, writable: true, configurable: true });
  return copy;
}

/** Removes the value at `pointer`: deletes object properties, splices array items. */
export function removeIn(root: unknown, pointer: string): unknown {
  const segments = parsePointer(pointer);
  if (!segments.length) return undefined;
  const parentSegments = segments.slice(0, -1);
  const key = segments[segments.length - 1];
  const parent = getIn(root, parentSegments);
  if (Array.isArray(parent)) {
    const copy = parent.slice();
    copy.splice(Number(key), 1);
    return setIn(root, parentSegments, copy);
  }
  if (isObject(parent)) {
    const copy = { ...parent };
    delete copy[key];
    return setIn(root, parentSegments, copy);
  }
  return root;
}

/**
 * Resolves a JSON Pointer (`/a/b`) or a Relative JSON Pointer (`1/b`, `0`) against `base`
 * and returns the absolute JSON Pointer. Index manipulation (`0+1`) and `#` are not supported.
 */
export function resolvePointer(pointer: string, base: string): string {
  if (pointer === '' || pointer.startsWith('/')) return pointer;
  const match = /^(\d+)(.*)$/.exec(pointer);
  if (!match) throw new Error(`Invalid (relative) JSON Pointer: ${pointer}`);
  let segments = parsePointer(base);
  const up = Number(match[1]);
  if (up > segments.length) throw new Error(`Relative JSON Pointer ${pointer} leaves the document`);
  segments = segments.slice(0, segments.length - up);
  return compilePointer(segments) + match[2];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

export function isObject(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  if (isObject(a) && isObject(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

export function jsonTypeOf(value: unknown): 'null' | 'boolean' | 'object' | 'array' | 'number' | 'integer' | 'string' | undefined {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  switch (typeof value) {
    case 'boolean':
      return 'boolean';
    case 'string':
      return 'string';
    case 'number':
      return Number.isInteger(value) ? 'integer' : 'number';
    case 'object':
      return 'object';
    default:
      return undefined;
  }
}
