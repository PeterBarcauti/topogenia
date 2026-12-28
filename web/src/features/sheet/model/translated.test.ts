// translated.test.ts
// The texts of a sheet read in another language, pure (3.6, lot 13, task 13.25): the tools one by one beside their name of origin, a name known to be the same in both languages not marked, a translation of another number of tools shown alone; the text of a target and its version, none once it is gone or emptied; the longest translation the host takes.

import { contentOf, painPointOf } from '../../../test/sheets.ts';
import { frenchSheet, PORTAL, translationOf } from '../../../test/translatedSheet.tsx';
import { longestOf, sheetTexts, shownTools, targetIn } from './translated.ts';

const read = (tools: ReturnType<typeof shownTools>) => tools.map((tool) => [tool.name, tool.shown.text, tool.shown.fallback, tool.shown.stale]);

describe('the tools of a sheet read in another language', () => {
  it('answer their names of origin by their rank, a name left as it was marked', () => {
    expect(read(shownTools('Excel, Portail', 'fr', { text: 'Excel, ポータル' }, 'ja', [PORTAL]))).toEqual([['Excel', 'Excel', true, false], ['Portail', 'ポータル', false, false]]);
  });

  it('a name translated by itself is no lack, a translation to review says so', () => {
    const calc = { id: 't3', name: 'Calc', version: 1, translations: { ja: translationOf('Calc') } };
    const portal = { ...PORTAL, translations: { ja: translationOf('ポータル', true) } };
    expect(read(shownTools('Calc, Portail', 'fr', { text: 'Calc, ポータル' }, 'ja', [calc, portal]))).toEqual([['Calc', 'Calc', false, false], ['Portail', 'ポータル', false, true]]);
  });

  it('a translation of another number of tools is shown alone; none, each name marked; in its language, the names as they are', () => {
    expect(read(shownTools('Excel, Portail', 'fr', { text: 'ポータル' }, 'ja'))).toEqual([['ポータル', 'ポータル', false, false]]);
    expect(read(shownTools('Excel, Portail', 'fr', null, 'ja'))).toEqual([['Excel', 'Excel', true, false], ['Portail', 'Portail', true, false]]);
    expect(read(shownTools('Excel, Portail', 'fr', { text: 'x' }, 'fr'))).toEqual([['Excel', 'Excel', false, false], ['Portail', 'Portail', false, false]]);
  });
});

describe('the tools of a sheet written in another language than its project', () => {
  // The core reads no translation of a name of tool there, whatever the language: what the host gives.
  const untranslated = { ja: { actor: null, purpose: null, tools: null, free_text: null, procedure: [{ text: null, tool: null }, { text: null, tool: null }] } };
  const toolsIn = (shown: string) => {
    const texts = sheetTexts(frenchSheet({ translations: untranslated }), shown, undefined, 'en');
    return [...texts.tools(), texts.operationTool(0)].map((tool) => [tool?.shown.text, tool?.shown.language, tool?.shown.fallback, tool?.target ?? null]);
  };

  it('show as they are in the language of the project, with no mark and no field the host would refuse', () => {
    expect(toolsIn('en')).toEqual([['Excel', 'en', false, null], ['Portail', 'en', false, null], ['Portail', 'en', false, null]]);
  });

  it('say in a third language that they are not translated, and offer no translation the sheet would not show', () => {
    expect(toolsIn('ja')).toEqual([['Excel', 'en', true, null], ['Portail', 'en', true, null], ['Portail', 'en', true, null]]);
  });

  it('show as they are in the language of the sheet', () => {
    expect(toolsIn('fr')).toEqual([['Excel', 'fr', false, null], ['Portail', 'fr', false, null], ['Portail', 'fr', false, null]]);
  });
});

describe('what is read of a target', () => {
  it('its text, its language, its translations and the version of what bears it', () => {
    expect(targetIn(frenchSheet(), { type: 'operation', id: 'o1', field: 'text' })).toEqual({ original: 'Saisir', source: 'fr', translations: { ja: translationOf('入力する') }, version: 7 });
    expect(targetIn(frenchSheet(), { type: 'tool', id: 't2', field: 'name' })).toEqual({ original: 'Portail', source: 'fr', translations: PORTAL.translations, version: 4 });
  });

  it('nothing of a text gone or emptied, nor of a sheet whose draft is not seen', () => {
    expect(targetIn(frenchSheet(), { type: 'operation', id: 'gone', field: 'text' })).toBeNull();
    expect(targetIn(frenchSheet({ content: contentOf({ purpose: '  ' }) }), { type: 'sheet', id: 'f1', field: 'purpose' })).toBeNull();
    expect(targetIn(frenchSheet({ version: null }), { type: 'sheet', id: 'f1', field: 'purpose' })).toBeNull();
    const point = painPointOf('p1', { description: 'Attente', action: null });
    expect(targetIn(frenchSheet({ pain_points: [point] }), { type: 'pain_point', id: 'p1', field: 'action' })).toBeNull();
  });

  it('an operation without an identifier is corrected nowhere', () => {
    const texts = sheetTexts(frenchSheet({ content: contentOf({ procedure: [{ text: 'Saisir', tool: null, nature: null }] }) }), 'ja', undefined);
    expect([texts.operation(0).shown.text, texts.operation(0).target]).toEqual(['入力する', null]);
  });

  it('a name of tool is written in the language of the project, whatever the one of the sheet', () => {
    const tool = { type: 'tool', id: 't2', field: 'name' } as const;
    expect([targetIn(frenchSheet(), tool, 'en')?.source, targetIn(frenchSheet(), tool, 'fr')?.source, targetIn(frenchSheet(), tool)?.source]).toEqual(['en', 'fr', 'fr']);
  });

  it('the longest translation is the one of the field', () => {
    expect([longestOf({ type: 'sheet', id: 'f1', field: 'free_text' }), longestOf({ type: 'operation', id: 'o1', field: 'text' }), longestOf({ type: 'tool', id: 't1', field: 'name' })]).toEqual([30000, 1500, 300]);
  });
});
