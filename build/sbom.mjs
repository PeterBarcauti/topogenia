// sbom.mjs
// Writes the SBOM (CycloneDX 1.5, JSON) of a published mode from its deps.json and the components of build/components.mjs, with the hashes of the packages and their dependencies, and in the desktop modes the components of the local voice with the digests of their files (build/voice-components.mjs); arguments: <Desktop|Server|Store> <deps.json> <runtimeconfig.json or -> <out.cdx.json> (spec 5.4, ADR 073).

import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { releaseDay } from './archive-dates.mjs';
import { COPIED_PACKS, components, nugetLicence, root } from './components.mjs';
import { voiceComponentsOf } from './voice-components.mjs';
import { voiceTableOf } from './voice-files.mjs';

/** A licence of CycloneDX: an SPDX expression, an SPDX identifier, or a name (a file or an address of a package). */
function licences(text) {
  if (/ (AND|OR) |^\(/.test(text)) return [{ expression: text }];
  if (/^[A-Za-z0-9.+-]+$/.test(text) && text !== 'unknown') return [{ license: { id: text } }];
  return [{ license: { name: text } }];
}

/** The algorithms of an integrity (Subresource Integrity) that CycloneDX names. */
const ALGORITHMS = { sha1: 'SHA-1', sha256: 'SHA-256', sha384: 'SHA-384', sha512: 'SHA-512' };

/**
 * The hashes of CycloneDX of an integrity as deps.json and the lock of npm write it (`sha512-<base64>`, several
 * separated by spaces), in hexadecimal; none when it is empty (F-154, audit of the 3.2, SEC-MIN-02).
 */
export function hashesOf(integrity) {
  return (integrity ?? '').split(/\s+/).filter(Boolean).flatMap((part) => {
    const at = part.indexOf('-');
    const alg = ALGORITHMS[part.slice(0, at)];
    const content = at < 0 ? '' : Buffer.from(part.slice(at + 1), 'base64').toString('hex');
    return alg !== undefined && content !== '' ? [{ alg, content }] : [];
  });
}

/** The hashes of an npm package by its path in the lock. */
export const npmHashes = (lock, path) => hashesOf(lock.packages[path]?.integrity);

const withHashes = (component, hashes) => (hashes.length > 0 ? { ...component, hashes } : component);
const nugetRef = (key) => {
  const [rawName, version] = key.split('/');
  return `pkg:nuget/${rawName.replace(/^runtimepack\./, '')}@${version}`;
};
const isCarried = (library) => library.type === 'package' || library.type === 'runtimepack';
const targetOf = (deps) => deps.targets[deps.runtimeTarget?.name] ?? Object.values(deps.targets)[0] ?? {};

/**
 * .NET: what the publication carries, by its deps.json (packages, and the runtime packs of the desktop mode), each with its
 * SHA-512; a pack of the SDK whose assemblies the build copies (ADR 133) names them, as the target of deps.json lists them.
 */
export function dotnetComponents(deps) {
  const target = targetOf(deps);
  return Object.entries(deps.libraries).filter(([, library]) => isCarried(library)).map(([key, library]) => {
    const [rawName, packageVersion] = key.split('/');
    const name = rawName.replace(/^runtimepack\./, '');
    const component = withHashes({
      type: library.type === 'runtimepack' ? 'framework' : 'library', 'bom-ref': nugetRef(key), name, version: packageVersion,
      purl: nugetRef(key), licenses: licences(nugetLicence(name, packageVersion)),
    }, hashesOf(library.sha512));
    const assemblies = COPIED_PACKS.includes(name) ? Object.keys(target[key]?.runtime ?? {}).map((file) => file.split('/').pop()).sort() : [];
    return assemblies.length > 0 ? { ...component, properties: [{ name: 'assemblies', value: assemblies.join(', ') }] } : component;
  });
}

/**
 * The dependencies of the .NET components by the target of deps.json: `edges` from each package to the packages it
 * depends on, `direct` the packages the projects of the product depend on and the runtime packs.
 */
export function dotnetDependencies(deps) {
  const target = targetOf(deps);
  const carried = new Set(Object.entries(deps.libraries).filter(([, library]) => isCarried(library)).map(([key]) => key));
  const refsOf = (key) => Object.entries(target[key]?.dependencies ?? {}).map(([name, version]) => `${name}/${version}`)
    .filter((dependency) => carried.has(dependency)).map(nugetRef).sort();
  const edges = new Map([...carried].map((key) => [nugetRef(key), refsOf(key)]));
  const projects = Object.entries(deps.libraries).filter(([, library]) => library.type === 'project').flatMap(([key]) => refsOf(key));
  const runtime = [...carried].filter((key) => deps.libraries[key].type === 'runtimepack').map(nugetRef);
  return { edges, direct: [...new Set([...runtime, ...projects])] };
}

/** The path a dependency of an npm package resolves to, as node finds it: its own node_modules first, then those above it. */
function resolveNpm(lock, from, name) {
  for (let base = from; ; base = base.slice(0, Math.max(0, base.lastIndexOf('/node_modules/')))) {
    const path = base === '' ? `node_modules/${name}` : `${base}/node_modules/${name}`;
    if (lock.packages[path] !== undefined) return path;
    if (base === '') return null;
  }
}

const npmRef = (lock, path) => `pkg:npm/${path.replace(/^.*node_modules\//, '')}@${lock.packages[path].version}`;

/**
 * The dependencies of the npm packages served, by the lock: `edges` from each to the served packages it depends on,
 * `direct` the served packages the interface depends on.
 */
export function npmDependencies(lock, servedPaths) {
  const served = new Set(servedPaths);
  const refsOf = (path, names) => [...new Set(names)].map((name) => resolveNpm(lock, path, name))
    .filter((found) => found !== null && served.has(found)).map((found) => npmRef(lock, found)).sort();
  const namesOf = (entry) => Object.keys({ ...entry.dependencies, ...entry.optionalDependencies, ...entry.peerDependencies });
  const edges = new Map([...served].filter((path) => lock.packages[path] !== undefined)
    .map((path) => [npmRef(lock, path), refsOf(path, namesOf(lock.packages[path]))]));
  const top = lock.packages[''] ?? {};
  return { edges, direct: refsOf('', Object.keys({ ...top.dependencies, ...top.optionalDependencies })) };
}

/**
 * The section `dependencies` of CycloneDX: one entry for the product and one for each component, each naming only
 * components of the SBOM; a component nothing depends on is a dependency of the product, so every one is reached.
 */
export function dependencyGraph(product, list, edges, direct) {
  const refs = new Set(list.map((component) => component['bom-ref']));
  const known = (targets) => [...new Set(targets)].filter((ref) => refs.has(ref)).sort();
  const entries = list.map((component) => ({ ref: component['bom-ref'], dependsOn: known(edges.get(component['bom-ref']) ?? []) }));
  const reached = new Set(entries.flatMap((entry) => entry.dependsOn));
  const top = known(direct);
  const orphans = [...refs].filter((ref) => !reached.has(ref) && !top.includes(ref));
  return [{ ref: product, dependsOn: known([...top, ...orphans]) }, ...entries];
}

/** What the package of each mode is (ADR 088: the desktop mode also as an MSIX package for the Microsoft Store). */
const DESCRIPTIONS = {
  Desktop: 'Desktop mode, portable ZIP (self-contained, win-x64)',
  Server: 'Server mode, ZIP for IIS (Hosting Bundle .NET 10)',
  Store: 'Desktop mode, MSIX package for the Microsoft Store (self-contained, win-x64)',
};

/** The components of the interface: the npm packages served with their hashes, then the packages carried inside their bundled files. */
export function interfaceParts(npm, carried, lock) {
  const served = npm.filter((item) => item.usage === 'livré').map((item) => withHashes({
    type: 'library', 'bom-ref': `pkg:npm/${item.id}@${item.version}`, name: item.id, version: item.version,
    purl: `pkg:npm/${item.id}@${item.version}`, licenses: licences(item.licence),
  }, npmHashes(lock, item.path)));
  // A package served and carried as well (core-js, pako) is named twice: the copy in the bundle may be of another version.
  const inside = carried.map((item) => {
    const at = item.carriedVersion ? `@${item.carriedVersion}` : '';
    return {
      type: 'library', 'bom-ref': `pkg:npm/${item.id}${at}#in-${item.host}`, name: item.id, ...(item.carriedVersion ? { version: item.carriedVersion } : {}),
      purl: `pkg:npm/${item.id}${at}`, licenses: licences(item.licence), properties: [{ name: 'carried', value: item.version }],
    };
  });
  const { edges, direct } = npmDependencies(lock, npm.filter((item) => item.usage === 'livré').map((item) => item.path));
  // A bundled file carries its packages: the package served depends on each of them.
  for (const [index, item] of carried.entries()) {
    const host = served.find((component) => component.name === item.host)?.['bom-ref'];
    if (host !== undefined) edges.set(host, [...(edges.get(host) ?? []), inside[index]['bom-ref']]);
  }
  return { served, inside, edges, direct };
}

/** The components of the .NET side: carried by the deps.json, superseded by a shared framework, provided by the server. */
function dotnetParts(deps, runtimeConfig, nuget) {
  const dotnet = dotnetComponents(deps);
  // The server mode runs on the frameworks of the Hosting Bundle, installed on the server: named, not carried.
  const provided = runtimeConfig === '-' || !existsSync(runtimeConfig) ? [] : (JSON.parse(readFileSync(runtimeConfig, 'utf8')).runtimeOptions.frameworks ?? [])
    .map((framework) => ({
      type: 'framework', 'bom-ref': `framework:${framework.name}`, name: framework.name, version: `${framework.version} or later`, scope: 'excluded',
      properties: [{ name: 'provided-by', value: 'Hosting Bundle .NET 10, installed on the server' }],
    }));
  // A package the notices say shipped that the deps.json does not name: its assembly is carried by a shared framework of
  // .NET (System.Security.Cryptography.Pkcs in ASP.NET Core), the runtime pack of the desktop or the Hosting Bundle of the
  // server, which supersedes the package; named, at its version, so that a scanner reads it (pre-audit 68, P2-06).
  const inDeps = new Set(dotnet.map((component) => component.name));
  const superseded = nuget.filter((item) => item.usage === 'livré' && !inDeps.has(item.id)).map((item) => ({
    type: 'library', 'bom-ref': `pkg:nuget/${item.id}@${item.version}`, name: item.id, version: item.version,
    purl: `pkg:nuget/${item.id}@${item.version}`, licenses: licences(item.licence),
    properties: [{ name: 'delivered-by', value: 'a shared framework of .NET (runtime pack of the desktop, Hosting Bundle of the server)' }],
  }));
  const { edges, direct } = dotnetDependencies(deps);
  const frameworks = [...superseded, ...provided].map((component) => component['bom-ref']);
  return { dotnet, provided, superseded, edges, direct: [...direct, ...frameworks] };
}

/** What CycloneDX calls each kind of component of the local voice. */
const VOICE_TYPES = { engine: 'application', library: 'library', voice: 'machine-learning-model' };

/**
 * The components of the local voice of a mode (3.6, lot 12): the engines, the libraries of Visual C++ and the voices of
 * the desktop packages, each with its files and their SHA-256 as the table of the host gives them; none in the server mode.
 */
export function voiceParts(mode, table) {
  return voiceComponentsOf(mode, table).map((component) => ({
    type: VOICE_TYPES[component.kind], 'bom-ref': `voice:${component.id}@${component.version}`, name: component.id, version: component.version,
    description: component.name, licenses: licences(component.licence),
    components: component.files.map((file) => ({
      type: 'file', 'bom-ref': `file:${file.name}`, name: file.name, hashes: [{ alg: 'SHA-256', content: file.sha256 }],
      properties: [{ name: 'size', value: String(file.size) }],
    })),
  }));
}

function main([mode, depsFile, runtimeConfig, out]) {
  if (!['Desktop', 'Server', 'Store'].includes(mode) || !depsFile || !runtimeConfig || !out) {
    console.error('arguments: <Desktop|Server|Store> <deps.json> <runtimeconfig.json or -> <out.cdx.json>');
    process.exit(2);
  }
  const product = /Name = "([^"]+)"/.exec(readFileSync(join(root, 'src', 'Topogenia.Application', 'ProductIdentity.cs'), 'utf8'))[1];
  const version = /<Version>([^<]+)<\/Version>/.exec(readFileSync(join(root, 'Directory.Build.props'), 'utf8'))[1];
  const lock = JSON.parse(readFileSync(join(root, 'web', 'package-lock.json'), 'utf8'));
  const { nuget, npm, carried } = components();
  const net = dotnetParts(JSON.parse(readFileSync(depsFile, 'utf8')), runtimeConfig, nuget);
  const web = interfaceParts(npm, carried, lock);
  const voice = voiceParts(mode, voiceTableOf(root));
  const list = [...net.dotnet, ...net.superseded, ...net.provided, ...web.served, ...web.inside, ...voice];
  const productRef = `${product}@${version}`;
  const bom = {
    bomFormat: 'CycloneDX', specVersion: '1.5', serialNumber: `urn:uuid:${randomUUID()}`, version: 1,
    metadata: {
      // The release day at midnight UTC, the date of every entry of the package: never the hour of the build (pre-audit 68, P2-04).
      timestamp: releaseDay().toISOString().replace('.000Z', 'Z'),
      component: {
        type: 'application', 'bom-ref': productRef, name: product, version,
        description: DESCRIPTIONS[mode],
        licenses: [{ license: { id: 'Apache-2.0' } }, { license: { name: 'Proprietary licence of the core (licenses/CORE-LICENSE.md)' } }],
      },
    },
    components: list,
    dependencies: dependencyGraph(productRef, list, new Map([...net.edges, ...web.edges]), [...net.direct, ...web.direct]),
  };
  // Every component THIRD-PARTY-NOTICES.md says shipped is a component of the SBOM, at the top, the one a scanner of
  // vulnerabilities reads (pre-audit 68, P2-06): a package of the notices left out fails the SBOM.
  const named = new Set(list.map((component) => component.name));
  const left = [...nuget, ...npm, ...carried].filter((item) => item.usage === 'livré' && !named.has(item.id)).map((item) => `${item.id} ${item.version}`);
  if (left.length > 0) {
    console.error(`The SBOM leaves out ${left.length} components shipped: ${left.join(', ')}`);
    process.exit(1);
  }
  writeFileSync(out, `${JSON.stringify(bom, null, 2)}\n`);
  const hashed = list.filter((component) => component.hashes !== undefined).length;
  console.log(`${out}: ${net.dotnet.length + net.superseded.length} .NET, ${net.provided.length} provided, ${web.served.length} npm and ${web.inside.length} carried inside them, ${voice.length} of the local voice; `
    + `${hashed} with their hashes, ${bom.dependencies.length} entries of dependencies`);
}

// Run as a script by build/package.mjs; imported by its tests.
if (process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href.toLowerCase() === import.meta.url.toLowerCase()) main(process.argv.slice(2));
