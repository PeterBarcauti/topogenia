// sources.test.ts
// Read in the sources of the interface: the libraries of the exports loaded on demand only, the type of the translator declared once (B-0-04, B-8.1-26).

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(import.meta.dirname, '..', '..', '..');

/** The sources shipped: every .ts and .tsx of src but the tests and their helpers. */
function sources(folder = SRC): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'test' ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const files = sources().map((path) => ({ path: relative(SRC, path).split('\\').join('/'), text: readFileSync(path, 'utf8') }));

const LIBRARIES = ['exceljs', 'jspdf', 'html-to-image', 'fflate'];

describe('the libraries of the exports (B-0-04)', () => {
  it('exceljs, jsPDF, html-to-image and fflate are never imported with the application, only by import() when a file is made', () => {
    expect(files.length).toBeGreaterThan(100);
    const statics = files.flatMap(({ path, text }) =>
      LIBRARIES.filter((library) => new RegExp(`^import (?!type )[^;]*from '${library}'`, 'm').test(text)).map((library) => `${path}: ${library}`));
    expect(statics).toEqual([]);
    const loading = (library: string) => files.filter(({ text }) => text.includes(`await import('${library}')`)).map(({ path }) => path).sort();
    expect(LIBRARIES.map(loading)).toEqual([
      // The reader of a translation workbook loads exceljs through the bounded reading of tableRead.ts (audit CYB-01).
      ['features/map/export/workbook.ts', 'features/project/files/tableRead.ts', 'features/translations/model/workbook.ts'],
      // The poster for a wall loads jsPDF as the PDF of the map does (Makigami M9), and so does the summary sheet of an improvement (ADR 156).
      ['features/map/export/improvement/sheetPdf.ts', 'features/map/export/pdf.ts', 'features/map/export/project/projectPdf.ts', 'features/map/export/wallPdf.ts'],
      ['features/map/export/capture.ts'],
      // The file of the slides loads fflate for its zipSync alone, no worker (decision 157).
      ['features/map/pptx/pptxPackage.ts'],
    ]);
  });

  it('a type taken from them is no import of the library', () => {
    expect(new RegExp("^import (?!type )[^;]*from 'exceljs'", 'm').test("import type { Worksheet } from 'exceljs';")).toBe(false);
    expect(new RegExp("^import (?!type )[^;]*from 'exceljs'", 'm').test("import {\n  Workbook,\n} from 'exceljs';")).toBe(true);
  });
});

describe('the type of the translator (B-8.1-26)', () => {
  it('is declared once, with the languages of the interface, for the two workbooks', () => {
    expect(files.filter(({ text }) => /type Translate\s*=/.test(text)).map(({ path }) => path)).toEqual(['shared/i18n/i18n.ts']);
    // The files that name the type in their code, its word in a comment aside. The view in BPMN, the canvas and the label of a
    // flow name it for a property that carries the texts of the language shown (task 2.22, reprise c r1).
    // The opening of a source names it for the reading of the headers of a table in every language (task 2.15).
    // The sheet of the notes and the copy turned to the language shown write their words in it (task 13.28).
    // The parts of the presentation that say a gap or a rule in the language of the map shown (review C5-03).
    const users = files.filter(({ path, text }) => path !== 'shared/i18n/i18n.ts' && /^(?!\s*(\/\/|\*)).*\bTranslate\b/m.test(text));
    expect(users.map(({ path }) => path).sort()).toEqual(['features/map/bpmn/bpmnSource.ts', 'features/map/bpmn/export/exportBpmn.ts', 'features/map/bpmn/model/bpmnDocumentation.ts', 'features/map/bpmn/model/bpmnMapping.ts', 'features/map/bpmn/model/bpmnText.ts', 'features/map/bpmn/view/BpmnDrawing.tsx', 'features/map/bpmn/view/BpmnShapes.tsx', 'features/map/bpmn/view/BpmnView.tsx', 'features/map/canvas/flowElements.ts', 'features/map/edges/EdgeLabel.tsx', 'features/map/export/actionPlanSheet.ts', 'features/map/export/markdown.ts', 'features/map/export/notesSheet.ts', 'features/map/export/report.ts', 'features/map/export/streamPdf.ts', 'features/map/export/streamSheets.ts', 'features/map/export/svgSteps.ts', 'features/map/export/translatedCopy.ts', 'features/map/export/wallPdf.ts', 'features/map/export/workbook.ts', 'features/map/model/mapLayout.ts', 'features/map/model/valueStream.ts', 'features/map/panels/ImprovementSheetDialog.tsx', 'features/map/panels/insertPmapForm.ts', 'features/map/plan/actionPlan.ts', 'features/map/pptx/pptxDeck.ts', 'features/map/presenter/PresenterBeforeAfter.tsx', 'features/map/presenter/PresenterRules.tsx', 'features/map/presenter/model/beforeAfterMarks.ts', 'features/map/presenter/model/documentVoice.ts', 'features/map/presenter/model/presenterLayout.ts', 'features/map/presenter/model/script.ts', 'features/map/presenter/model/voice.ts', 'features/map/presenter/otherTexts.ts', 'features/map/presenter/usePresentation.ts', 'features/map/state/actions/exports.ts', 'features/map/state/actions/improvementSheet.ts', 'features/map/state/shownTexts.ts', 'features/milestones/compare/IndicatorGap.tsx', 'features/milestones/model/gap.ts', 'features/project/files/fileConversion.ts', 'features/project/files/mermaidImport.ts', 'features/project/files/tableImport.ts', 'features/project/files/tableLanguage.ts', 'features/project/files/tableNext.ts', 'features/project/files/useOpenSource.ts', 'features/rules/RuleAddress.tsx', 'features/rules/RuleDefinition.tsx', 'features/rules/model/rules.ts', 'features/translations/model/workbook.ts', 'features/translations/useWorkbook.ts', 'shared/i18n/assembly.ts']);
    // A file of the folder of the declaration takes it from there (the punctuation of assembly, task 2.22).
    const source = (path: string) => (path.startsWith('shared/i18n/') ? /import [^;]*\bTranslate\b[^;]*from '\.\/i18n\.ts'/ : /import [^;]*\bTranslate\b[^;]*from '(\.\.\/)+shared\/i18n\/i18n\.ts'/);
    expect(users.filter(({ path, text }) => !source(path).test(text)).map(({ path }) => path)).toEqual([]);
  });
});
