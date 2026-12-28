// bpmnLanguages.test.ts
// The language each text of the view in BPMN 2.0 declares, by the rule shared with the screen (B8): none for an empty, blank or equal language, the case ignored; the language of a note is that of the pain point whose text it is.

import { describe, expect, it } from 'vitest';
import { laneOf, mapOf, stepOf } from '../../../test/maps.ts';
import { noteOf } from '../../../test/translatedProject.ts';
import { languagesOf } from './bpmnSource.ts';

const marker = (name: string, language: string | null) => ({ document_id: name, name, direction: 'output' as const, medium: null, language });
const point = (id: string, description: string) => ({ pain_point_id: id, code: id, description });

const mapWith = (own: string) => mapOf({
  source_language: 'ja',
  lanes: [laneOf('l1', 0, { name: '営業', source_language: own })],
  steps: [stepOf('s1', 'l1', 0, { label: '受付', source_language: own })],
});

describe('an empty or blank language writes no attribute', () => {
  it('whatever the text, a language that is empty, blank or the page itself is none', () => {
    for (const own of ['', '   ', 'fr', 'FR', ' Fr ']) {
      const languages = languagesOf(mapWith(own), 'fr', 'fr');
      expect([languages.lane('VIS-C01'), languages.step('VIS-E001')]).toEqual([undefined, undefined]);
    }
  });

  it('a language of another writing is kept as it is, trimmed, whatever its case in the page', () => {
    const languages = languagesOf(mapWith(' ja '), 'fr', 'FR');
    expect([languages.lane('VIS-C01'), languages.step('VIS-E001')]).toEqual(['ja', 'ja']);
  });

  it('a document, a note or a map of an empty language declares none', () => {
    const map = mapOf({
      source_language: ' ', name: '申請',
      steps: [stepOf('s1', 'l1', 0, { markers: { documents: [marker('見積書', '')], pain_points: [point('p1', '遅い')], pain_point_languages: { p1: '  ' } } })],
    });
    const languages = languagesOf(map, 'fr', 'fr');
    expect([languages.map, languages.document('見積書'), languages.note('遅い')]).toEqual([undefined, undefined, undefined]);
  });
});

/** A long description of a pain point, and the shorter one it holds: two pain points of two languages. */
const LONG = 'お客様からのお問い合わせ内容の確認と一次回答を担当する部署の窓口業務';

describe('the language of a note', () => {
  const noted = (descriptions: readonly [string, string][]) => mapOf({
    source_language: 'fr',
    steps: [stepOf('s1', 'l1', 0, {
      markers: { documents: [], pain_points: descriptions.map(([text], index) => point(`p${String(index)}`, text)), pain_point_languages: Object.fromEntries(descriptions.map(([, language], index) => [`p${String(index)}`, language])) },
    })],
  });

  it('a note takes the language of the pain point whose description is its text', () => {
    const languages = languagesOf(noted([['確認', 'zh'], [LONG, 'ja']]), 'fr', 'en');
    expect([languages.note('確認'), languages.note(LONG)]).toEqual(['zh', 'ja']);
  });

  it('a note that only holds descriptions takes the language of the longest one, a short description contained in a longer one of another language', () => {
    const languages = languagesOf(noted([['確認', 'zh'], [LONG, 'ja']]), 'fr', 'en');
    expect(languages.note(`${LONG} \u30fb 完了`)).toBe('ja');
    expect(languages.note('確認 \u30fb 完了')).toBe('zh');
  });

  it('a note that holds no description, or only an empty one, takes the language of the map', () => {
    const languages = languagesOf(noted([['', 'ja'], ['確認', 'zh']]), 'fr', 'en');
    expect(languages.note('プロセス管理')).toBe('fr');
  });

  it('a note of the language of the page declares none', () => {
    expect(languagesOf(noted([['Lent', 'en']]), 'fr', 'en').note('Lent')).toBeUndefined();
  });
});

describe('a content translated in the language shown (lot 13)', () => {
  const map = mapOf({
    source_language: 'fr',
    notes: [noteOf('n1', 'Trop long', '長すぎる', { step_id: 's1' }), noteOf('n2', 'Papier perdu', null, { step_id: 's1' }), noteOf('n3', '確認', null, { step_id: 's1' }, { source_language: 'zh', translations: { fr: 'À confirmer' } })],
    steps: [stepOf('s1', 'l1', 0, {
      markers: {
        documents: [{ ...marker('Relevé d’heures', 'fr'), translations: { ja: '勤務時間表' } }, marker('Bon signé', 'fr')],
        pain_points: [point('p1', 'Saisie en double'), point('p2', 'Trop tard')], pain_point_languages: { p1: 'fr', p2: 'fr' }, pain_point_translations: { p1: { ja: '二重入力' } },
      },
    })],
  });

  it('a document, a pain point and a note declare the language they are written in, their own where they are not translated', () => {
    const languages = languagesOf(map, 'ja', 'en');
    expect([languages.document('勤務時間表'), languages.document('Bon signé')]).toEqual(['ja', 'fr']);
    expect([languages.note('二重入力'), languages.note('Trop tard')]).toEqual(['ja', 'fr']);
    expect([languages.workshop('長すぎる'), languages.workshop('Papier perdu'), languages.workshop('確認')]).toEqual(['ja', 'fr', 'zh']);
  });

  it('shown in the language they were entered in, they declare that one, none on a page of that language', () => {
    expect(languagesOf(map, 'fr', 'en').workshop('Trop long')).toBe('fr');
    expect(languagesOf(map, 'fr', 'en').workshop('À confirmer')).toBe('fr');
    const page = languagesOf(map, 'fr', 'fr');
    expect([page.document('Relevé d’heures'), page.note('Saisie en double'), page.workshop('Trop long')]).toEqual([undefined, undefined, undefined]);
  });
});
