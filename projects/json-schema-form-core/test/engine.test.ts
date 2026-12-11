import { describe, expect, it } from 'vitest';
import { FormEngine, staticOptions, type FormNode } from '../src/index.js';

const child = (node: FormNode, key: string | number) => node.children!.find((c) => c.key === key)!;

describe('basic model', () => {
  it('derives fields, labels, constraints and defaults', async () => {
    const engine = await FormEngine.create({
      type: 'object',
      required: ['firstName'],
      properties: {
        firstName: { type: 'string', minLength: 2 },
        age: { type: 'integer', minimum: 0, default: 18 },
        newsletter: { type: 'boolean', title: 'Subscribe' },
      },
    });
    expect(engine.value).toEqual({ age: 18 });
    const root = engine.root;
    expect(root.kind).toBe('object');
    expect(root.children!.map((c) => c.key)).toEqual(['firstName', 'age', 'newsletter']);
    expect(child(root, 'firstName')).toMatchObject({ kind: 'string', label: 'First name', required: true, constraints: { minLength: 2 } });
    expect(child(root, 'newsletter').label).toBe('Subscribe');
    expect(child(root, 'firstName').errors.map((e) => e.keyword)).toEqual(['required']);
    expect(engine.valid).toBe(false);

    engine.update('/firstName', 'A');
    expect(engine.node('/firstName')!.errors[0].message).toBe('Must be at least 2 characters');
    engine.update('/firstName', 'Ann');
    expect(engine.valid).toBe(true);
  });

  it('notifies subscribers', async () => {
    const engine = await FormEngine.create({ type: 'string' }, { value: 'a' });
    const seen: unknown[] = [];
    engine.subscribe((e) => seen.push(e.value));
    engine.update('', 'b');
    expect(seen).toEqual(['b']);
  });
});

describe('references', () => {
  it('resolves $ref, $defs, anchors and draft-07 definitions', async () => {
    const engine = await FormEngine.create({
      $defs: { name: { type: 'string', title: 'Name' }, addr: { $anchor: 'address', type: 'object', properties: { city: { type: 'string' } } } },
      properties: { n: { $ref: '#/$defs/name', maxLength: 3 }, a: { $ref: '#address' } },
    });
    expect(engine.node('/n')).toMatchObject({ kind: 'string', label: 'Name', constraints: { maxLength: 3 } });
    expect(engine.node('/a')!.kind).toBe('object');

    const legacy = await FormEngine.create({
      $schema: 'http://json-schema.org/draft-07/schema#',
      definitions: { x: { type: 'string' } },
      properties: { q: { $ref: '#/definitions/x', minLength: 4 } },
    });
    // siblings of $ref are ignored in draft-07
    expect(legacy.node('/q')!.constraints.minLength).toBeUndefined();
    legacy.update('/q', 'a');
    expect(legacy.valid).toBe(true);
  });

  it('loads external documents through loadSchema', async () => {
    const loaded: string[] = [];
    const engine = await FormEngine.create(
      { properties: { c: { $ref: 'common.json#/$defs/color' } } },
      {
        baseUri: 'https://example.com/schemas/main.json',
        loadSchema: async (uri) => {
          loaded.push(uri);
          return { $defs: { color: { enum: ['red', 'green'] } } };
        },
      },
    );
    expect(loaded).toEqual(['https://example.com/schemas/common.json']);
    expect(engine.node('/c')!.options!.map((o) => o.value)).toEqual(['red', 'green']);
  });

  it('handles recursive schemas', async () => {
    const engine = await FormEngine.create(
      { $defs: { node: { type: 'object', properties: { name: { type: 'string' }, children: { type: 'array', items: { $ref: '#/$defs/node' } } } } }, $ref: '#/$defs/node' },
      { value: { name: 'a', children: [{ name: 'b', children: [] }] } },
    );
    expect(engine.node('/children/0/name')!.value).toBe('b');
    engine.addItem('/children/0/children');
    expect(engine.value).toEqual({ name: 'a', children: [{ name: 'b', children: [{}] }] });
  });

  it('validates $dynamicRef exactly', async () => {
    const engine = await FormEngine.create(
      {
        $id: 'https://example.com/strict-tree',
        $dynamicAnchor: 'node',
        $ref: 'tree',
        unevaluatedProperties: false,
        $defs: {
          tree: {
            $id: 'tree',
            $dynamicAnchor: 'node',
            type: 'object',
            properties: { data: true, children: { type: 'array', items: { $dynamicRef: '#node' } } },
          },
        },
      },
      { value: { children: [{ daat: 1 }] } },
    );
    expect(engine.valid).toBe(false);
    engine.setValue({ children: [{ data: 1 }] });
    expect(engine.valid).toBe(true);
  });
});

describe('conditionals and variants', () => {
  it('applies if / then / else to the current value', async () => {
    const engine = await FormEngine.create(
      {
        type: 'object',
        properties: { country: { enum: ['US', 'DE'] } },
        if: { properties: { country: { const: 'US' } } },
        then: { properties: { zip: { type: 'string', pattern: '^\\d{5}$' } }, required: ['zip'] },
        else: { properties: { plz: { type: 'string' } } },
      },
      { value: { country: 'US' } },
    );
    expect(engine.root.children!.map((c) => c.key)).toEqual(['country', 'zip']);
    expect(engine.node('/zip')!.required).toBe(true);
    engine.update('/country', 'DE');
    expect(engine.root.children!.map((c) => c.key)).toEqual(['country', 'plz']);
  });

  it('applies dependentSchemas and dependentRequired', async () => {
    const engine = await FormEngine.create(
      {
        properties: { card: { type: 'string' } },
        dependentRequired: { card: ['billing'] },
        dependentSchemas: { card: { properties: { billing: { type: 'string' } } } },
      },
      { value: {} },
    );
    expect(engine.root.children!.map((c) => c.key)).toEqual(['card']);
    engine.update('/card', '4111');
    expect(engine.node('/billing')).toMatchObject({ required: true, errors: [{ keyword: 'required' }] });
  });

  it('turns oneOf into selectable variants and only reports errors of the selected one', async () => {
    const engine = await FormEngine.create(
      {
        type: 'object',
        properties: {
          payment: {
            oneOf: [
              { title: 'Card', type: 'object', properties: { kind: { const: 'card' }, number: { type: 'string', minLength: 12 } }, required: ['kind', 'number'] },
              { title: 'Invoice', type: 'object', properties: { kind: { const: 'invoice' }, email: { type: 'string' } }, required: ['kind', 'email'] },
            ],
          },
        },
      },
      { value: { payment: { kind: 'invoice', email: 'x@y.z' } } },
    );
    const payment = engine.node('/payment')!;
    expect(payment.variants![0].options.map((o) => o.label)).toEqual(['Card', 'Invoice']);
    expect(payment.variants![0].selected).toBe(1);
    expect(engine.valid).toBe(true);

    engine.selectVariant('/payment', payment.variants![0].id, 0);
    expect(engine.value).toEqual({ payment: { kind: 'card' } });
    expect(engine.node('/payment')!.variants![0].selected).toBe(0);
    expect(engine.errors.map((e) => [e.pointer, e.keyword])).toEqual([['/payment/number', 'required']]);
  });

  it('renders oneOf of consts as a labelled enum', async () => {
    const engine = await FormEngine.create({
      oneOf: [
        { const: 'de', title: 'Germany' },
        { const: 'fr', title: 'France' },
      ],
    });
    expect(engine.root.kind).toBe('enum');
    expect(engine.root.options).toEqual([
      { value: 'de', label: 'Germany', description: undefined, disabled: false },
      { value: 'fr', label: 'France', description: undefined, disabled: false },
    ]);
    expect(engine.root.variants).toBeUndefined();
  });

  it('offers a type choice for multi-type fields and treats null as nullable', async () => {
    const engine = await FormEngine.create({ properties: { a: { type: ['string', 'number'] }, b: { type: ['integer', 'null'] } } }, { value: { a: 3 } });
    expect(engine.node('/a')).toMatchObject({ kind: 'number', typeChoice: { types: ['string', 'number'], selected: 'number' } });
    expect(engine.node('/b')).toMatchObject({ kind: 'integer', nullable: true });
    engine.selectType('/a', 'string');
    expect(engine.value).toEqual({ a: '' });
    expect(engine.node('/a')!.kind).toBe('string');
  });
});

describe('objects and arrays', () => {
  it('handles additional / pattern properties', async () => {
    const engine = await FormEngine.create(
      { type: 'object', properties: { id: { type: 'string' } }, patternProperties: { '^x-': { type: 'number' } }, additionalProperties: false },
      { value: { id: 'a', 'x-size': 3 } },
    );
    expect(engine.node('/x-size')).toMatchObject({ kind: 'number', additional: true, removable: true });
    expect(engine.root.canAdd).toBe(true);
    expect(engine.addProperty('', 'other')).toBe('Property is not allowed');
    expect(engine.addProperty('', 'x-weight')).toBeUndefined();
    expect(engine.value).toEqual({ id: 'a', 'x-size': 3, 'x-weight': 0 });
    expect(engine.renameProperty('', 'x-weight', 'x-mass')).toBeUndefined();
    expect(Object.keys(engine.value as object)).toEqual(['id', 'x-size', 'x-mass']);
  });

  it('does not offer to add properties to closed-world objects by default', async () => {
    const engine = await FormEngine.create({ type: 'object', properties: { a: { type: 'string' } } });
    expect(engine.root.canAdd).toBe(false);
    const map = await FormEngine.create({ type: 'object', additionalProperties: { type: 'string' } });
    expect(map.root.canAdd).toBe(true);
  });

  it('adds, moves and removes items within minItems / maxItems', async () => {
    const engine = await FormEngine.create({ type: 'array', items: { type: 'string', default: 'x' }, minItems: 1, maxItems: 3 });
    expect(engine.value).toEqual(['x']);
    expect(engine.root.children![0].removable).toBe(false);
    engine.addItem('', 'y');
    engine.addItem('');
    expect(engine.value).toEqual(['x', 'y', 'x']);
    expect(engine.root.canAdd).toBe(false);
    engine.move('', 1, 0);
    expect(engine.value).toEqual(['y', 'x', 'x']);
    engine.remove('/2');
    expect(engine.value).toEqual(['y', 'x']);
  });

  it('supports tuples via prefixItems and legacy items arrays', async () => {
    const engine = await FormEngine.create({ type: 'array', prefixItems: [{ type: 'number' }, { type: 'string' }], items: false }, { value: [1, 'a'] });
    expect(engine.root.children!.map((c) => c.kind)).toEqual(['number', 'string']);
    expect(engine.root.canAdd).toBe(false);
    expect(engine.root.sortable).toBe(false);
    const legacy = await FormEngine.create({ $schema: 'http://json-schema.org/draft-07/schema#', type: 'array', items: [{ type: 'boolean' }], additionalItems: { type: 'integer' } }, { value: [true, 2] });
    expect(legacy.root.children!.map((c) => c.kind)).toEqual(['boolean', 'integer']);
  });

  it('reports errors from keywords without UI (contains, not, uniqueItems) on the container', async () => {
    const engine = await FormEngine.create({ type: 'array', items: { type: 'integer' }, contains: { const: 42 }, uniqueItems: true }, { value: [1, 1] });
    expect(engine.root.errors.map((e) => e.keyword).sort()).toEqual(['contains', 'uniqueItems']);
    const not = await FormEngine.create({ type: 'string', not: { const: 'admin' } }, { value: 'admin' });
    expect(not.root.errors.map((e) => e.keyword)).toEqual(['not']);
  });
});

describe('formats and dialects', () => {
  it('asserts formats by default and can be switched off', async () => {
    const strict = await FormEngine.create({ type: 'string', format: 'email' }, { value: 'nope' });
    expect(strict.root.errors.map((e) => e.message)).toEqual(['Must be a valid email']);
    const lax = await FormEngine.create({ type: 'string', format: 'email' }, { value: 'nope', assertFormats: false });
    expect(lax.valid).toBe(true);
  });

  it('supports draft-04 boolean exclusiveMaximum', async () => {
    const engine = await FormEngine.create({ $schema: 'http://json-schema.org/draft-04/schema#', type: 'number', maximum: 5, exclusiveMaximum: true }, { value: 5 });
    expect(engine.root.constraints).toMatchObject({ exclusiveMaximum: 5 });
    expect(engine.valid).toBe(false);
  });

  it('readOnly propagates, messages can be overridden', async () => {
    const engine = await FormEngine.create(
      { type: 'object', readOnly: true, properties: { a: { type: 'string', minLength: 3 } } },
      { value: { a: 'x' }, messages: { minLength: ({ params }) => `min ${params}` } },
    );
    expect(engine.node('/a')).toMatchObject({ readOnly: true, errors: [{ message: 'min 3' }] });
  });
});

describe('ui schema', () => {
  it('merges x-ui and ui schema patterns, honors order', async () => {
    const engine = await FormEngine.create(
      {
        type: 'object',
        properties: {
          a: { type: 'string' },
          b: { type: 'string', 'x-ui': { widget: 'textarea', placeholder: 'from schema' } },
          list: { type: 'array', items: { type: 'object', properties: { x: { type: 'string' } } } },
        },
      },
      {
        value: { list: [{ x: '1' }, { x: '2' }] },
        uiSchema: { '': { order: ['list', '*'] }, '/b': { placeholder: 'from ui schema' }, '/list/*/x': { widget: 'password' }, '/list/1/x': { label: 'Second' } },
      },
    );
    expect(engine.root.children!.map((c) => c.key)).toEqual(['list', 'a', 'b']);
    expect(engine.node('/b')!.ui).toEqual({ widget: 'textarea', placeholder: 'from ui schema' });
    expect(engine.node('/list/0/x')!.ui.widget).toBe('password');
    expect(engine.node('/list/1/x')).toMatchObject({ label: 'Second', ui: { widget: 'password', label: 'Second' } });
  });

  it('computes values with registered functions', async () => {
    const engine = await FormEngine.create(
      { type: 'object', properties: { price: { type: 'number' }, qty: { type: 'integer' }, total: { type: 'number' } } },
      {
        value: { price: 2, qty: 3 },
        uiSchema: { '/total': { compute: 'total' } },
        functions: { total: ({ get }) => Number(get('1/price') ?? 0) * Number(get('1/qty') ?? 0) },
      },
    );
    expect(engine.value).toEqual({ price: 2, qty: 3, total: 6 });
    expect(engine.node('/total')!.readOnly).toBe(true);
    engine.update('/qty', 5);
    expect((engine.value as { total: number }).total).toBe(10);
  });

  it('loads options from providers with dependencies and caching', async () => {
    const calls: unknown[] = [];
    const engine = await FormEngine.create(
      { type: 'object', properties: { country: { type: 'string' }, city: { type: 'string' } } },
      {
        value: { country: 'de' },
        uiSchema: { '/city': { widget: 'autocomplete', options: { source: 'cities', dependsOn: { country: '1/country' } } } },
        optionsProviders: {
          cities: {
            load: (request) => {
              calls.push(request.deps);
              return request.deps['country'] === 'de' ? [{ value: 'ber', label: 'Berlin' }, { value: 'muc', label: 'Munich' }] : [];
            },
          },
        },
      },
    );
    expect((await engine.loadOptions('/city')).map((o) => o.label)).toEqual(['Berlin', 'Munich']);
    expect((await engine.loadOptions('/city', 'mun')).map((o) => o.label)).toEqual(['Munich']);
    expect(calls).toEqual([{ country: 'de' }]);
    engine.update('/country', 'fr');
    expect(await engine.loadOptions('/city')).toEqual([]);
    expect(calls.length).toBe(2);
    expect(await engine.optionLabels('/city', [])).toEqual([]);
  });

  it('static options provider', async () => {
    const engine = await FormEngine.create({ type: 'string' }, { uiSchema: { '': { options: { source: 'list' } } }, optionsProviders: { list: staticOptions(['alpha', 'beta']) } });
    expect((await engine.loadOptions('', 'be')).map((o) => o.value)).toEqual(['beta']);
  });
});

describe('item options', () => {
  it('exposes enum items of arrays for multi-selects', async () => {
    const engine = await FormEngine.create({ type: 'array', uniqueItems: true, items: { oneOf: [{ const: 'r', title: 'Red' }, { const: 'g', title: 'Green' }] } }, { value: ['g'] });
    expect(engine.root.itemOptions!.map((o) => o.label)).toEqual(['Red', 'Green']);
  });
});
