// components.test.mjs
// Tests of the inventory of the third-party components (3.6, lot 13, independent review of the zone 3, m-Z3-4): every test project of the solution is read by the notices and by the list of the packages watched; run by node --test from the root of the sources.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { root, TESTS } from './components.mjs';

describe('the test projects of the inventory', () => {
  it('are those of the solution, none left aside', () => {
    const solution = readFileSync(join(root, 'Topogenia.sln'), 'utf8');
    const projects = [...solution.matchAll(/"(tests\\[^"\\]+)\\[^"\\]+\.csproj"/g)].map(([, folder]) => folder.replaceAll('\\', '/'));
    assert.ok(projects.length > 0);
    assert.deepEqual([...TESTS].sort(), projects.sort());
  });
});
