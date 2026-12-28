// translatedTexts.test.ts
// The texts of an export in the language shown of the process (lot 13, 13.28): the translation when there is one, else the text as it was written with its own language, never empty; the tools cut at the seven separators and named in that language whatever their case; the lines of the action plan turned, their owner as written.

import type { Schema } from '../../../api/client.ts';
import { languageOfText, planInLanguage, planLineLanguages, toolNamesOf, toolsInLanguage, writtenText } from './translatedTexts.ts';

describe('a text in the language shown, else as it was written', () => {
  it('is its translation when there is one, in the language shown', () => {
    expect(writtenText('Accueillir', { ja: '受付する' }, 'fr', 'ja')).toEqual({ text: '受付する', language: 'ja' });
  });

  it('is the text as written, in its own language, when it is not translated, when its translation is blank, and in its own language', () => {
    expect(writtenText('Accueillir', undefined, 'fr', 'ja')).toEqual({ text: 'Accueillir', language: 'fr' });
    expect(writtenText('Accueillir', { ja: '  ' }, 'fr', 'ja')).toEqual({ text: 'Accueillir', language: 'fr' });
    expect(writtenText('Accueillir', { fr: 'autre', ja: '受付する' }, 'fr', 'fr')).toEqual({ text: 'Accueillir', language: 'fr' });
  });
});

describe('the language a text of the copy is written in', () => {
  it('is that of the file, unless the step has another language and the text was not turned towards the file', () => {
    // The host turns each text towards the language of the file when it is translated into it: its own then stands among its translations.
    expect(languageOfText({ en: 'Welcome' }, 'fr', 'en')).toBe('fr');
    expect(languageOfText({ ja: '受付' }, 'fr', 'en')).toBe('en');
    expect(languageOfText(undefined, 'fr', 'fr')).toBe('fr');
    expect(languageOfText(undefined, undefined, 'ja')).toBe('ja');
  });
});

describe('the tools of a sheet', () => {
  const names = toolNamesOf([{ name: 'Logiciel de paie', translations: { ja: '給与ソフト' } }, { name: 'Tableur', translations: { ja: ' ' } }]);

  it('are cut at the seven separators alone, a slash of any width kept', () => {
    expect(toolsInLanguage('A,B;C\r\nD\u3001E\uFF0CF\uFF1BG\uFF64H / I\uFF0FJ', names, 'fr')).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H / I\uFF0FJ']);
    expect(toolsInLanguage(undefined, names, 'fr')).toEqual([]);
  });

  it('take the name of the project in the language shown, whatever their case, and stay as written without one', () => {
    expect(toolsInLanguage('LOGICIEL DE PAIE\u3001Tableur, Word', names, 'ja')).toEqual(['給与ソフト', 'Tableur', 'Word']);
    expect(toolsInLanguage('Logiciel de paie', names, 'en')).toEqual(['Logiciel de paie']);
  });
});

describe('the action plan in the language shown', () => {
  const named = (text: string): Schema<'NamedText'> => ({ text, source_language: 'fr', translations: {} });
  const line = (overrides: Partial<Schema<'ActionPlanLine'>> = {}): Schema<'ActionPlanLine'> => ({
    pain_point_id: 'p1', code: 'VIS-I001', description: 'Saisie en double', status: 'reported', lost_hours_per_month: 6, action: 'Lire l’extraction', owner: 'Service paie',
    due_date: '2026-12-15', map_id: 'm', map: named('Visites'), step_id: 'c', step_code: 'VIS-E003', step: named('Contrôler'), lane: named('Accueil'), open: true,
    receiving_step_id: 'c', receiving_map_id: 'm', document_id: null, can_fill: false, status_step_id: 'c', version: 1, status_changed_at: null, language: 'fr', ...overrides,
  });
  const told = (text: string) => ({ text, automatic: true, stale: true });

  it('writes the description and the action in it when they are translated, each with its language, the owner as written', () => {
    const plan = { open_lost_hours_per_month: 6, lines: [line({ translations: { description: { ja: told('二重入力') }, action: { ja: told('抽出を読む') } } }), line({ translations: { description: { ja: told('二重入力') }, action: {} } })] };
    const turned = planInLanguage(plan, 'ja');
    expect(turned.lines.map((each) => [each.description, each.action, each.owner])).toEqual([['二重入力', '抽出を読む', 'Service paie'], ['二重入力', 'Lire l’extraction', 'Service paie']]);
    // The languages are the same read from the plan or from the plan turned.
    for (const lines of [plan.lines, turned.lines]) {
      expect(lines.map((each) => planLineLanguages(each, 'ja'))).toEqual([{ description: 'ja', action: 'ja' }, { description: 'ja', action: 'fr' }]);
    }
    expect(turned.open_lost_hours_per_month).toBe(6);
    expect(planInLanguage(plan, 'fr').lines.map((each) => each.description)).toEqual(['Saisie en double', 'Saisie en double']);
  });

  it('keeps a line without translation, or without action, as the host gave it', () => {
    const plan = { open_lost_hours_per_month: 0, lines: [line(), line({ action: null, translations: { description: {}, action: { ja: told('抽出を読む') } } })] };
    expect(planInLanguage(plan, 'ja').lines.map((each) => [each.description, each.action])).toEqual([['Saisie en double', 'Lire l’extraction'], ['Saisie en double', null]]);
  });
});
