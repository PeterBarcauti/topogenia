// journeyImports.test.ts
// The journeys of the browser are loaded by the loader of Playwright, which refuses a JSON module imported without its attribute (lot 10 r1): no module a journey reaches by a value import, from one module to the next, imports a JSON file so; a journey reads a file it receives with a reader of the tests that pulls no module of the product.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const web = join(import.meta.dirname, '..', '..');
const SCRIPT = /\.(?:ts|tsx|mts|js|mjs)$/;

const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? filesUnder(path) : [path];
});

const fromWeb = (file: string): string => relative(web, file).split(sep).join('/');

/** A module a statement loads at run time: its specifier, and whether the statement gives it an import attribute. */
interface Loaded {
  readonly specifier: string;
  readonly attributed: boolean;
}

/** True for an import erased at run time: `import type`, or named imports that are all types. */
function typesOnly(clause: ts.ImportClause | undefined): boolean {
  if (clause === undefined) return false;
  if (ts.isTypeOnlyImportDeclaration(clause)) return true;
  const named = clause.namedBindings;
  return clause.name === undefined && named !== undefined && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((element) => element.isTypeOnly);
}

/** The relative modules a module loads at run time: its imports and its re-exports, but those of types only. */
function loadedBy(file: string): Loaded[] {
  const tree = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  return tree.statements.flatMap((statement): Loaded[] => {
    const erased = ts.isImportDeclaration(statement) ? typesOnly(statement.importClause) : ts.isExportDeclaration(statement) && statement.isTypeOnly;
    const specifier = ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement) ? statement.moduleSpecifier : undefined;
    if (erased || specifier === undefined || !ts.isStringLiteral(specifier) || !specifier.text.startsWith('.')) return [];
    return [{ specifier: specifier.text, attributed: (statement as ts.ImportDeclaration | ts.ExportDeclaration).attributes !== undefined }];
  });
}

/** Every module the journeys reach from their files, and each JSON file one of them imports without its attribute, with the module that imports it. */
function journeyModules(): { readonly reached: readonly string[]; readonly problems: readonly string[] } {
  const queue = filesUnder(join(web, 'e2e')).filter((file) => SCRIPT.test(file));
  const reached = new Set(queue);
  const problems: string[] = [];
  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    for (const { specifier, attributed } of loadedBy(file)) {
      const target = resolve(dirname(file), specifier);
      if (target.endsWith('.json')) {
        if (!attributed) problems.push(`${fromWeb(file)} imports ${specifier} without its attribute`);
      } else if (SCRIPT.test(target) && existsSync(target) && !reached.has(target)) {
        reached.add(target);
        queue.push(target);
      }
    }
  }
  return { reached: [...reached].map(fromWeb), problems };
}

describe('the modules the journeys load (lot 10 r1)', () => {
  it('no module a journey reaches by a value import imports a JSON file without its attribute, which the loader of Playwright refuses', () => {
    const { reached, problems } = journeyModules();
    // The walk goes into the interface: the readers of the tests the journeys read their files with.
    expect(reached).toEqual(expect.arrayContaining(['src/test/pdf.ts', 'src/test/bpmnChecks.ts']));
    expect(problems).toEqual([]);
  });
});
