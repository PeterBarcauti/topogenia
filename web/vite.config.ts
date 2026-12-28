// vite.config.ts
// Build of the interface into the host's static files without the optional parts of jsPDF, its version and the day of its release, the extract of the languages and the table of the characters of the fonts of the PDF served to the build, the development and the tests (ADR 148, ADR 149), the list of the fonts of the PDF reduced at the build and the plugin that reduces them once a process, serves their faces and emits them at the start of a build, their packages served (ADR 139, ADR 154), the proxy of development to the API, and the unit test settings (vitest, jsdom).

import { readFileSync, writeFileSync } from 'node:fs';
import { Agent } from 'node:http';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import type { Plugin, Rolldown } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fontCoverage, type FontFaces } from './scripts/fontCoverage.ts';
import { reduceFont, sourceFilesOf, SUBSETTER_FILE, subsetterOf, type ReducedFont } from './scripts/fontSubset.ts';
import { languageExtract } from './scripts/languageExtract.ts';

/**
 * The package a module of the bundle comes from, by its path in the lock file (`node_modules/a/node_modules/@b/c`), and
 * the rest of its path in it; null for a module of the application.
 */
export function packageOf(id: string): { readonly path: string; readonly file: string } | null {
  const normal = id.replace(/\\/g, '/');
  const first = normal.indexOf('/node_modules/');
  if (first < 0) return null;
  const parts = normal.slice(first + 1).split('/');
  let end = 0;
  for (let index = 0; index < parts.length; index++) {
    if (parts[index] !== 'node_modules') continue;
    end = parts[index + 1]?.startsWith('@') === true ? index + 3 : index + 2;
  }
  return { path: parts.slice(0, end).join('/'), file: parts.slice(end).join('/') };
}

/** A package the built interface serves: its path in the lock file, the files already bundled it is served from, and, for a reduced font, the reason it is served. */
export interface ServedPackage {
  readonly path: string;
  readonly bundled: readonly string[];
  readonly reason?: string;
}

/**
 * P7-T03 (F-31, F-41): the packages whose code the bundle carries, by their path in the lock file, with the files already
 * bundled they are served from as they are (`*.min.js`, which carry other packages); and ADR 139 (point 3): the package of
 * each reduced font, which no module imports, with no file bundled and its reason. In the order of their paths. Two reduced
 * fonts of one package make one entry when their reasons are the same; two reasons, or a package the bundle carries as
 * well, stop the build, as the list cannot say two things of one path.
 */
export function servedPackageList(bundle: Rolldown.OutputBundle, reduced: readonly ReducedFont[]): ServedPackage[] {
  const served = new Map<string, Set<string>>();
  for (const output of Object.values(bundle)) {
    if (output.type !== 'chunk') continue;
    for (const id of output.moduleIds) {
      const found = packageOf(id);
      if (found === null) continue;
      const bundles = served.get(found.path) ?? new Set<string>();
      if (/\.min\.js$/.test(found.file)) bundles.add(found.file);
      served.set(found.path, bundles);
    }
  }
  const list: ServedPackage[] = [...served].map(([path, bundles]) => ({ path, bundled: [...bundles].sort() }));
  for (const font of reduced) {
    const path = packageOf(sourceFilesOf(font)[0])?.path;
    if (path === undefined) throw new Error(`The package of the reduced font ${font.id} is not in node_modules.`);
    const known = list.find((entry) => entry.path === path);
    if (known === undefined) list.push({ path, bundled: [], reason: font.reason });
    else if (known.reason === undefined) throw new Error(`The package ${path} of the reduced font ${font.id} is carried by the bundle too.`);
    else if (known.reason !== font.reason) throw new Error(`The package ${path} is given two reasons by its reduced fonts.`);
  }
  return list.sort((a, b) => a.path.localeCompare(b.path));
}

/** The list of the packages served, written beside package.json (`served-packages.json`) for `build/third-party-notices.mjs` and the SBOM. */
function servedPackages(): Plugin {
  return {
    name: 'served-packages',
    apply: 'build',
    generateBundle(_options, bundle) {
      writeFileSync(join(import.meta.dirname, 'served-packages.json'), `${JSON.stringify(servedPackageList(bundle, REDUCED_FONTS), null, 2)}\n`);
    },
  };
}

/**
 * F-31: the optional parts of jsPDF, read by its `html()` (html2canvas, dompurify) and its `addSvgAsImage()` (canvg,
 * with core-js, rgbcolor and the others it carries), which the application never calls. Imported by jsPDF alone, they
 * are given an empty module at the build: no file of them is served, and the notices and the SBOM no longer name them.
 */
export const JSPDF_OPTIONAL_PARTS: readonly string[] = ['canvg', 'dompurify', 'html2canvas'];
const EMPTY_PART = '\0empty-optional-part';

/** The module jsPDF reads for one of its optional parts: an empty one; null for any other import. */
export function optionalPartOf(source: string, importer: string | undefined): string | null {
  const from = importer === undefined ? null : packageOf(importer);
  return from?.path === 'node_modules/jspdf' && JSPDF_OPTIONAL_PARTS.includes(source) ? EMPTY_PART : null;
}

function withoutOptionalParts(): Plugin {
  return {
    name: 'without-optional-parts',
    apply: 'build',
    enforce: 'pre',
    resolveId: (source, importer) => optionalPartOf(source, importer),
    load: (id) => (id === EMPTY_PART ? 'export default undefined;\n' : null),
  };
}

/**
 * B-0-09: in server mode the host authenticates by Negotiate (NTLM), whose exchange must stay on one connection: the
 * proxy of development keeps a single connection alive.
 */
export const API_PROXY_AGENT = new Agent({ keepAlive: true, maxSockets: 1, keepAliveMsecs: 60_000 });

const MANIFEST = JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8')) as { version: string; releaseDate?: unknown };

/** B-0-10: the version of the application, read from package.json and written into the bundle as `__APP_VERSION__`. */
export const APP_VERSION = MANIFEST.version;

/**
 * ADR 111: the day of the release, `releaseDate` of package.json, written by hand at the publication (`yyyy-mm-dd`, a day
 * of the calendar, no hour nor zone); anything else stops the build, which never takes the day from its clock.
 */
export function releaseDayOf(manifest: { readonly releaseDate?: unknown }): string {
  const day = manifest.releaseDate;
  const parts = typeof day === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null;
  const [year = NaN, month = NaN, date = NaN] = (parts ?? []).slice(1).map(Number);
  const read = new Date(Date.UTC(year, month - 1, date));
  if (parts === null || read.getUTCFullYear() !== year || read.getUTCMonth() !== month - 1 || read.getUTCDate() !== date) {
    throw new Error(`The releaseDate of package.json is not a day written yyyy-mm-dd: ${String(day)}.`);
  }
  return day as string;
}

/** ADR 111: the day of the release, written into the bundle as `__APP_RELEASE_DATE__`. */
export const APP_RELEASE_DATE = releaseDayOf(MANIFEST);

/**
 * ADR 139, 154 (point 6): the fonts of the PDF other than Inter, each reduced at the build to its repertoire (printable
 * ASCII, Latin-1, what its encoding decodes from one and two bytes, the characters added) by `scripts/fontSubset.ts`. A
 * font more is an entry here and a value of `locale.pdf_fonts` in the language files, never a line of code.
 */
export const REDUCED_FONTS: readonly ReducedFont[] = [
  {
    id: 'noto-sans-jp',
    package: '@expo-google-fonts/noto-sans-jp',
    faces: [{ file: '400Regular/NotoSansJP_400Regular.ttf', name: 'NotoSansJP-Regular' }, { file: '700Bold/NotoSansJP_700Bold.ttf', name: 'NotoSansJP-Bold' }],
    encoding: 'shift_jis',
    added: [0x301c, 0x2016, 0x2212],
    required: [0x00a5, 0xffe5],
    reason: 'served reduced to the repertoire of the PDF (ADR 139)',
  },
];

/**
 * A reading made once a process and kept: a call after a success takes the kept result; a call after a failure makes
 * the reading again, as the failure may be one of the moment (a file not yet there in development).
 */
export function retriedOnFailure<T>(make: () => Promise<T>): () => Promise<T> {
  let kept: Promise<T> | undefined;
  return () => {
    if (kept !== undefined) return kept;
    const attempt = make();
    kept = attempt;
    attempt.catch(() => {
      if (kept === attempt) kept = undefined;
    });
    return attempt;
  };
}

/**
 * ADR 139, 154: the two faces of each font of REDUCED_FONTS, regular then bold, under its id, reduced once a process by
 * the subsetter of decision 139 and kept in memory: each later reading, by the build, the development or a test, takes
 * them from there. Nothing is written.
 */
export const reducedFaces: () => Promise<FontFaces> = retriedOnFailure(async () => {
  const resolve = createRequire(import.meta.url).resolve;
  const read = (file: string): Uint8Array => new Uint8Array(readFileSync(file));
  const subsetter = await subsetterOf(read(resolve(SUBSETTER_FILE)));
  return Object.fromEntries(REDUCED_FONTS.map((font) => {
    const [regular, bold] = sourceFilesOf(font);
    return [font.id, reduceFont(subsetter, font, [read(regular), read(bold)])] as const;
  }));
});

/** The two reduced faces of a font, regular then bold; a font without them stops the build. */
function facesOf(faces: FontFaces, font: ReducedFont): readonly [Uint8Array, Uint8Array] {
  const pair = faces[font.id];
  if (pair === undefined) throw new Error(`The reduced font ${font.id} has no faces.`);
  return pair;
}

/** The name the interface imports the reduced faces by. */
const PDF_FONT_FACES = 'virtual:pdf-fonts';
const RESOLVED_FACES = `\0${PDF_FONT_FACES}`;

/** The code of the module of the faces: under the id of each reduced font, its two faces, their name in the document and the expression of their address. */
function facesModule(addresses: (font: ReducedFont) => readonly [string, string]): string {
  const face = (name: string, address: string): string => `{"name":${JSON.stringify(name)},"address":${address}}`;
  const fonts = REDUCED_FONTS.map((font) => {
    const [regular, bold] = addresses(font);
    return `${JSON.stringify(font.id)}:{"regular":${face(font.faces[0].name, regular)},"bold":${face(font.faces[1].name, bold)}}`;
  });
  return `export default {${fonts.join(',')}};\n`;
}

/**
 * ADR 139, 154 (point 6): the plugin of the reduced fonts, in every mode of vite (no `apply`). A build emits the two
 * faces of each at its start, whether a module imports them or not, each file named after the file of its package and
 * served under the hash of its content; `virtual:pdf-fonts` then gives the address of that file, never a second copy.
 * The development and the tests emit nothing: the module gives them the bytes themselves.
 */
export function pdfFontFaces(): Plugin {
  let building = false;
  const references = new Map<string, readonly [string, string]>();
  return {
    name: 'pdf-fonts',
    configResolved(config) {
      building = config.command === 'build';
    },
    async buildStart() {
      references.clear();
      if (!building) return;
      const faces = await reducedFaces();
      for (const font of REDUCED_FONTS) {
        const [regular, bold] = facesOf(faces, font);
        const emit = (index: 0 | 1, source: Uint8Array): string => this.emitFile({ type: 'asset', name: basename(font.faces[index].file), source });
        references.set(font.id, [emit(0, regular), emit(1, bold)]);
      }
    },
    resolveId: (source) => (source === PDF_FONT_FACES ? RESOLVED_FACES : null),
    async load(id) {
      if (id !== RESOLVED_FACES) return null;
      if (building) {
        return facesModule((font) => {
          const emitted = references.get(font.id);
          if (emitted === undefined) throw new Error(`The faces of the reduced font ${font.id} were not emitted at the start of the build.`);
          return [`import.meta.ROLLUP_FILE_URL_${emitted[0]}`, `import.meta.ROLLUP_FILE_URL_${emitted[1]}`];
        });
      }
      const faces = await reducedFaces();
      const data = (bytes: Uint8Array): string => JSON.stringify(`data:font/ttf;base64,${Buffer.from(bytes).toString('base64')}`);
      return facesModule((font) => {
        const [regular, bold] = facesOf(faces, font);
        return [data(regular), data(bold)];
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), withoutOptionalParts(), servedPackages(), languageExtract(), fontCoverage(reducedFaces), pdfFontFaces()],
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION), __APP_RELEASE_DATE__: JSON.stringify(APP_RELEASE_DATE) },
  build: {
    outDir: '../src/Topogenia.Host/wwwroot',
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
  server: {
    proxy: { '/api': { target: 'http://127.0.0.1:5080', agent: API_PROXY_AGENT } },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    // One worker a logical core starves the first render of React Flow in each file past the 5 s of a test (P6-T06); half of them run faster.
    maxWorkers: '50%',
    // Screens of 2 to 4 s alone passed 5 s whenever the computer did something else (F-34: 1, 13 then 9 timeouts in three
    // runs of the same code, every file green alone). No test measures its speed against this limit; a test that hangs still fails.
    testTimeout: 15_000,
  },
});
