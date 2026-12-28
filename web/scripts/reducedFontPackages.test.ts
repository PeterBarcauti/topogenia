// reducedFontPackages.test.ts
// ADR 139, 154: the packages of the reduced fonts of the PDF and of their subsetter. No module of the interface shipped imports harfbuzzjs or the package of a reduced font, nor writes the id of a reduced font (the language files, data, name them); harfbuzzjs is a dependency of development, each package of a reduced font one of the application, both in exact versions.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';
import { REDUCED_FONTS } from '../vite.config.ts';
import { SUBSETTER_FILE } from './fontSubset.ts';

const src = join(import.meta.dirname, '..', 'src');

/** The package of the subsetter, read from the path of its module: never imported by the interface. */
const SUBSETTER_PACKAGE = SUBSETTER_FILE.split('/')[0] ?? '';

const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? filesUnder(path) : [path];
});

/** The scripts of web/src the application ships, as languages.test.ts and sources.test.ts read them: never a test, the helpers of the tests nor a language file. */
const shippedOf = (files: readonly string[]): string[] => files.filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.startsWith('test/'));

/** The module a statement or a call imports: `import … from`, `export … from`, `import()`, `require()`. */
function specifierOf(node: ts.Node): ts.Node | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  const loads = ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require'));
  return loads ? node.arguments[0] : undefined;
}

/** What a script writes that the rule forbids: each import of one of the packages or of a file of it, and each id written anywhere in its text. */
function forbiddenIn(source: string, packages: readonly string[], ids: readonly string[]): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    const specifier = specifierOf(node);
    if (specifier !== undefined && ts.isStringLiteralLike(specifier) && packages.some((name) => specifier.text === name || specifier.text.startsWith(`${name}/`))) found.push(specifier.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('probe.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return [...found, ...ids.filter((id) => source.includes(id))];
}

describe('the packages of the reduced fonts of the PDF and of their subsetter (ADR 139, 154)', () => {
  it('no script of web/src imports harfbuzzjs or a reduced font package, nor writes the id of a reduced font; the language files are data', () => {
    const packages = [SUBSETTER_PACKAGE, ...REDUCED_FONTS.map((font) => font.package)];
    const ids = REDUCED_FONTS.map((font) => font.id);
    const files = filesUnder(src).map((file) => relative(src, file).split(sep).join('/'));
    const shipped = shippedOf(files);
    expect(shipped.length).toBeGreaterThan(100);
    expect(shipped.flatMap((file) => forbiddenIn(readFileSync(join(src, file), 'utf8'), packages, ids).map((found) => `${file}: ${found}`))).toEqual([]);
    // The detector is proven: a static and a dynamic import of the packages, a file of one, an id in a template; another package of a near name is not one of them.
    const [id = ''] = ids;
    const [fontPackage = ''] = packages.slice(1);
    const probe = `import hb from '${SUBSETTER_PACKAGE}';\nexport { x } from '${fontPackage}';\nconst face = await import('${fontPackage}/a.ttf?url');\nconst named = \`${id}\`;\nimport near from '${SUBSETTER_PACKAGE}-near';`;
    expect(forbiddenIn(probe, packages, ids)).toEqual([SUBSETTER_PACKAGE, fontPackage, `${fontPackage}/a.ttf?url`, id]);
    expect([SUBSETTER_PACKAGE, fontPackage, id].every((name) => name.length > 3)).toBe(true);
    // The language files are data: they name the reduced fonts by locale.pdf_fonts and are never read as scripts, nor are the tests and their helpers.
    expect(files.some((file) => /^shared\/i18n\/locales\/\w+\.json$/.test(file))).toBe(true);
    const sample = ['shared/i18n/locales/fr.json', 'shared/i18n/fragments/36-lot3-t5.ja.json', 'features/map/export/pdfRuns.test.ts', 'features/map/panels/fileMenu.test.tsx', 'test/pdf.ts', 'features/map/export/pdf.ts', 'globals.d.ts'];
    expect(shippedOf(sample)).toEqual(['features/map/export/pdf.ts', 'globals.d.ts']);
  });

  it('harfbuzzjs is a dependency of development, each reduced font package one of the application', () => {
    const web = join(import.meta.dirname, '..');
    const manifest = JSON.parse(readFileSync(join(web, 'package.json'), 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    const lock = JSON.parse(readFileSync(join(web, 'package-lock.json'), 'utf8')) as { packages: Record<string, { readonly version?: string; readonly dev?: boolean } | undefined> };
    const exact = /^\d+\.\d+\.\d+$/;
    const declared = (name: string): readonly [string | undefined, string | undefined] => [manifest.dependencies?.[name], manifest.devDependencies?.[name]];
    expect(SUBSETTER_PACKAGE).toBe('harfbuzzjs');
    expect(declared(SUBSETTER_PACKAGE)).toEqual([undefined, expect.stringMatching(exact)]);
    expect(lock.packages[`node_modules/${SUBSETTER_PACKAGE}`]).toMatchObject({ version: manifest.devDependencies?.[SUBSETTER_PACKAGE], dev: true });
    expect(REDUCED_FONTS.length).toBeGreaterThan(0);
    for (const font of REDUCED_FONTS) {
      expect(declared(font.package)).toEqual([expect.stringMatching(exact), undefined]);
      const locked = lock.packages[`node_modules/${font.package}`];
      expect([locked?.version, locked?.dev]).toEqual([manifest.dependencies?.[font.package], undefined]);
    }
  });
});
