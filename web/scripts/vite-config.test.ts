// vite-config.test.ts
// The settings of the build and of the development: unit tests under jsdom, the proxy of /api on a single connection, the version and the day of its release, the extract of the languages and the table of the characters of the fonts of the PDF served everywhere, the plugin of the reduced fonts of the PDF (its faces reduced once a process, served everywhere, emitted at the start of a build, their package served) (B-0-05, B-0-09, B-0-10, ADR 111, ADR 139, ADR 148, ADR 149, ADR 154).

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import type { Rolldown } from 'vite';
import fontCoverage from 'virtual:font-coverage';
import languageData from 'virtual:language-data';
import { servedReducedFaces } from '../src/test/pdf.ts';
import config, { API_PROXY_AGENT, APP_RELEASE_DATE, APP_VERSION, JSPDF_OPTIONAL_PARTS, optionalPartOf, pdfFontFaces, REDUCED_FONTS, reducedFaces, releaseDayOf, retriedOnFailure, servedPackageList } from '../vite.config.ts';
import { carriedCharacters, PDF_FONTS, rangesOf } from './fontCoverage.ts';

// The plugin that writes served-packages.json runs in these tests: its write is captured, the file of the tree is never touched.
const written = vi.hoisted(() => vi.fn());
vi.mock('node:fs', async (importOriginal) => ({ ...(await importOriginal<typeof import('node:fs')>()), writeFileSync: written }));

const manifest = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')) as { version: string; releaseDate: string };
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** A file the plugin emits, as vite receives it, and the reference the test gave it. */
interface EmittedFile {
  readonly type: string;
  readonly name?: string;
  readonly source?: Uint8Array;
  readonly reference: string;
}

/** The hooks of the plugin of the reduced faces, as vite calls them. */
interface FacesPlugin {
  readonly name: string;
  readonly apply?: unknown;
  configResolved(config: { readonly command: string }): void;
  buildStart(this: { emitFile(file: Omit<EmittedFile, 'reference'>): string }): Promise<void>;
  resolveId(source: string): string | null;
  load(id: string): Promise<string | null>;
}

/** A plugin of the reduced faces started for a command of vite, no module loaded: the files it emitted at its start. */
async function started(command: string): Promise<{ readonly plugin: FacesPlugin; readonly emitted: readonly EmittedFile[] }> {
  const plugin = pdfFontFaces() as unknown as FacesPlugin;
  const emitted: EmittedFile[] = [];
  plugin.configResolved({ command });
  await plugin.buildStart.call({
    emitFile: (file) => {
      const reference = `R${String(emitted.length)}x`;
      emitted.push({ ...file, reference });
      return reference;
    },
  });
  return { plugin, emitted };
}

/** The module of the faces a plugin loads, read as data: each file URL of a build read as the name of the reference it gives. */
async function loaded(plugin: FacesPlugin, references: readonly string[] = []): Promise<Parameters<typeof servedReducedFaces>[0]> {
  const id = plugin.resolveId('virtual:pdf-fonts');
  const code = id === null ? null : await plugin.load(id);
  if (code === null) throw new Error('The plugin does not serve virtual:pdf-fonts.');
  const body = references.reduce((text, reference) => text.replaceAll(`import.meta.ROLLUP_FILE_URL_${reference}`, JSON.stringify(`file ${reference}`)), code);
  return JSON.parse(body.replace(/^export default /, '').replace(/;\n$/, '')) as Parameters<typeof servedReducedFaces>[0];
}

describe('the settings of vite', () => {
  it('run the unit tests under vitest with jsdom (B-0-05)', () => {
    expect(config.test?.environment).toBe('jsdom');
    expect(config.test?.include).toEqual(['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts']);
  });

  it('send /api to the port of the API through one connection kept alive, for the exchange of NTLM (B-0-09)', () => {
    const proxy = config.server?.proxy?.['/api'];
    expect(proxy).toMatchObject({ target: 'http://127.0.0.1:5080', agent: API_PROXY_AGENT });
    expect(API_PROXY_AGENT).toMatchObject({ maxSockets: 1, keepAlive: true });
  });

  it('write the version of package.json into the bundle under a neutral name (B-0-10)', () => {
    expect(APP_VERSION).toBe(manifest.version);
    expect(config.define?.__APP_VERSION__).toBe(JSON.stringify(manifest.version));
    expect(__APP_VERSION__).toBe(manifest.version);
  });

  it('write the day of the release of package.json, a day without hour (ADR 111)', () => {
    expect(APP_RELEASE_DATE).toBe(manifest.releaseDate);
    expect(APP_RELEASE_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Nothing else enters the bundle: the version and its day, both read from package.json, never from the clock.
    expect(config.define).toEqual({ __APP_VERSION__: JSON.stringify(manifest.version), __APP_RELEASE_DATE__: JSON.stringify(manifest.releaseDate) });
  });

  it('the day built into the bundle is the one vite.config.ts reads from package.json, whatever the clock says', () => {
    // Neither the calendar nor the global replaced by src/test/setup.ts: the function of vite.config.ts itself, a day later than today.
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2099-01-02T10:00:00Z'));
      expect(config.define?.__APP_RELEASE_DATE__).toBe(JSON.stringify(releaseDayOf(manifest)));
      expect(APP_RELEASE_DATE).toBe(releaseDayOf(manifest));
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuse a day of release that is not a day of the calendar, an hour or a zone with it, or none', () => {
    expect(releaseDayOf({ releaseDate: '2028-02-29' })).toBe('2028-02-29');
    const refused = [{ releaseDate: '2026-11-21T10:00:00Z' }, { releaseDate: '2026-11-21+01:00' }, { releaseDate: '2026-02-30' }, { releaseDate: '21/11/2026' }, { releaseDate: 20261121 }, {}];
    for (const written of refused) expect(() => releaseDayOf(written)).toThrow('releaseDate');
  });

  it('serve the extract of the languages to the build, the development and the tests alike (ADR 149)', () => {
    const plugins = (config.plugins ?? []).flat() as unknown as readonly { readonly name?: string; readonly apply?: unknown }[];
    const extract = plugins.filter((plugin) => plugin.name === 'language-extract');
    expect(extract.map((plugin) => [plugin.name, plugin.apply])).toEqual([['language-extract', undefined]]);
    // The tests read it now: the module of the extract is served to them.
    expect(Object.keys(languageData).length).toBeGreaterThan(10);
  });

  it('serve the table of the characters of the fonts of the PDF to the build, the development and the tests alike (ADR 148)', () => {
    const plugins = (config.plugins ?? []).flat() as unknown as readonly { readonly name?: string; readonly apply?: unknown }[];
    const coverage = plugins.filter((plugin) => plugin.name === 'font-coverage');
    expect(coverage.map((plugin) => [plugin.name, plugin.apply])).toEqual([['font-coverage', undefined]]);
    // The tests read it now: the table of Inter, by ranges of its characters, the space and the letters among them.
    const inter = fontCoverage.inter ?? [];
    expect(inter.length).toBeGreaterThan(50);
    expect(inter.some(([first, last]) => first <= 0x20 && 0x7a <= last)).toBe(true);
  });

  it('give an empty module to the optional parts jsPDF imports, and to nothing else (F-31)', () => {
    const jspdf = 'C:/work/web/node_modules/jspdf/dist/jspdf.es.min.js';
    expect(JSPDF_OPTIONAL_PARTS).toEqual(['canvg', 'dompurify', 'html2canvas']);
    const empty = optionalPartOf('canvg', jspdf);
    expect(empty).not.toBeNull();
    expect(JSPDF_OPTIONAL_PARTS.map((part) => optionalPartOf(part, jspdf))).toEqual([empty, empty, empty]);
    // The same packages imported by another one, a package jsPDF needs, an entry of the application: left as they are.
    expect(optionalPartOf('dompurify', 'C:/work/web/node_modules/mermaid/dist/mermaid.core.mjs')).toBeNull();
    expect(optionalPartOf('fflate', jspdf)).toBeNull();
    expect(optionalPartOf('canvg', 'C:/work/web/src/features/map/export/pdf.ts')).toBeNull();
    expect(optionalPartOf('canvg', undefined)).toBeNull();
  });
});

describe('the plugin of the reduced fonts of the PDF: what it serves (ADR 139, 154)', () => {
  // The faces of this process, reduced once before the tests read them.
  beforeAll(async () => {
    await reducedFaces();
  }, 120_000);

  it('the plugin serves under Vitest the table of each reduced font beside Inter\'s, equal to the reading of its faces', async () => {
    expect(Object.keys(fontCoverage)).toEqual(['inter', ...REDUCED_FONTS.map((font) => font.id)]);
    const served = await servedReducedFaces();
    for (const font of REDUCED_FONTS) {
      const [regular = new Uint8Array(), bold = new Uint8Array()] = served[font.id] ?? [];
      expect(carriedCharacters(regular).length).toBeGreaterThan(7000);
      expect(fontCoverage[font.id]).toEqual(rangesOf(carriedCharacters(regular)));
      expect(carriedCharacters(bold)).toEqual(carriedCharacters(regular));
    }
    // Inter's table stays the reading of its files.
    const inter = new Uint8Array(readFileSync(createRequire(import.meta.url).resolve(PDF_FONTS.inter[0])));
    expect(fontCoverage.inter).toEqual(rangesOf(carriedCharacters(inter)));
  });

  it('the plugin has no apply: build, tests and development read the same bytes', async () => {
    const plugins = (config.plugins ?? []).flat() as unknown as readonly { readonly name?: string; readonly apply?: unknown }[];
    expect(plugins.filter((plugin) => plugin.name === 'pdf-fonts').map((plugin) => [plugin.name, plugin.apply])).toEqual([['pdf-fonts', undefined]]);
    const tests = await servedReducedFaces();
    const development = await servedReducedFaces(await loaded((await started('serve')).plugin));
    const { emitted } = await started('build');
    const hashes = (faces: Readonly<Record<string, readonly Uint8Array[]>>): string[][] => REDUCED_FONTS.map((font) => (faces[font.id] ?? []).map(sha256));
    const built = Object.fromEntries(REDUCED_FONTS.map((font, index) => [font.id, emitted.slice(2 * index, 2 * index + 2).map((file) => file.source ?? new Uint8Array())]));
    expect(hashes(development)).toEqual(hashes(tests));
    expect(hashes(built)).toEqual(hashes(tests));
    // The bytes of decision 139 (point 2), each face of its size.
    expect(REDUCED_FONTS.map((font) => (tests[font.id] ?? []).map((face) => [face.length, sha256(face)]))).toEqual([[
      [2_325_004, '31837760f07193ff7c99696e7ce1331c8b09d8a82d2d2a108214d2af1bc7f6f8'],
      [2_320_848, '7dbbc7deaed82b52d5820428f4461e4d957648439dc5574a68b8efc2d4a8f9d6'],
    ]]);
  });

  it('the module of the faces gives each reduced font its two faces, their names in the document and their address', async () => {
    const { default: fonts } = await import('virtual:pdf-fonts');
    expect(Object.keys(fonts)).toEqual(REDUCED_FONTS.map((font) => font.id));
    for (const font of REDUCED_FONTS) {
      const faces = fonts[font.id];
      expect([faces?.regular.name, faces?.bold.name]).toEqual(font.faces.map((face) => face.name));
      // Under the tests and in development, the address carries the bytes themselves.
      for (const face of [faces?.regular, faces?.bold]) expect(face?.address).toMatch(/^data:font\/ttf;base64,[A-Za-z0-9+/]+=*$/);
    }
    // At a build: the address of each file emitted at its start, and no second copy.
    const { plugin, emitted } = await started('build');
    const references = emitted.map((file) => file.reference);
    expect(await loaded(plugin, references)).toEqual(Object.fromEntries(REDUCED_FONTS.map((font, index) => [font.id, {
      regular: { name: font.faces[0].name, address: `file ${references[2 * index] ?? ''}` },
      bold: { name: font.faces[1].name, address: `file ${references[2 * index + 1] ?? ''}` },
    }])));
    expect(emitted).toHaveLength(2 * REDUCED_FONTS.length);
    expect(plugin.resolveId('virtual:font-coverage')).toBeNull();
  });
});

describe('the build of the reduced fonts of the PDF: their package served, their faces kept and emitted (ADR 139, 154)', () => {
  // The faces of this process, reduced once before the tests read them.
  beforeAll(async () => {
    await reducedFaces();
  }, 120_000);

  it('served-packages names each reduced font package with "bundled": [] and its reason', () => {
    const bundle = {
      'assets/index.js': { type: 'chunk', moduleIds: ['C:/work/web/src/main.tsx', 'C:/work/web/node_modules/react/index.js', 'C:/work/web/node_modules/jspdf/dist/jspdf.es.min.js'] },
      'assets/Inter-Regular.ttf': { type: 'asset' },
    } as unknown as Rolldown.OutputBundle;
    const reduced = REDUCED_FONTS.map((font) => ({ path: `node_modules/${font.package}`, bundled: [], reason: font.reason }));
    expect(reduced.every((entry) => entry.reason.includes('ADR 139'))).toBe(true);
    expect(servedPackageList(bundle, REDUCED_FONTS)).toEqual([...reduced, { path: 'node_modules/jspdf', bundled: ['dist/jspdf.es.min.js'] }, { path: 'node_modules/react', bundled: [] }]);
    // Their path is the one of the lock file, read by the notices and the SBOM.
    const lock = JSON.parse(readFileSync(join(import.meta.dirname, '../package-lock.json'), 'utf8')) as { packages: Record<string, { readonly dev?: boolean } | undefined> };
    expect(reduced.map((entry) => lock.packages[entry.path] !== undefined && lock.packages[entry.path]?.dev !== true)).toEqual(reduced.map(() => true));
    // Without a reduced font, the list is the bundle's alone.
    expect(servedPackageList(bundle, [])).toEqual([{ path: 'node_modules/jspdf', bundled: ['dist/jspdf.es.min.js'] }, { path: 'node_modules/react', bundled: [] }]);
  });


  it('the faces are reduced once a process: a second reading takes them from memory', async () => {
    const [first, second] = [reducedFaces(), reducedFaces()];
    expect(second).toBe(first);
    const faces = await first;
    // Two plugins of the process, two loads of the module of the faces: the same bytes in memory, never reduced again.
    const [one, two] = [(await started('serve')).plugin, (await started('serve')).plugin];
    const hashed = async (plugin: FacesPlugin): Promise<string[][]> => Object.values(await servedReducedFaces(await loaded(plugin))).map((pair) => pair.map(sha256));
    expect(await hashed(one)).toEqual(await hashed(two));
    expect(await hashed(one)).toEqual(Object.values(faces).map((pair) => pair.map(sha256)));
    expect(reducedFaces()).toBe(first);
    expect(await reducedFaces()).toBe(faces);
    expect(Object.keys(faces)).toEqual(REDUCED_FONTS.map((font) => font.id));
  });

  it('a build emits the two faces of each reduced font at its start, whether a module imports them or not; the development and the tests emit nothing', async () => {
    const faces = await reducedFaces();
    const { emitted } = await started('build');
    expect(emitted.map((file) => [file.type, file.name])).toEqual(REDUCED_FONTS.flatMap((font) => font.faces.map((face) => ['asset', basename(face.file)])));
    expect(emitted.map((file) => sha256(file.source ?? new Uint8Array()))).toEqual(REDUCED_FONTS.flatMap((font) => (faces[font.id] ?? []).map(sha256)));
    expect(emitted.every((file) => file.source instanceof Uint8Array && file.source.length > 2_000_000)).toBe(true);
    expect((await started('serve')).emitted).toEqual([]);
  });
});

describe('the list of the packages served and the reduction kept (ADR 139, 154)', () => {
  it('a reduced font package named by two reduced fonts is written once when their reasons agree, and stops the build when they differ', () => {
    const [first] = REDUCED_FONTS;
    if (first === undefined) throw new Error('No reduced font.');
    const bundle = { 'assets/index.js': { type: 'chunk', moduleIds: ['C:/work/web/node_modules/react/index.js'] } } as unknown as Rolldown.OutputBundle;
    const second = { ...first, id: `${first.id}-second` };
    const alone = servedPackageList(bundle, [first]);
    expect(servedPackageList(bundle, [first, second])).toEqual(alone);
    expect(servedPackageList(bundle, [second, first]).filter((entry) => entry.path === `node_modules/${first.package}`)).toHaveLength(1);
    expect(() => servedPackageList(bundle, [first, { ...second, reason: 'another reason' }])).toThrow(/two reasons/);
    // A package the bundle carries and a reduced font is served from is two answers for one path: the build stops too.
    const carried = { 'assets/index.js': { type: 'chunk', moduleIds: [`C:/work/web/node_modules/${first.package}/index.js`] } } as unknown as Rolldown.OutputBundle;
    expect(() => servedPackageList(carried, [first])).toThrow(/bundle/);
  });

  it('the plugin served-packages is in the configuration for a build alone, and gives the reduced fonts to the list it writes', () => {
    const plugins = (config.plugins ?? []).flat() as unknown as readonly { readonly name?: string; readonly apply?: unknown; generateBundle?(options: object, bundle: Rolldown.OutputBundle): void }[];
    const found = plugins.filter((plugin) => plugin.name === 'served-packages');
    expect(found.map((plugin) => plugin.apply)).toEqual(['build']);
    const bundle = { 'assets/index.js': { type: 'chunk', moduleIds: ['C:/work/web/node_modules/react/index.js'] } } as unknown as Rolldown.OutputBundle;
    written.mockClear();
    found[0]?.generateBundle?.({}, bundle);
    expect(written).toHaveBeenCalledTimes(1);
    const [file, text] = written.mock.calls[0] as [string, string];
    expect(basename(file)).toBe('served-packages.json');
    expect(JSON.parse(text)).toEqual(JSON.parse(JSON.stringify(servedPackageList(bundle, REDUCED_FONTS))));
    expect((JSON.parse(text) as { path: string }[]).map((entry) => entry.path)).toContain(`node_modules/${REDUCED_FONTS[0]?.package ?? ''}`);
  });

  it('a reduction that fails is not kept: the next call tries again, and a reduction that succeeds is made once', async () => {
    let calls = 0;
    const make = (): Promise<string> => {
      calls++;
      return calls === 1 ? Promise.reject(new Error('a file is missing')) : Promise.resolve(`faces ${String(calls)}`);
    };
    const read = retriedOnFailure(make);
    await expect(read()).rejects.toThrow('a file is missing');
    expect(await read()).toBe('faces 2');
    expect(read()).toBe(read());
    expect(await read()).toBe('faces 2');
    expect(calls).toBe(2);
  });
});
