/**
 * Runs the official JSON Schema Test Suite (https://github.com/json-schema-org/JSON-Schema-Test-Suite)
 * through the complete form engine: schema loading, model building and validation.
 *
 *   git clone --branch 23.1.0 https://github.com/json-schema-org/JSON-Schema-Test-Suite.git
 *   JSON_SCHEMA_TEST_SUITE=path/to/JSON-Schema-Test-Suite npm test
 *
 * Skipped if the environment variable is not set.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FormEngine, type Dialect, type JsonSchema } from '../src/index.js';

const root = process.env['JSON_SCHEMA_TEST_SUITE'];

const DRAFTS: [string, Dialect][] = [
  ['draft2020-12', '2020-12'],
  ['draft2019-09', '2019-09'],
  ['draft7', '7'],
  ['draft6', '6'],
  ['draft4', '4'],
];

interface Group {
  description: string;
  schema: JsonSchema;
  tests: { description: string; data: unknown; valid: boolean }[];
}

/**
 * Known failures. All of them also fail when validating with Hyperjump directly (the validator this
 * library delegates to), i.e. none is caused by this library:
 * - `$id` / `$anchor` inside `enum`, `const` or unknown keywords must not be treated as identifiers
 * - `file:` URIs as `$id` (Hyperjump refuses them on purpose)
 * - draft 4-7: `$ref` siblings with an `$id`, and JSON Pointers through a subschema with an `$id`
 */
const KNOWN_FAILURES = [/inside an enum is not a real identifier/, /inside an unknown keyword is not a real identifier/, /with file URI still resolves pointers/, /^draft[467]\/ref\.json: \$ref prevents a sibling \$?id from changing the base uri/, /^draft[467]\/refRemote\.json: base URI change - change folder in subschema/];
const isKnown = (name: string) => KNOWN_FAILURES.some((r) => r.test(name));

const loadRemote = async (uri: string): Promise<JsonSchema> => {
  const prefix = 'http://localhost:1234/';
  if (!uri.startsWith(prefix)) throw new Error(`Unknown remote ${uri}`);
  return JSON.parse(readFileSync(join(root!, 'remotes', uri.slice(prefix.length)), 'utf8'));
};

describe.skipIf(!root)('JSON Schema Test Suite', () => {
  for (const [folder, dialect] of DRAFTS) {
    it(folder, async () => {
      const dir = join(root!, 'tests', folder);
      const failures: string[] = [];
      let count = 0;
      for (const file of readdirSync(dir).filter((f: string) => f.endsWith('.json'))) {
        const groups: Group[] = JSON.parse(readFileSync(join(dir, file), 'utf8'));
        for (const group of groups) {
          let engine: FormEngine | undefined;
          try {
            engine = await FormEngine.create(group.schema, { defaultDialect: dialect, loadSchema: loadRemote, assertFormats: false, value: group.tests[0].data });
          } catch (error) {
            for (const test of group.tests) {
              const name = `${folder}/${file}: ${group.description} / ${test.description}`;
              if (!isKnown(name)) failures.push(`${name} (create failed: ${(error as Error).message})`);
            }
            continue;
          }
          for (const test of group.tests) {
            count++;
            const name = `${folder}/${file}: ${group.description} / ${test.description}`;
            try {
              engine.setValue(test.data);
              if (engine.valid !== test.valid && !isKnown(name)) failures.push(`${name} (expected ${test.valid ? 'valid' : 'invalid'})`);
            } catch (error) {
              if (!isKnown(name)) failures.push(`${name} (threw: ${(error as Error).message})`);
            }
          }
          engine.destroy();
        }
      }
      expect(count).toBeGreaterThan(100);
      expect(failures).toEqual([]);
    }, 120_000);
  }
});
