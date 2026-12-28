// sheetBlocksTranslated.test.ts
// A sheet of the copy written in the language shown of the process (lot 13, 13.28): each text translated or as it was written, field by field, with its own language; the documents and the tools by their names in that language, the tools cut at the seven separators; the state of the sheet alone, never how a translation was made.

import { i18next, loadLanguage } from '../../../../shared/i18n/i18n.ts';
import { PMAP_FORMAT, type PmapDocument, type PmapSheet } from '../../../../shared/pmap.ts';
import { copySheets } from './projectPdf.ts';
import { flowSheets } from './pageFlow.ts';
import { sheetBlocks, type Block } from './sheetBlocks.ts';

/** A French sheet translated into Japanese, its purpose and its second task left untranslated. */
const SHEET: PmapSheet = {
  actor: 'Gestionnaire', actor_translations: { ja: '担当者' }, purpose: 'Facturer le client', tools: 'Logiciel de paie、Excel;Word', free_text: 'Texte libre.', free_text_translations: { ja: '自由記述。' },
  procedure: [
    { id: 't1', text: 'Ouvrir le dossier', tool: 'logiciel de paie', nature: 'extract', translations: { ja: '書類を開く' } },
    { id: 't2', text: 'Vérifier', tool: 'Excel', translations: { ja: '   ' } },
  ],
  outputs: [{ id: 'd1', name: 'Facture', translations: { ja: '請求書' } }, { id: 'd2', name: 'Copie' }],
  inputs: [{ name: 'Bon de commande', translations: { ja: '注文書' } }],
  uses: [{ document: 'd1', pain_point: 'Illisible', pain_point_translations: { ja: '読めない' }, pain_point_code: 'IRR-3' }],
};
const COPY: PmapDocument = {
  format: PMAP_FORMAT, version: '1.7', project: { name: 'Visites', language: 'fr', tool_translations: [{ name: 'Logiciel de paie', translations: { ja: '給与ソフト' } }] },
  map: { lanes: [], steps: [{ id: 'VIS-E001', lane: 'c1', label: 'Facturer', sheet: SHEET }] },
};

/** The blocks of the sheet of the copy for a process shown in a language, its interface in another. */
function blocksOf(shown: string, page = shown, copy: PmapDocument = COPY, own = 'fr', status: 'validated' | 'needs_review' = 'validated'): Block[] {
  const found = copySheets(copy).get('VIS-E001');
  if (found === undefined) throw new Error('The copy has no sheet of the step.');
  return sheetBlocks({ ...found, status, languages: { shown, own } }, i18next.getFixedT(page), page);
}
const body = (blocks: readonly Block[]) => blocks.filter((block) => block.kind !== 'heading' && block.kind !== 'note').map((block) => [block.text, block.language ?? '', block.detail ?? '', block.detailLanguage ?? '']);

describe('the sheet of a process shown in Japanese', () => {
  beforeAll(() => loadLanguage('ja'));

  it('writes each text translated in Japanese and each untranslated one as it was written, with the language each is in', () => {
    expect(body(blocksOf('ja', 'fr'))).toEqual([
      ['担当者', 'ja', '', ''],
      ['Facturer le client', '', '', ''],
      ['請求書', 'ja', 'Irritant IRR-3', ''],
      ['注文書', 'ja', '', ''],
      ['書類を開く', 'ja', '給与ソフト · Extraire', 'ja'],
      ['Vérifier', '', 'Excel', ''],
      ['請求書', 'ja', '', ''],
      ['Copie', '', '', ''],
      ['給与ソフト, Excel, Word', 'ja', '', ''],
      ['自由記述。', 'ja', '', ''],
    ]);
  });

  it('joins the tools as its interface joins a list, with the titles of its sections in the language of the interface', () => {
    const blocks = blocksOf('ja');
    expect(blocks.find((block) => block.label === i18next.getFixedT('ja')('sheet.tools'))?.text).toBe('給与ソフト、Excel、Word');
    expect(blocks.filter((block) => block.kind === 'heading').map((block) => block.text)).toContain(i18next.getFixedT('ja')('sheet.procedure'));
  });

  it('writes the texts as they were written for a process shown in French, its tools cut the same', () => {
    expect(body(blocksOf('fr')).map(([text]) => text)).toEqual([
      'Gestionnaire', 'Facturer le client', 'Facture', 'Bon de commande', 'Ouvrir le dossier', 'Vérifier', 'Facture', 'Copie', 'Logiciel de paie, Excel, Word', 'Texte libre.',
    ]);
    expect(blocksOf('fr').every((block) => block.language === undefined && block.detailLanguage === undefined)).toBe(true);
  });

  it('says the language of a text the host could not turn towards the file: the one of its step', () => {
    // A step written in Japanese in a French project: its actor was never translated into French, its purpose was.
    const sheet: PmapSheet = { actor: '受付係', purpose: 'Accueillir', purpose_translations: { ja: '来客を迎える' } };
    const copy: PmapDocument = { ...COPY, map: { lanes: [], steps: [{ id: 'VIS-E001', lane: 'c1', label: '受付', sheet }] } };
    // The language of the sheet itself is that of its step, Japanese: a block says another one only.
    expect(body(blocksOf('ja', 'ja', copy, 'ja')).map(([text, language]) => [text, language])).toEqual([['受付係', ''], ['来客を迎える', '']]);
    expect(body(blocksOf('fr', 'fr', copy, 'ja')).map(([text, language]) => [text, language])).toEqual([['受付係', ''], ['Accueillir', 'fr']]);
    expect(body(blocksOf('en', 'en', copy, 'ja')).map(([text, language]) => [text, language])).toEqual([['受付係', ''], ['Accueillir', 'fr']]);
  });

  it('never writes a mark of a translation, the state of the sheet alone', () => {
    const texts = (status: 'validated' | 'needs_review') => blocksOf('ja', 'fr', COPY, 'fr', status).flatMap((block) => [block.text, block.label ?? '', block.detail ?? '']).join('\n');
    expect(texts('validated')).not.toContain('à revoir');
    expect(texts('validated')).not.toContain('à vérifier');
    // The 3.5 state of the sheet itself, which its map shows, is a fact of the sheet and stays written once.
    expect(texts('needs_review').split('à revoir')).toHaveLength(2);
  });
});

describe('the lines of a detail in another language than its text', () => {
  it('are written in the language of the detail', () => {
    const [page] = flowSheets([{ title: 'T', continued: 'T', language: 'fr', blocks: [{ kind: 'item', text: 'Ouvrir', number: '1.', detail: '給与ソフト', detailLanguage: 'ja' }, { kind: 'item', text: 'Clore', detail: 'Excel' }] }], { page: { width: 210, height: 297 }, measure: (text) => text.length });
    expect(page?.map((line) => [line.text, line.language])).toEqual([['T', undefined], ['1.', undefined], ['Ouvrir', 'fr'], ['給与ソフト', 'ja'], ['Clore', 'fr'], ['Excel', 'fr']]);
  });
});
