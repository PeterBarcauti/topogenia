// streamPdf.test.ts
// The content of the pages of the value stream in the PDF (spec 3.0 section 15.4): the texts of the panel, the summary with its precisions set in, the main path with its column heads, the check grouped by code with its objects; a map without figures says so.

import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { laneOf, MAP_ID, sampleMap, streamOf } from '../../../test/maps.ts';
import { streamPdfOf } from './streamPdf.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

const t = i18next.t.bind(i18next);
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

const streamed = () => sampleMap({
  value_stream: streamOf({
    main_path: { steps: ['s2'], lead_hours: 14, lead_complete: true, work_minutes: 20, work_complete: true, work_ratio: 0.0238, segments: [{ step_id: 's2', lead_hours: 14, work_minutes: 20 }] },
    totals: {
      entry_volume: 141.2, expected_lead_hours: 63.7, work_per_case_minutes: 45, charge_hours: 106.2, charge_complete: true, fte: 0.7002,
      rolled_complete_accurate: null, rated_receptions: 0, receptions: 0, lost_hours_per_month: 0, open_pain_points: 0, steps_with_content: 2, steps_quantified: 1,
    },
    issues: [{ code: 'DUREE_MANQUANTE', severity: 'warning', map_id: MAP_ID, step_id: 's3', lane_id: null }, { code: 'DELAI_PAR_DEFAUT', severity: 'information', map_id: MAP_ID, step_id: 's2', lane_id: null }],
  }),
  stream_subjects: {
    s2: { code: 'VIS-E002', label: 'Vérifier la demande', source_language: 'fr', map_id: MAP_ID },
    s3: { code: 'VIS-E003', label: 'Conforme ?', source_language: 'fr', map_id: MAP_ID },
  },
});

describe('the pages of the value stream in the PDF (spec 3.0 section 15.4)', () => {
  it('give the title of the map, the steps quantified and the base, then the three sections of the panel', () => {
    const content = streamPdfOf(streamed(), 'fr', 'VIS - Visites', 'fr', t);
    expect([content.title, plain(content.subtitle)]).toEqual(['Flux de valeur · VIS - Visites', '1/2 étapes chiffrées · Base : 7 h/jour · 151,67 h/ETP/mois']);
    const [summary, path, check] = content.sections;
    expect(summary?.lines.slice(0, 2).map((line) => [line.text, line.figures?.map(plain)])).toEqual([['Entrée', ['141 /mois']], ['Délai moyen', ['9,1 j']]]);
    expect(summary?.lines.find((line) => line.text === '0,70 ETP')).toEqual({ text: '0,70 ETP', grey: true, indent: true });
    expect(path?.lines.map((line) => [line.text, line.figures?.map(plain)])).toEqual([
      ['Délai', ['2 j']], ['Travail', ['20 min']], ['Travail / délai', ['2,4 %']], ['Étape', ['Délai', 'Travail']], ['VIS-E002 Vérifier la demande', ['2 j', '20 min']],
    ]);
    expect(check?.lines).toEqual([
      { text: 'Durée manquante', figures: ['1'], bold: true, grey: false }, { text: 'VIS-E003 Conforme ?', indent: true, language: 'fr' },
      { text: 'Sans délai : durée retenue', figures: ['1'], bold: false, grey: true }, { text: 'VIS-E002 Vérifier la demande', indent: true, language: 'fr' },
    ]);
  });

  it('say there is no main path, and that nothing is missing', () => {
    const [, path, check] = streamPdfOf(sampleMap(), 'fr', 'VIS - Visites', 'fr', t).sections;
    expect([path?.lines, check?.lines]).toEqual([[{ text: 'Aucun chemin d’un Début à une Fin', grey: true }], [{ text: 'Complet : rien ne manque' }]]);
  });
});

describe('the language of each line of the pages of the value stream (B8)', () => {
  const japanese = () => {
    const map = streamed();
    const label = '受注確認';
    return {
      ...map, source_language: 'ja', translations: {},
      steps: map.steps.map((step) => (step.id === 's2' ? { ...step, label, source_language: 'ja', translations: {} } : step)),
      stream_subjects: { ...map.stream_subjects, s2: { code: 'VIS-E002', label, source_language: 'ja', map_id: MAP_ID } },
    };
  };

  it('the texts of the interface are in the language of the interface, a step in the language it is shown in, an object in the language of its name', () => {
    const content = streamPdfOf(japanese(), 'fr', 'VIS - 販売', 'fr', t);
    expect([content.language, content.titleLanguage]).toEqual(['fr', 'ja']);
    const named = content.sections.flatMap((section) => section.lines).filter((line) => line.language !== undefined);
    expect(named.map((line) => [line.text, line.language])).toEqual([['VIS-E002 受注確認', 'ja'], ['VIS-E003 Conforme ?', 'fr'], ['VIS-E002 受注確認', 'ja']]);
  });

  it('a step translated into the language shown is in that language, a name still in its own language keeps it', () => {
    const map = streamed();
    const shownEnglish = streamPdfOf(map, 'en', 'VIS - Visits', 'fr', t);
    const rows = shownEnglish.sections[1]?.lines.filter((line) => line.language !== undefined) ?? [];
    expect(rows.map((line) => [line.text, line.language])).toEqual([['VIS-E002 Check the request', 'en']]);
    expect(shownEnglish.titleLanguage).toBe('fr');
  });
});

describe('the title and the subtitle of the pages of the value stream, by the language of the texts (task 2.22, reprise c)', () => {
  it('join their facts by the Japanese middle dot without a space in Japanese', async () => {
    await loadLanguage('ja');
    const content = streamPdfOf(streamed(), 'fr', 'VIS - Visites', 'ja', i18next.getFixedT('ja'));
    expect([content.title, plain(content.subtitle)]).toEqual(['バリューストリーム・VIS - Visites', '数値化済みのステップ：1／2・基準：7 時間／日・151.67 時間／FTE／月']);
  });
});


describe('the subject of a control, by the language of the name shown (B8)', () => {
  const translated = () => {
    const map = streamed();
    const label = '受注確認';
    return {
      ...map, source_language: 'ja', translations: {},
      steps: map.steps.map((step) => (step.id === 's2' ? { ...step, label, source_language: 'ja', translations: { en: 'Check the request' } } : step)),
      stream_subjects: { ...map.stream_subjects, s2: { code: 'VIS-E002', label, source_language: 'ja', map_id: MAP_ID } },
    };
  };
  const subjects = (content: ReturnType<typeof streamPdfOf>) => content.sections[2]?.lines.filter((line) => line.indent === true).map((line) => [line.text, line.language]);

  it('the subject of a control takes the language of the name shown', () => {
    // A Japanese step translated into English, shown in English: the object carries en, as the row of the path does, and is written as shown.
    const content = streamPdfOf(translated(), 'en', 'VIS - Sales', 'fr', t);
    expect(subjects(content)).toEqual([['VIS-E003 Conforme ?', 'fr'], ['VIS-E002 Check the request', 'en']]);
    expect(content.sections[1]?.lines.at(-1)).toMatchObject({ text: 'VIS-E002 Check the request', language: 'en' });
    // Shown in French, where the step has no translation: its own language.
    expect(subjects(streamPdfOf(translated(), 'fr', 'VIS - Sales', 'fr', t))).toEqual([['VIS-E003 Conforme ?', 'fr'], ['VIS-E002 受注確認', 'ja']]);
  });
});

describe('the subject of a control that is a lane or a detailed map (B8)', () => {
  const issue = (ids: { lane_id?: string | null; map_id?: string }) => ({ code: 'DUREE_MANQUANTE', severity: 'warning' as const, map_id: ids.map_id ?? MAP_ID, step_id: null, lane_id: ids.lane_id ?? null });
  const mapWith = (issues: ReturnType<typeof issue>[], subjects: Record<string, { code: string; label: string; source_language: string; map_id: string }>, translations: Record<string, string>) => {
    const map = streamed();
    return {
      ...map, source_language: 'ja', lanes: [laneOf('l1', 0, { name: '受付', source_language: 'ja', translations })],
      value_stream: { ...map.value_stream, issues }, stream_subjects: subjects,
    };
  };
  const lines = (content: ReturnType<typeof streamPdfOf>) => content.sections[2]?.lines.filter((line) => line.indent === true).map((line) => [line.text, line.language]);
  const lane = { code: 'VIS-C01', label: '受付', source_language: 'ja', map_id: MAP_ID };

  it('the subject of a lane takes the language of the name shown, its own language without a translation', () => {
    const map = mapWith([issue({ lane_id: 'l1' })], { l1: lane }, { en: 'Reception' });
    expect(lines(streamPdfOf(map, 'en', 'VIS - Sales', 'fr', t))).toEqual([['VIS-C01 Reception', 'en']]);
    expect(lines(streamPdfOf(mapWith([issue({ lane_id: 'l1' })], { l1: lane }, {}), 'en', 'VIS - Sales', 'fr', t))).toEqual([['VIS-C01 受付', 'ja']]);
  });

  it('the subject of a detailed map keeps the label of the host and the language it was entered in', () => {
    const detailed = { code: 'VIS-E009', label: '出荷', source_language: 'ja', map_id: 'm9' };
    const map = mapWith([issue({ map_id: 'm9' })], { m9: detailed }, { en: 'Reception' });
    expect(lines(streamPdfOf(map, 'en', 'VIS - Sales', 'fr', t))).toEqual([['VIS-E009 出荷', 'ja']]);
  });
});
