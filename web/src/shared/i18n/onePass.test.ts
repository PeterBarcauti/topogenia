// onePass.test.ts
// The interpolation in one pass (task 2.23): a text given as a value is written as typed, its braces, $t(...) and the signs of a replacement never read again, whatever the place of its mark, in the sentences that leave the screen (BPMN, workbook, PDF, voice, summary sheet) and in every instance of the product; replace, the plural, a context, a list of keys, the precision of assembly.ts (aside), the default variables, the nested product name, a value absent and a missing key as before; a mark $t(...) with a comma written as it stands, and none in the texts of the product; every sentence of the eighteen languages unchanged.

import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { renderHook } from '@testing-library/react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../api/client.ts';
import { stepDocumentation, type StepContext } from '../../features/map/bpmn/model/bpmnDocumentation.ts';
import { sheetContent, type SheetCommon, type SheetReads } from '../../features/map/export/improvement/sheetContent.ts';
import { rulesAnnexBlocks } from '../../features/map/export/project/rulesAnnex.ts';
import { snapshotDate } from '../../features/map/model/snapshots.ts';
import { checkLinesOf } from '../../features/map/model/streamPanel.ts';
import { scenesOf, scriptOf, type Names } from '../../features/map/presenter/model/script.ts';
import { tourOf } from '../../features/map/presenter/model/tour.ts';
import { beforeLabel } from '../../features/map/state/actions/improvementSheet.ts';
import { sideTitle } from '../../features/milestones/model/gap.ts';
import type { RulesView } from '../../features/rules/model/rulesTypes.ts';
import { changesOf, CURRENT_BY_ROLE, PHOTO_INDICATORS, photoOf, presentComparison, SHEET_MILESTONES, SHEET_PROJECT, sideOf } from '../../test/improvementSheet.ts';
import { flowOf, laneOf, MAP_ID, mapOf, sampleMap, stepOf, streamOf } from '../../test/maps.ts';
import { BEFORE_WORKSHOP } from '../../test/milestones.ts';
import { aside } from './assembly.ts';
import t22en from './fragments/36-lot2-t22.en.json';
import t22fr from './fragments/36-lot2-t22.fr.json';
import t22ja from './fragments/36-lot2-t22.ja.json';
import t5en from './fragments/36-lot6-t5.en.json';
import t5fr from './fragments/36-lot6-t5.fr.json';
import t5ja from './fragments/36-lot6-t5.ja.json';
import { formatDate, formatDay } from './formatDate.ts';
import { BUNDLED_LANGUAGES, DEFAULT_LANGUAGE, i18next, loadLanguage, PACKAGE_EXTENSION, PRODUCT_NAME, type Translate } from './i18n.ts';
import { MARKS, OnePass } from './onePass.ts';

/** A text of the product instance in a language; its no-break spaces made plain. */
const say = (language: string): Translate => (key, options) => i18next.getFixedT(language)(key, options);
const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');
const fr = (key: string, options?: Record<string, unknown>): string => plain(say('fr')(key, options));

/** Keys of these tests only, added to the French texts of the product instance. */
const TEST_TEXTS = {
  one_pass_test: {
    by: '{{name}} par {{who}}', reversed: '{{who}} : {{name}}', spaced: 'Étape : {{ name }}', spaced_by: '{{ name }} par {{ who }}', unescaped_by: '{{-name}} par {{who}}',
    told: '{{name}} sans contexte', told_male: '{{name}} par {{who}}, au masculin', mode: 'Mode : {{interpolation}}',
    // Marks $t(...) with a comma, options or a format: no text of the product has one (a test below keeps it so).
    comma: 'A $t(app.name, {"x": 1}) B $t(app.name, uppercase) C', comma_inner: '$t(app.name, {"count": {{n}}}) : {{n}}', comma_value: '$t(app.name, {"x": 1}) : {{value}}',
    lane: 'Couloir {{name}}', nested_comma: '$t(one_pass_test.lane, {"x": 1}) / {{name}}', nested_plain: '$t(one_pass_test.lane) / {{name}}',
    group_plain: 'A $t(deletion) B', group_comma: 'A $t(deletion, {"returnObjects": true}) B',
  },
};

beforeAll(async () => {
  for (const language of ['en', 'ja', 'zh', 'cs', 'hu']) await loadLanguage(language);
  // The sentences of the summary sheet and the forms of the punctuation (assembly.*) are still in the fragments of the lots 6 and 2: read as their merge will write them.
  for (const [language, texts] of [['fr', t5fr], ['en', t5en], ['ja', t5ja], ['fr', t22fr], ['en', t22en], ['ja', t22ja]] as const) i18next.addResourceBundle(language, 'translation', texts, true, false);
  i18next.addResourceBundle('fr', 'translation', TEST_TEXTS, true, false);
  await i18next.changeLanguage('fr');
});

describe('a text given as a value is written as typed (essais 1 to 5, 9, 10)', () => {
  it('1. a name carrying the mark of the count that comes after it keeps it, the count written', () => {
    expect(fr('deletion.lane_title', { name: '{{count}}', count: 5 })).toBe('Le couloir « {{count}} » contient 5 étapes');
  });

  it('2. a text in the last place keeps the mark of the row before it (as before: a non-regression)', () => {
    expect(fr('files.table.raci_unread', { row: 3, text: '{{row}}' }))
      .toBe('Ligne 3 : « {{row}} » ne se lit pas comme un rôle RACI (écrire par exemple « A : Direction »), il est laissé de côté.');
  });

  it('3. $t(app.name) in a name stays written (as before: a non-regression); in a template it is the product name', () => {
    expect(fr('deletion.lane_title', { name: '$t(app.name)', count: 5 })).toBe('Le couloir « $t(app.name) » contient 5 étapes');
    expect(fr('errors.RESEAU')).toBe(`${PRODUCT_NAME} ne répond pas. Vérifier que ${PRODUCT_NAME} est toujours lancé (ou la connexion au réseau s’il est sur un serveur).`);
  });

  it('4. a file name carrying the mark of the extension keeps it, the extension of the product written; a plain name as before', () => {
    const tail = `est un paquet ${PACKAGE_EXTENSION}, pas un fichier .pmap : il s’importe ici, après vérification.`;
    expect(fr('package.recognized', { name: `{{extension}}${PACKAGE_EXTENSION}` })).toBe(`« {{extension}}${PACKAGE_EXTENSION} » ${tail}`);
    expect(fr('package.recognized', { name: 'conges.zip' })).toBe(`« conges.zip » ${tail}`);
  });

  it('5. a value carrying the mark of a variable after its own keeps it; before its own, as before', () => {
    expect(fr('one_pass_test.by', { name: 'Étape {{who}}', who: 'Zoé' })).toBe('Étape {{who}} par Zoé');
    expect(fr('one_pass_test.reversed', { name: 'Étape {{who}}', who: 'Zoé' })).toBe('Zoé : Étape {{who}}');
  });

  it('9. a mark with spaces inside reads as without, the unescaped form as the plain one', () => {
    expect(fr('one_pass_test.spaced', { name: 'Zeta' })).toBe('Étape : Zeta');
    expect(fr('one_pass_test.spaced_by', { name: 'Étape {{ who }}', who: 'Zoé' })).toBe('Étape {{ who }} par Zoé');
    expect(fr('one_pass_test.unescaped_by', { name: '{{who}}', who: 'Zoé' })).toBe('{{who}} par Zoé');
  });

  it('10. the signs of a replacement in a value are written as typed', () => {
    for (const name of ['coût $&', "a $' b", 'a $` b', '$1 $$ $<x>']) expect(fr('deletion.lane_title', { name, count: 5 })).toBe(`Le couloir « ${name} » contient 5 étapes`);
  });

  it('a mark written twice in a template takes the same value twice, a value carrying it kept', () => {
    expect(fr('sharing.screen_changed', { code: '{{code}} X' }))
      .toBe('{{code}} X : l’action n’est pas allée au bout, l’écran montre un autre projet. Rouvrez {{code}} X pour la refaire.');
  });

  it('a group asked as an object: each of its texts written in one pass', () => {
    const group = i18next.t('deletion', { returnObjects: true, name: '{{count}}', count: 5 }) as unknown as Record<string, string>;
    expect(plain(group.lane_title_other ?? '')).toBe('Le couloir « {{count}} » contient 5 étapes');
  });

  it('a context: the text of the context chosen, then written in one pass, a value carrying the mark of the variable after it kept', () => {
    const values = { name: 'Étape {{who}}', who: 'Zoé' };
    expect([fr('one_pass_test.told', values), fr('one_pass_test.told', { ...values, context: 'male' })])
      .toEqual(['Étape {{who}} sans contexte', 'Étape {{who}} par Zoé, au masculin']);
  });

  it('a call asking skipOnVariables false: a value carrying a mark is not read again (r1 bis)', () => {
    const values = { name: 'Étape {{who}}', who: 'Zoé', interpolation: { skipOnVariables: false } };
    expect([fr('one_pass_test.by', values), fr('one_pass_test.reversed', values)]).toEqual(['Étape {{who}} par Zoé', 'Zoé : Étape {{who}}']);
  });

  it('a mark {{interpolation}}: without a value it stays, as the library alone writes it; with a value, the value is written (r2)', () => {
    expect([fr('one_pass_test.mode'), fr('one_pass_test.mode', { interpolation: 'linéaire' })]).toEqual(['Mode : {{interpolation}}', 'Mode : linéaire']);
  });

  it('a list of keys: the pass is given the text already chosen, a value carrying a mark not read again in it', () => {
    expect(plain(i18next.getFixedT('fr')(['one_pass_test.missing', 'one_pass_test.by'], { name: 'Étape {{who}}', who: 'Zoé' }))).toBe('Étape {{who}} par Zoé');
  });
});

describe('a mark $t(...) with a comma is written as it stands: nothing in it resolved, nothing read again (r1)', () => {
  it('the mark with options or a format after a comma stays in the sentence, a value in its options not written', () => {
    expect(fr('one_pass_test.comma')).toBe('A $t(app.name, {"x": 1}) B $t(app.name, uppercase) C');
    expect(fr('one_pass_test.comma_inner', { n: 3 })).toBe('$t(app.name, {"count": {{n}}}) : 3');
  });

  it('a value carrying $t(app.name), given to a text that has a mark with a comma, is not resolved', () => {
    expect(fr('one_pass_test.comma_value', { value: '$t(app.name)' })).toBe('$t(app.name, {"x": 1}) : $t(app.name)');
  });

  it('the case of the auditor: a nested text whose value, typed by a user, carries $t(...) beyond the length of the mark', () => {
    // nest of i18next went on reading the text written in the place of the mark, from the length of the mark on.
    const name = 'un nom assez long pour dépasser la marque $t(app.name)';
    expect(fr('one_pass_test.nested_comma', { name })).toBe(`$t(one_pass_test.lane, {"x": 1}) / ${name}`);
    expect(fr('one_pass_test.nested_plain', { name })).toBe(`Couloir ${name} / ${name}`);
  });
});

/**
 * The rendering read before the one pass (essai 11): a value absent keeps its mark; undefined, null and an empty text
 * write nothing; a number, a boolean, an object, a list as String writes them; with `replace` an object, its values are
 * read, and a variable given beside it, not in it, writes nothing; `replace` a text is not read.
 */
const BEFORE: readonly (readonly [string, Record<string, unknown>, string])[] = [
  ['absent', { count: 5 }, 'Le couloir « {{name}} » contient 5 étapes'],
  ['undefined', { name: undefined, count: 5 }, 'Le couloir «  » contient 5 étapes'],
  ['null', { name: null, count: 5 }, 'Le couloir «  » contient 5 étapes'],
  ['empty', { name: '', count: 5 }, 'Le couloir «  » contient 5 étapes'],
  ['number', { name: 42, count: 5 }, 'Le couloir « 42 » contient 5 étapes'],
  ['zero', { name: 0, count: 5 }, 'Le couloir « 0 » contient 5 étapes'],
  ['boolean', { name: true, count: 5 }, 'Le couloir « true » contient 5 étapes'],
  ['false', { name: false, count: 5 }, 'Le couloir « false » contient 5 étapes'],
  ['object', { name: { a: 1 }, count: 5 }, 'Le couloir « [object Object] » contient 5 étapes'],
  ['list', { name: ['a', 'b'], count: 5 }, 'Le couloir « a,b » contient 5 étapes'],
  ['replace without the variables', { name: 'Zeta', count: 5, replace: {} }, 'Le couloir «  » contient  étapes'],
  ['replace without the variables, none beside', { count: 5, replace: {} }, 'Le couloir « {{name}} » contient  étapes'],
  ['replace as a text, not read', { name: 'Zeta', count: 5, replace: 'x' }, 'Le couloir « Zeta » contient 5 étapes'],
  ['skipInterpolation', { name: 'Zeta', count: 5, skipInterpolation: true }, 'Le couloir « {{name}} » contient {{count}} étapes'],
];

describe('what is written as before (essai 11, points 4, 7 and 8)', () => {
  it('11. a value absent, undefined, null, empty, a number, a boolean, an object, a list; replace; no interpolation asked', () => {
    expect(BEFORE.map(([what, options]) => [what, fr('deletion.lane_title', options)])).toEqual(BEFORE.map(([what, , expected]) => [what, expected]));
  });

  it('a missing key is written as its key, a default value as a template', () => {
    expect(fr('one_pass_test.missing', { name: '{{count}}', count: 2 })).toBe('one_pass_test.missing');
    expect(fr('one_pass_test.missing', { defaultValue: 'Défaut {{name}}', name: 'Zeta' })).toBe('Défaut Zeta');
  });

  it('a group asked as a text gives its message, asked as an object its texts written; no interpolation asked keeps $t(...)', () => {
    expect(fr('deletion')).toBe("key 'deletion (fr)' returned an object instead of string.");
    const group = i18next.t('deletion', { returnObjects: true, name: 'Zeta', count: 5 }) as unknown as Record<string, string>;
    expect(plain(group.lane_title_other ?? '')).toBe('Le couloir « Zeta » contient 5 étapes');
    expect(fr('errors.RESEAU', { skipInterpolation: true })).toBe('$t(app.name) ne répond pas. Vérifier que $t(app.name) est toujours lancé (ou la connexion au réseau s’il est sur un serveur).');
  });

  it('replace keeps the default variables under its values; a value of replace carrying {{extension}} keeps it', () => {
    const tail = `est un paquet ${PACKAGE_EXTENSION}, pas un fichier .pmap : il s’importe ici, après vérification.`;
    expect(fr('package.recognized', { replace: { name: 'conges.zip' } })).toBe(`« conges.zip » ${tail}`);
    expect(fr('package.recognized', { replace: { name: '{{extension}}' } })).toBe(`« {{extension}} » ${tail}`);
  });
});

/** What a summary sheet is given, its writing that of the product instance in a language. */
const commonIn = (language: string): SheetCommon => ({
  project: SHEET_PROJECT, milestones: SHEET_MILESTONES, writing: { language, workdayHours: 7, t: say(language) }, shown: language,
  date: new Date('2026-12-18T10:00:00Z'), rate: null, currency: null, qualitative: '',
});

describe('replace and the plural (essais 7, 8)', () => {
  it('7. the sentence of the open pain points of a photo writes the count and the hours of replace', () => {
    const causesOf = (open: number) => {
      const photo: SheetReads = { kind: 'photo', photo: photoOf({ changes_by_role: changesOf({ ...PHOTO_INDICATORS, open_pain_points: open }, CURRENT_BY_ROLE) }), present: presentComparison() };
      const causes = sheetContent(photo, commonIn('fr')).blocks.find((block) => block.key === 'causes');
      return (causes?.parts ?? []).flatMap((part) => (part.kind === 'text' ? [plain(part.text.text)] : []));
    };
    expect([...causesOf(5), ...causesOf(1234)]).toEqual([
      '5 irritants ouverts, 18,5 h perdues par mois. Leur liste n’est pas disponible pour une photo.',
      '1 234 irritants ouverts, 18,5 h perdues par mois. Leur liste n’est pas disponible pour une photo.',
    ]);
  });

  it('8. « and N more »: the plural of the count, the count of replace in the digits of the language', () => {
    const more = (language: string, count: number) => plain(say(language)('improvement_sheet.and_more', { count, replace: { count: new Intl.NumberFormat(language).format(count) } }));
    expect([more('fr', 1), more('fr', 5), more('fr', 1234), more('en', 1234), more('ja', 1234)]).toEqual(['et 1 autre', 'et 5 autres', 'et 1 234 autres', 'and 1,234 more', 'ほか 1,234 件']);
  });
});

describe('the side before of the summary sheet named by a photo or a reference (essais 6, 16)', () => {
  const at = '2026-11-20T09:00:00Z';
  const dayIn = (language: string) => plain(snapshotDate(at, language));
  const before = (language: string, origin: 'photo' | 'baseline') => {
    const reads: SheetReads = { kind: 'photo', photo: photoOf({ label: '{{date}}', origin, created_at: at }), present: presentComparison() };
    return plain(sheetContent(reads, commonIn(language)).band.sides[0]?.text ?? '');
  };
  const offered = (reference: boolean) => plain(beforeLabel({ value: 'p', group: 'photos', before: { kind: 'photo', id: 'p' }, name: '{{date}}', at, reference }, 'fr', say('fr')));

  it('6. a photo named {{date}}: the name kept, the date written, in French, English and Japanese, on the sheet and in the dialog', () => {
    expect([before('fr', 'photo'), before('en', 'photo'), before('ja', 'photo')]).toEqual([
      `Avant : Photo « {{date}} » du ${dayIn('fr')}`, `Before: Snapshot “{{date}}” of ${dayIn('en')}`, `前：スナップショット「{{date}}」（${dayIn('ja')}）`,
    ]);
    expect(offered(false)).toBe(`Photo « {{date}} » du ${dayIn('fr')}`);
  });

  it('16. a reference named {{date}}: the name kept, the date written, on the sheet and in the dialog', () => {
    expect([before('fr', 'baseline'), before('en', 'baseline'), before('ja', 'baseline')]).toEqual([
      `Avant : Référence : « {{date}} », ${dayIn('fr')}`, `Before: Reference: “{{date}}”, ${dayIn('en')}`, `前：基準：「{{date}}」、${dayIn('ja')}`,
    ]);
    expect(offered(true)).toBe(`Référence : « {{date}} », ${dayIn('fr')}`);
  });
});

/** A rule approved by a name that carries the mark of the date. */
const RULES: RulesView = {
  project_version: 1, language: 'fr',
  rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: null, generated_at: null, default_language: 'fr', count: 1 },
  rules: [{
    id: 'PRET-001', status: 'approved', title: { language: 'fr', text: 'Prêt d’une œuvre' }, text: { language: 'fr', text: 'Un constat avant.' }, example: null,
    source_version: null, approved_by: '{{date}}', approved_on: '2026-11-25', updated_on: null, url: null, steps: [],
  }],
  unknown: [], retired_still_cited: [],
};

/** A start and a check in a lane named {{to}} that hands off to accounting, a decision whose exit « oui » is labelled {{share}}. */
function voiceMap(): Schema<'MapView'> {
  return mapOf({
    lanes: [laneOf('l1', 0, { name: '{{to}}' }), laneOf('l2', 1, { name: 'Comptabilité' })],
    steps: [
      stepOf('s1', 'l1', 0, { type: 'start', label: 'Demande reçue' }), stepOf('s2', 'l1', 1, { label: 'Vérifier la demande' }),
      stepOf('s3', 'l2', 2, { type: 'decision', label: 'Conforme ?' }), stepOf('s4', 'l2', 3, { type: 'end', label: 'Facture émise' }),
      stepOf('s5', 'l1', 3, { type: 'end', label: 'Demande refusée', row: 1 }),
    ],
    flows: [flowOf('f1', 's1', 's2'), flowOf('f2', 's2', 's3'), flowOf('f3', 's3', 's4', { label: '{{share}}' }), flowOf('f4', 's3', 's5', { label: 'non' })],
    value_stream: streamOf({
      flows: { f3: { flow_id: 'f3', share: 0.8, origin: 'entered' }, f4: { flow_id: 'f4', share: 0.2, origin: 'remainder' } },
      main_path: {
        steps: ['s1', 's2', 's3', 's4'], lead_hours: 23, lead_complete: true, work_minutes: 45, work_complete: true, work_ratio: 0.0326,
        segments: [{ step_id: 's2', lead_hours: 16, work_minutes: 15 }, { step_id: 's3', lead_hours: 7, work_minutes: 30 }],
      },
      handoffs: { flows: ['f2'], detailed_steps: {}, count: 1, per_case: null },
    }),
  });
}

/** Every line the presentation of the map says, in French, its no-break spaces made plain. */
function voiceLines(map: Schema<'MapView'>): string[] {
  const names: Names = {
    step: (id) => { const step = map.steps.find((candidate) => candidate.id === id); return step === undefined ? null : { label: step.label, laneId: step.lane_id, code: step.code }; },
    lane: (id) => { const index = map.lanes.findIndex((lane) => lane.id === id); return index < 0 ? null : { name: map.lanes[index]?.name ?? '', tint: index + 1 }; },
    flow: (id) => { const flow = map.flows.find((candidate) => candidate.id === id); return flow === undefined ? null : { text: flow.label ?? '', documents: flow.documents }; },
  };
  const tour = tourOf(map, null);
  return scenesOf(tour).flatMap((scene) => scriptOf(scene, { map, tour, names, t: say('fr'), language: 'fr' }).lines.map(plain));
}

describe('the six sentences that leave the screen, each name carrying the mark of the variable after it (essai 13)', () => {
  it('the BPMN file: a pain point on a document named {{value}}', () => {
    const context: StepContext = {
      laneName: () => 'Comptable', label: 'Extraire la balance', comment: null, documentName: () => '', producerCode: () => null,
      painPoints: [{ use: { document: 'D1', pain_point: 'Retard' }, document: '{{value}}', open: true }], ruleTitle: () => null,
    };
    expect(stepDocumentation({ id: 'CLO-E002', lane: 'CLO-C01', label: 'Extraire la balance' }, context, say('fr')).split('\n')).toContain('Irritant : « {{value}} » : Retard');
  });

  it('the workbook and the PDF of the flow: a lane named {{message}} in a mention of the check', () => {
    const map = sampleMap({
      lanes: [laneOf('l2', 1, { name: '{{message}}' })],
      value_stream: streamOf({ issues: [{ code: 'EFFECTIF_MANQUANT', severity: 'warning', map_id: MAP_ID, step_id: null, lane_id: 'l2' }] }),
      stream_subjects: { l2: { code: 'VIS-C02', label: '{{message}}', source_language: 'fr', map_id: MAP_ID } },
    });
    expect(checkLinesOf(map, 'fr', { language: 'fr', workdayHours: 7, t: say('fr') }).map((line) => line.text)).toEqual(['VIS-C02 {{message}} : Effectif manquant']);
  });

  it('the annex of the rules of the PDF of the project: a rule approved by {{date}}', () => {
    expect(rulesAnnexBlocks(['PRET-001'], RULES, i18next.getFixedT('fr'), 'fr').find((block) => block.kind === 'note')?.text).toBe('Approuvée · Approuvée par {{date}} le 25/11/2026');
  });

  it('the voice, twice: the exit of a decision labelled {{share}}, a handoff from a lane named {{to}}', () => {
    const lines = voiceLines(voiceMap());
    expect(lines).toContain('« {{share}} » : 80 % des dossiers.');
    expect(lines).toContain('Relais : {{to}} → Comptabilité.');
  });

  it('the gap of the comparison: a milestone named {{date}}', () => {
    const milestone = { ...BEFORE_WORKSHOP, name: '{{date}}' };
    expect(plain(sideTitle(sideOf(milestone), 'fr', say('fr')))).toBe(`{{date}} du ${plain(snapshotDate(milestone.created_at, 'fr'))}`);
  });

  it('in Japanese, the date before the name: the annex of the rules and the gap still right', () => {
    const milestone = { ...BEFORE_WORKSHOP, name: '{{date}}' };
    const note = rulesAnnexBlocks(['PRET-001'], RULES, i18next.getFixedT('ja'), 'ja').find((block) => block.kind === 'note')?.text ?? '';
    // The status and the approval joined as facts, by the Japanese middle dot without a space (task 2.22, reprise c).
    expect([plain(note), plain(sideTitle(sideOf(milestone), 'ja', say('ja')))])
      .toEqual([`承認・${plain(formatDay('2026-11-25', 'ja'))} に {{date}} が承認`, `${plain(snapshotDate(milestone.created_at, 'ja'))}の{{date}}`]);
  });

  it('in Czech and Hungarian only, the name of who validated the sheet before the date: a name {{date}} kept', () => {
    const at = '2026-11-25T10:00:00Z';
    const validated = (language: string, key: string) => plain(say(language)(key, { date: formatDate(at, language), name: '{{date}}' }));
    expect([validated('cs', 'sheet.already_validated'), validated('hu', 'sheet.read_validated')]).toEqual([
      `Kartu potvrdil(a) {{date}} dne ${plain(formatDate(at, 'cs'))}.`, `Véglegesített változat: {{date}} (${plain(formatDate(at, 'hu'))}).`,
    ]);
  });
});

describe('a precision between parentheses, through the one pass (essai 15, r2)', () => {
  it('15. aside: a text carrying the mark of the precision, a precision carrying the mark of the text or $t(app.name), written as typed', () => {
    const typed: readonly (readonly [string, string])[] = [['{{note}}', 'x'], ['x', '{{main}}'], ['$t(app.name)', '{{note}}'], ['{{main}}', '$t(app.name)']];
    const written = (language: string) => typed.map(([main, note]) => plain(aside(main, note, say(language))));
    expect([written('fr'), written('ja'), written('zh')]).toEqual([
      ['{{note}} (x)', 'x ({{main}})', '$t(app.name) ({{note}})', '{{main}} ($t(app.name))'],
      ['{{note}}（x）', 'x（{{main}}）', '$t(app.name)（{{note}}）', '{{main}}（$t(app.name)）'],
      ['{{note}} (x)', 'x ({{main}})', '$t(app.name) ({{note}})', '{{main}} ($t(app.name))'],
    ]);
    // The form read directly by the pass gives the same: the pass makes the filling of assembly.ts superfluous, without contradicting it.
    expect(['fr', 'ja', 'zh'].map((language) => typed.map(([main, note]) => plain(say(language)('assembly.aside', { main, note }))))).toEqual(['fr', 'ja', 'zh'].map(written));
  });
});

/** The script files of the interface, as paths from src written with slashes. */
const sourcesOf = (src: string): string[] =>
  readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((path) => /\.tsx?$/.test(path) && !path.split(sep).includes('node_modules')).map((path) => join(src, path));

describe('every instance of the product interpolates in one pass (essai 12, point 5)', () => {
  const options = { name: '{{count}}', count: 5 };
  const expected = 'Le couloir « {{count}} » contient 5 étapes';

  it('12. i18next.t of the product instance, useTranslation in a component, getFixedT of another language', () => {
    expect(plain(i18next.t('deletion.lane_title', options))).toBe(expected);
    const { result } = renderHook(() => useTranslation());
    expect(plain(result.current.t('deletion.lane_title', options))).toBe(expected);
    expect(['en', 'ja', 'zh'].map((language) => plain(i18next.getFixedT(language)('deletion.lane_title', options))))
      .toEqual(['The lane « {{count}} » holds 5 steps', 'レーン「{{count}}」には 5 個のステップがあります', '泳道“{{count}}”包含 5 个步骤']);
  });

  it('the product instance carries the one pass, and so does each instance created in the interface', () => {
    expect(i18next.services.i18nFormat as unknown).toBeInstanceOf(OnePass);
    const src = join(import.meta.dirname, '../..');
    const created = sourcesOf(src).flatMap((file) => readFileSync(file, 'utf8').split('\n').filter((line) => /\bcreateInstance\s*\(/.test(line))
      .map((line) => `${relative(src, file).split(sep).join('/')}: ${line.trim()}`));
    expect(created.length).toBeGreaterThan(1);
    expect(created.filter((line) => !line.includes('.use(OnePass)') && !line.includes('the library alone'))).toEqual([]);
  });

  it('the one pass supposes the settings of the product instance: the marks {{ }}, - and $t( ) with its comma, skipOnVariables, escapeValue false', () => {
    const { prefix, suffix, prefixEscaped, suffixEscaped, unescapePrefix, unescapeSuffix, nestingPrefix, nestingSuffix, nestingPrefixEscaped, nestingSuffixEscaped,
      nestingOptionsSeparator, skipOnVariables, escapeValue } = i18next.options.interpolation ?? {};
    // Every setting named with its value, the escaped forms and the unescape suffix not set: one of them set fails.
    expect({ prefix, suffix, prefixEscaped, suffixEscaped, unescapePrefix, unescapeSuffix, nestingPrefix, nestingSuffix, nestingPrefixEscaped, nestingSuffixEscaped, nestingOptionsSeparator, skipOnVariables, escapeValue })
      .toStrictEqual({
        prefix: '{{', suffix: '}}', prefixEscaped: undefined, suffixEscaped: undefined, unescapePrefix: '-', unescapeSuffix: undefined, nestingPrefix: '$t(', nestingSuffix: ')',
        nestingPrefixEscaped: undefined, nestingSuffixEscaped: undefined, nestingOptionsSeparator: ',', skipOnVariables: true, escapeValue: false,
      });
  });
});

describe('a nested text: in the template only, never in a value, never in a loop (point 7)', () => {
  const instanceOf = async (translation: Record<string, unknown>) => {
    const instance = i18next.createInstance().use(OnePass);
    await instance.init({ lng: 'fr', resources: { fr: { translation } }, interpolation: { escapeValue: false }, returnNull: false });
    return instance;
  };

  it('$t(...) in the template is resolved beside a value; a $t(...) in the value is written as typed', async () => {
    const instance = await instanceOf({ name: 'Zeta', both: '$t(name) : {{value}}' });
    expect(instance.t('both', { value: '$t(name)' })).toBe('Zeta : $t(name)');
  });

  it('a loop between texts is cut beyond five levels, the sentence written up to the cut; a text that nests itself gives nothing in its place', async () => {
    const instance = await instanceOf({ a: '$t(b)', b: '$t(c)', c: 'c $t(a)', a2: 'A $t(b2)', b2: 'B $t(a2)', d: 'x $t(d)' });
    // The library alone overflows the stack on the first, gives 'A B ' on the second and 'x x ' on the third.
    expect([instance.t('a'), instance.t('a2'), instance.t('d')]).toEqual(['c c ', 'A B A B A B ', 'x ']);
  });

  it('a text that nests itself with an empty context is cut at once, as with no context (r1 bis)', async () => {
    const instance = await instanceOf({ d: 'x $t(d)' });
    expect([instance.t('d', { context: '' }), instance.t('d')]).toEqual(['x ', 'x ']);
  });

  it('what a nested group gives: its message in an ordinary call, nothing when the call asks for objects, the mark with a comma as it stands', () => {
    expect([fr('one_pass_test.group_plain'), fr('one_pass_test.group_plain', { returnObjects: true }), fr('one_pass_test.group_comma')])
      .toEqual(["A key 'deletion (fr)' returned an object instead of string. B", 'A  B', 'A $t(deletion, {"returnObjects": true}) B']);
  });

  it('a second instance with the one pass leaves the nested texts of the product instance to it', async () => {
    const other = await instanceOf({ app: { name: 'Autre' }, both: '$t(app.name)' });
    expect([other.t('both'), fr('errors.RESEAU').startsWith(`${PRODUCT_NAME} ne répond pas.`)]).toEqual(['Autre', true]);
  });
});

/** Every text of a language file, by its key: the leaves of its tree. */
const leavesOf = (node: unknown, prefix = ''): (readonly [string, string])[] =>
  typeof node === 'string' ? [[prefix, node]] : typeof node === 'object' && node !== null
    ? Object.entries(node).flatMap(([key, value]) => leavesOf(value, prefix === '' ? key : `${prefix}.${key}`)) : [];

describe('every sentence of the eighteen languages, with ordinary values, reads as with the library alone (essai 14)', () => {
  it('each key of each language file, each of its variables given, the count 3, the default variables left to the configuration', async () => {
    // Both instances are built here, not the product instance: the witness that the product instance carries the pass is the essai 12.
    const folder = join(import.meta.dirname, 'locales');
    const resources = Object.fromEntries(readdirSync(folder).filter((name) => name.endsWith('.json'))
      .map((name) => [name.replace(/\.json$/, ''), { translation: JSON.parse(readFileSync(join(folder, name), 'utf8')) as Record<string, unknown> }]));
    const init = { resources, lng: DEFAULT_LANGUAGE, fallbackLng: DEFAULT_LANGUAGE, interpolation: { escapeValue: false, defaultVariables: { extension: PACKAGE_EXTENSION } }, returnNull: false };
    const library = i18next.createInstance(); // the library alone, the reference of this comparison
    const onePass = i18next.createInstance().use(OnePass);
    await Promise.all([library.init(init), onePass.init(init)]);
    const differing: string[] = [];
    let read = 0;
    for (const language of Object.keys(resources)) {
      // A text without a mark has nothing to write: both give it as it is.
      for (const [key, text] of leavesOf(resources[language]?.translation).filter(([, text]) => text.includes('{{') || text.includes('$t('))) {
        const names = [...text.matchAll(/\{\{(.+?)\}\}/g)].map((match) => (match[1] ?? '').trim()).filter((name) => name !== 'extension');
        const options = { ...Object.fromEntries(names.map((name) => [name, `[${name}]`])), count: 3, lng: language };
        const [before, after] = [library.t(key, options), onePass.t(key, options)];
        read += 1;
        if (before !== after) differing.push(`${language} ${key}: ${before} / ${after}`);
      }
    }
    expect(read).toBeGreaterThan(18 * 300);
    expect(differing).toEqual([]);
  }, 60_000);
});

/** The marks $t(...) with a comma in a text, read by the pattern of the one pass: options or a format would come in it, after a comma. */
const commaMarksOf = (text: string): string[] => [...text.matchAll(MARKS)].flatMap(([mark, , nested]) => (nested?.includes(',') === true ? [mark] : []));

/** The marks $t(...) with a comma in the texts of the JSON files of a folder; how many files and texts were read. */
function commaMarksIn(folder: string): { files: number; read: number; found: string[] } {
  const names = readdirSync(folder).filter((name) => name.endsWith('.json'));
  const found: string[] = [];
  let read = 0;
  for (const name of names) {
    for (const [key, text] of leavesOf(JSON.parse(readFileSync(join(folder, name), 'utf8')))) {
      read += 1;
      for (const mark of commaMarksOf(text)) found.push(`${name} ${key}: ${mark}`);
    }
  }
  return { files: names.length, read, found };
}

describe('the door of the mark with a comma stays shut (r1)', () => {
  it('the door reads the marks as the one pass does: a key with parentheses before the comma does not slip through (r2)', () => {
    expect(['A $t(a(b), c) B', 'x $t(app.name) $t(k, {"x": ")"}) y', '$t(app.name) {{n}}'].map(commaMarksOf)).toEqual([['$t(a(b), c)'], ['$t(k, {"x": ")"})'], []]);
  });

  it('no text of the eighteen language files nor of the fragments has a mark $t(...) with a comma', () => {
    const [locales, fragments] = ['locales', 'fragments'].map((folder) => commaMarksIn(join(import.meta.dirname, folder)));
    expect([locales?.files, locales?.found, fragments?.found]).toEqual([BUNDLED_LANGUAGES.length, [], []]);
    expect([locales?.read ?? 0, fragments?.read ?? 0].map((read) => read > 1000)).toEqual([true, true]);
  });
});
