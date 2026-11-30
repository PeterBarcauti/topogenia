// sbom.test.mjs
// Tests of the SBOM on stand-ins (F-154): the hashes read in deps.json and in the lock of npm, the dependencies of each component and of the product, every component reached from the product; run by node --test from the root of the sources.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { dependencyGraph, dotnetComponents, dotnetDependencies, hashesOf, interfaceParts, npmDependencies, npmHashes } from './sbom.mjs';

const integrity = (algorithm, text) => `${algorithm}-${createHash(algorithm).update(text).digest('base64')}`;
const hex = (algorithm, text) => createHash(algorithm).update(text).digest('hex');

/** A deps.json of a publication: a project, two packages, a runtime pack, a target with their dependencies. */
const deps = {
  runtimeTarget: { name: '.NETCoreApp,Version=v10.0/win-x64' },
  targets: {
    '.NETCoreApp,Version=v10.0/win-x64': {
      'App/1.0.0': { dependencies: { 'Lib.A': '1.0.0', 'App.Part': '1.0.0' } },
      'App.Part/1.0.0': { dependencies: { 'Lib.C': '3.0.0' } },
      'runtimepack.Base.Runtime.win-x64/10.0.1': { runtime: {} },
      'Lib.A/1.0.0': { dependencies: { 'Lib.B': '2.0.0', 'Base.Missing': '9.0.0' } },
      'Lib.B/2.0.0': {},
      'Lib.C/3.0.0': {},
    },
  },
  libraries: {
    'App/1.0.0': { type: 'project', sha512: '' },
    'App.Part/1.0.0': { type: 'project', sha512: '' },
    'runtimepack.Base.Runtime.win-x64/10.0.1': { type: 'runtimepack', sha512: '' },
    'Lib.A/1.0.0': { type: 'package', sha512: integrity('sha512', 'a') },
    'Lib.B/2.0.0': { type: 'package', sha512: integrity('sha512', 'b') },
    'Lib.C/3.0.0': { type: 'package', sha512: integrity('sha512', 'c') },
  },
};

/** A lock of npm: the root, a package with a nested dependency of another version than the one at the top. */
const lock = {
  packages: {
    '': { dependencies: { a: '^1.0.0' }, devDependencies: { tool: '^1.0.0' } },
    'node_modules/a': { version: '1.0.0', integrity: integrity('sha512', 'npm a'), dependencies: { b: '^2.0.0', c: '^1.0.0' }, optionalDependencies: { d: '^1.0.0' } },
    'node_modules/a/node_modules/b': { version: '2.0.0', integrity: integrity('sha512', 'npm b 2') },
    'node_modules/b': { version: '1.0.0', integrity: integrity('sha1', 'npm b 1') },
    'node_modules/c': { version: '1.0.0', integrity: integrity('sha512', 'npm c') },
    'node_modules/d': { version: '1.0.0' },
    'node_modules/tool': { version: '1.0.0', dev: true, integrity: integrity('sha512', 'tool') },
  },
};

describe('the hashes of the SBOM', () => {
  it('read an integrity of npm or of deps.json as CycloneDX hashes in hexadecimal', () => {
    assert.deepEqual(hashesOf(integrity('sha512', 'x')), [{ alg: 'SHA-512', content: hex('sha512', 'x') }]);
    assert.deepEqual(hashesOf(`${integrity('sha1', 'x')} ${integrity('sha256', 'x')}`),
      [{ alg: 'SHA-1', content: hex('sha1', 'x') }, { alg: 'SHA-256', content: hex('sha256', 'x') }]);
  });

  it('give none for an empty integrity or an algorithm CycloneDX does not name', () => {
    assert.deepEqual(hashesOf(''), []);
    assert.deepEqual(hashesOf(undefined), []);
    assert.deepEqual(hashesOf('md5-AAAA'), []);
  });

  it('give each NuGet package the SHA-512 of its deps.json, and a runtime pack none', () => {
    const found = Object.fromEntries(dotnetComponents(deps).map((component) => [component.name, component]));
    assert.deepEqual(found['Lib.A'].hashes, [{ alg: 'SHA-512', content: hex('sha512', 'a') }]);
    assert.equal(found['Lib.A'].purl, 'pkg:nuget/Lib.A@1.0.0');
    assert.equal(found['Base.Runtime.win-x64'].type, 'framework');
    assert.equal(found['Base.Runtime.win-x64'].hashes, undefined);
    assert.equal(found.App, undefined);
  });

  it('give each npm package served the integrity of its entry in the lock', () => {
    assert.deepEqual(npmHashes(lock, 'node_modules/a/node_modules/b'), [{ alg: 'SHA-512', content: hex('sha512', 'npm b 2') }]);
    assert.deepEqual(npmHashes(lock, 'node_modules/d'), []);
  });

  it('write those hashes on the components of the interface, and none on a package carried inside a bundle', () => {
    const npm = [
      { id: 'a', version: '1.0.0', licence: 'MIT', path: 'node_modules/a', usage: 'livré' },
      { id: 'tool', version: '1.0.0', licence: 'MIT', path: 'node_modules/tool', usage: 'développement' },
    ];
    const carried = [{ id: 'inner', licence: 'MIT', host: 'a', carriedVersion: '4.0.0', version: 'dans a 1.0.0, version 4.0.0' }];
    const { served, inside, edges } = interfaceParts(npm, carried, lock);
    assert.deepEqual(served.map((component) => [component.name, component.hashes]), [['a', [{ alg: 'SHA-512', content: hex('sha512', 'npm a') }]]]);
    assert.equal(inside[0].hashes, undefined);
    assert.deepEqual(edges.get('pkg:npm/a@1.0.0'), ['pkg:npm/inner@4.0.0#in-a']);
  });
});

describe('the dependencies of the SBOM', () => {
  it('give each NuGet package the packages it depends on, and the product the direct ones and the runtime', () => {
    const { edges, direct } = dotnetDependencies(deps);
    assert.deepEqual(edges.get('pkg:nuget/Lib.A@1.0.0'), ['pkg:nuget/Lib.B@2.0.0']);
    assert.deepEqual(edges.get('pkg:nuget/Lib.B@2.0.0'), []);
    assert.deepEqual([...direct].sort(), ['pkg:nuget/Base.Runtime.win-x64@10.0.1', 'pkg:nuget/Lib.A@1.0.0', 'pkg:nuget/Lib.C@3.0.0']);
  });

  it('resolve an npm dependency as node does, the nested copy first, and keep only what is served', () => {
    const served = ['node_modules/a', 'node_modules/a/node_modules/b', 'node_modules/b', 'node_modules/d'];
    const { edges, direct } = npmDependencies(lock, served);
    assert.deepEqual(edges.get('pkg:npm/a@1.0.0'), ['pkg:npm/b@2.0.0', 'pkg:npm/d@1.0.0']);
    assert.deepEqual(direct, ['pkg:npm/a@1.0.0']);
  });

  it('reach every component from the product, an orphan attached to it, each reference a component', () => {
    const components = ['x', 'y', 'z', 'orphan'].map((ref) => ({ 'bom-ref': ref }));
    const graph = dependencyGraph('product', components, new Map([['x', ['y', 'unknown']], ['y', []]]), ['x', 'z']);
    const byRef = new Map(graph.map((item) => [item.ref, item.dependsOn]));
    assert.deepEqual(byRef.get('product'), ['orphan', 'x', 'z']);
    assert.deepEqual(byRef.get('x'), ['y']);
    assert.deepEqual(byRef.get('orphan'), []);
    assert.equal(graph.length, 5);
    const reached = new Set();
    const visit = (ref) => {
      if (reached.has(ref)) return;
      reached.add(ref);
      for (const next of byRef.get(ref)) visit(next);
    };
    visit('product');
    assert.equal(reached.size, 5);
  });
});

describe('the packs of the SDK in the SBOM', () => {
  it('name the assemblies the projection of WinRT ships, as the target of deps.json lists them (ADR 133)', () => {
    const projection = 'runtimepack.Microsoft.Windows.SDK.NET.Ref/10.0.19041.57';
    const withProjection = {
      ...deps,
      targets: { [deps.runtimeTarget.name]: { ...deps.targets[deps.runtimeTarget.name],
        [projection]: { runtime: { 'Microsoft.Windows.SDK.NET.dll': {}, 'WinRT.Runtime.dll': {} } } } },
      libraries: { ...deps.libraries, [projection]: { type: 'runtimepack', sha512: '' } },
    };
    const components = dotnetComponents(withProjection);
    const pack = components.find((component) => component.name === 'Microsoft.Windows.SDK.NET.Ref');
    assert.deepEqual(pack.properties, [{ name: 'assemblies', value: 'Microsoft.Windows.SDK.NET.dll, WinRT.Runtime.dll' }]);
    assert.equal(pack.type, 'framework');
    assert.ok(components.filter((component) => component !== pack).every((component) => component.properties === undefined));
  });
});
