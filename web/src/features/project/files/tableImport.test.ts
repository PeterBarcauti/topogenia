// tableImport.test.ts
// A table opened as a process (plan 3.1, L5; 3.5 F-95, F-111, F-114): CSV and Excel cells, Visio Data Visualizer, roles with ASCI by default, localised lane and phase headers across scripts, the layers of the language recognised and chosen (3.6, C2), work durations and bounds at the minimal .pmap version (1.2 or 1.4), every output valid against the published JSON schemas; a workbook read in the page within its bounds (CYB-01).

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import ExcelJS from 'exceljs';
import type { Schema } from '../../../api/client.ts';
import { buildMapWorkbook, type MapPicture, workbookSheets } from '../../map/export/workbook.ts';
import { BUNDLED_LANGUAGES, i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import {
  forgedWorkbook, guardRangeWalks, guardRowWalks, RANGED_ROWS, RANGED_WORKBOOKS, row, sharingBytes, spyLoads, stored, zerosDeflated, zipOf, type ForgedEntry,
} from '../../../test/forgedWorkbook.ts';
import { laneOf, mapOf, sampleMap, sheetOf as summaryOf, stepOf, streamOf } from '../../../test/maps.ts';
import { bytesOf } from '../../../test/translations.ts';
import { leadTimeOf, plainText, TableError, tableToPmap, workMinutesOf } from './tableImport.ts';
import { decodeText } from '../../../shared/text/decodeText.ts';
import type { TableLanguages } from './tableLanguage.ts';
import { cellText, csvRows, separatorOf, type TableSheet, workbookSheets as readSheets } from './tableRead.ts';

const t: Translate = (key, options) => i18next.t(key, options);
const schemaDir = join(import.meta.dirname, '..', '..', '..', '..', '..', 'schemas');
const ajv = new Ajv2020({ allErrors: true, strictTypes: false });
const validate12 = ajv.compile(JSON.parse(readFileSync(join(schemaDir, 'pmap-1.2.schema.json'), 'utf8')) as object);
const validate14 = ajv.compile(JSON.parse(readFileSync(join(schemaDir, 'pmap-1.4.schema.json'), 'utf8')) as object);

interface PmapStepSheet {
  readonly duration_minutes?: number;
  readonly duration_min_minutes?: number;
  readonly duration_max_minutes?: number;
  readonly lead_time?: { readonly value: number; readonly unit: string };
}

interface Pmap {
  readonly version: string;
  readonly project: { readonly name: string };
  readonly map: {
    readonly lanes: readonly { id: string; name: string }[];
    readonly steps: readonly { id: string; lane: string; label: string; type?: string; raci?: Record<string, string>; sheet?: PmapStepSheet }[];
    readonly flows: readonly { source: string; target: string; label?: string }[];
  };
  readonly uncertainties?: readonly string[];
}

/** The table read as a .pmap, checked against the published schema of its version (1.2 or 1.4). */
function open(rows: readonly (readonly string[])[], name = 'Achats', letters?: string): Pmap {
  const text = tableToPmap([{ name: 'Feuil1', rows }], name, t, letters);
  const file = JSON.parse(text) as Pmap;
  const check = file.version === '1.4' ? validate14 : validate12;
  expect(check(file), JSON.stringify(check.errors)).toBe(true);
  return file;
}

const label = (file: Pmap, id: string) => file.map.steps.find((step) => step.id === id)?.label;
const flowsOf = (file: Pmap) => file.map.flows.map((flow) => `${label(file, flow.source) ?? ''}>${label(file, flow.target) ?? ''}${flow.label === undefined ? '' : ` (${flow.label})`}`);

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('a CSV read (RFC 4180)', () => {
  it('takes the separator its first line uses most, its quoted fields, their doubled quotes and their line ends', () => {
    expect([separatorOf('a;b;c'), separatorOf('a,b,c'), separatorOf('a\tb'), separatorOf('"a;b",c,d')]).toEqual([';', ',', '\t', ',']);
    expect(csvRows('ID;Étape\r\n1;"Saisir ; vérifier"\n2;"Dire ""oui""\nensuite"\n\n')).toEqual([['ID', 'Étape'], ['1', 'Saisir ; vérifier'], ['2', 'Dire "oui"\nensuite']]);
  });

  it('reads UTF-8, its mark of order left out, or else Windows-1252, as Excel writes it', () => {
    expect(decodeText(new TextEncoder().encode('\uFEFFÉtape;Couloir').buffer, 'fr').text).toBe('Étape;Couloir');
    expect(decodeText(new Uint8Array([0xc9, 0x74, 0x61, 0x70, 0x65]).buffer, 'fr').text).toBe('Étape');
    expect([cellText({ result: 4 }), cellText({ richText: [{ text: 'a' }, { text: 'b' }] }), cellText({ text: 'lien', hyperlink: 'x' }), cellText(null)]).toEqual(['4', 'ab', 'lien', '']);
  });
});

describe('a table of Visio Data Visualizer (plan 3.1, L5)', () => {
  it('opens with its lanes in their order, its shapes as types, its flows and their labels, its phase set aside', () => {
    const file = open([
      ['Process Step ID', 'Process Step Description', 'Next Step ID', 'Connector Label', 'Shape Type', 'Function', 'Phase'],
      ['P1', 'Request received', 'P2', '', 'Start', 'Requester', 'One'],
      ['P2', 'Check the request', 'P3', '', 'Process', 'Manager', 'One'],
      ['P3', 'Complete?', 'P4,P2', 'Yes,No', 'Decision', 'Manager', 'Two'],
      ['P4', 'Request filed', '', '', 'End', 'Clerk', 'Two'],
    ]);
    expect(file.map.lanes.map((lane) => lane.name)).toEqual(['Requester', 'Manager', 'Clerk']);
    expect(file.map.steps.map((step) => step.type ?? 'task')).toEqual(['start', 'task', 'decision', 'end']);
    expect(flowsOf(file)).toEqual(['Request received>Check the request', 'Check the request>Complete?', 'Complete?>Request filed (Yes)', 'Complete?>Check the request (No)']);
    expect(file.uncertainties).toEqual(['La colonne Phase n’a pas d’équivalent sur la carte : elle est laissée de côté.']);
  });

  it('a shape « Start/End » is a start without arrow in, an end otherwise', () => {
    const file = open([['ID', 'Étape', 'Suivant', 'Type'], ['1', 'Début', '2', 'Start/End'], ['2', 'Faire', '3', ''], ['3', 'Fin', '', 'Début/Fin']]);
    expect(file.map.steps.map((step) => step.type ?? 'task')).toEqual(['start', 'task', 'end']);
  });
});

describe('a table written in French (plan 3.1, L5)', () => {
  it('takes the roles of the other lanes, by a column per letter or one column RACI, and the delays in hours, minutes or days', () => {
    const file = open([
      ['ID', 'Étape', 'Couloir', 'Suivant', 'Temps', 'A', 'C', 'RACI'],
      ['1', 'Saisir', 'Demandeur', '2', '2,5', 'Manager', '', ''],
      ['2', 'Valider', 'Manager', '3', '30 min', '', 'RH, Juridique', ''],
      ['3', 'Classer', 'RH', '', '1 j', '', '', 'A : Direction ; I : Demandeur'],
    ]);
    expect(file.map.lanes.map((lane) => lane.name)).toEqual(['Demandeur', 'Manager', 'RH', 'Juridique', 'Direction']);
    const id = (name: string) => file.map.lanes.find((lane) => lane.name === name)?.id ?? '';
    expect(file.map.steps.map((step) => step.raci)).toEqual([{ [id('Manager')]: 'A' }, { [id('RH')]: 'C', [id('Juridique')]: 'C' }, { [id('Direction')]: 'A', [id('Demandeur')]: 'I' }]);
    expect(file.map.steps.map((step) => step.sheet?.lead_time)).toEqual([{ value: 2.5, unit: 'hour' }, { value: 30, unit: 'minute' }, { value: 1, unit: 'day' }]);
  });

  it('says what it guessed or set aside: a key twice, a next step unknown, a type unknown, a delay unreadable, a label missing or too long', () => {
    const file = open([
      ['ID', 'Étape', 'Couloir', 'Suivant', 'Type', 'Temps'],
      ['1', 'x'.repeat(160), 'A', '2,9', 'Rectangle', 'bientôt'],
      ['1', 'Encore', 'A', '', '', ''],
      ['2', '', 'B', '', '', ''],
    ]);
    expect(file.map.steps).toHaveLength(2);
    expect(file.map.steps[0]?.label).toHaveLength(150);
    expect(file.uncertainties).toEqual([
      'Ligne 3 : l’identifiant 1 est déjà pris, la ligne est laissée de côté.',
      'Ligne 2 : l’étape suivante 9 n’est pas dans le tableau, la flèche est laissée de côté.',
      'Ligne 2 : le libellé de l’étape est coupé à 150 caractères.',
      'Ligne 2 : type « Rectangle » inconnu, l’étape devient une tâche.',
      'Ligne 2 : délai « bientôt » illisible (par exemple 2 h, 30 min, 1 j), il est laissé de côté.',
      'Ligne 4 : l’étape n’a pas de libellé, elle porte son identifiant.',
    ]);
  });

  it('refuses a table of no known column, or of no step', () => {
    expect(() => tableToPmap([{ name: 'x', rows: [['Nom', 'Prénom'], ['Martin', 'Léa']] }], 'x', t)).toThrow(TableError);
    expect(() => tableToPmap([{ name: 'x', rows: [['ID', 'Étape', 'Couloir']] }], 'x', t)).toThrow(new TableError('files.table.empty'));
    expect([leadTimeOf('3'), leadTimeOf('4 heures'), leadTimeOf('2 days'), leadTimeOf('vite')]).toEqual([{ value: 3, unit: 'hour' }, { value: 4, unit: 'hour' }, { value: 2, unit: 'day' }, null]);
  });
});

describe('the workbook the application exports, read again (plan 3.1, L5)', () => {
  it('gives back its lanes, steps, types, flows, labels and roles', () => {
    const map = sampleMap({ raci: [{ step_id: 's2', lane_id: 'l2', role: 'C' }] });
    const sheets = workbookSheets(map, 'fr', t).map((sheet) => ({ name: sheet.name, rows: [sheet.headers, ...sheet.rows.map((row) => row.map(String))] }));
    const file = JSON.parse(tableToPmap(sheets, 'Visites', t)) as Pmap;
    expect(validate12(file), JSON.stringify(validate12.errors)).toBe(true);
    expect(file.map.lanes.map((lane) => lane.name)).toEqual(['Commercial', 'Comptabilité']);
    expect(file.map.steps.map((step) => [step.label, step.type ?? 'task'])).toEqual([
      ['Demande reçue', 'start'], ['Vérifier la demande', 'task'], ['Conforme ?', 'decision'], ['Facture émise', 'end'],
    ]);
    expect(flowsOf(file)).toEqual(['Demande reçue>Vérifier la demande', 'Vérifier la demande>Conforme ?', 'Conforme ?>Vérifier la demande (non)', 'Conforme ?>Facture émise (oui)']);
    const checked = file.map.steps.find((step) => step.label === 'Vérifier la demande');
    expect(checked?.raci).toEqual({ [file.map.lanes.find((lane) => lane.name === 'Comptabilité')?.id ?? '']: 'C' });
  });
});

describe('the workbook of a map set to ACI whose step carries an S, read again (3.7, E.4, review m2)', () => {
  /** The sample map with a third lane: the task s2 of l1 is consulted by l2 and supported by l3, the S outside the letters of the map. */
  const carried = () => {
    const sample = sampleMap();
    return sampleMap({ lanes: [...sample.lanes, laneOf('l3', 2, { name: 'Direction' })], raci: [{ step_id: 's2', lane_id: 'l2', role: 'C' }, { step_id: 's2', lane_id: 'l3', role: 'S' }] });
  };
  const rolesRead = (letters?: string) => {
    const map = carried();
    expect(map.raci_letters).toBe('ACI');
    const sheets = workbookSheets(map, 'fr', t).map((sheet) => ({ name: sheet.name, rows: [sheet.headers, ...sheet.rows.map((row) => row.map(String))] }));
    expect(sheets[0]?.rows[0]).toContain('Soutient');
    const file = JSON.parse(tableToPmap(sheets, 'Visites', t, letters)) as Pmap;
    expect(validate12(file), JSON.stringify(validate12.errors)).toBe(true);
    const names = new Map(file.map.lanes.map((lane) => [lane.id, lane.name]));
    const roles = Object.entries(file.map.steps.find((step) => step.label === 'Vérifier la demande')?.raci ?? {}).map(([lane, role]) => `${role} ${names.get(lane) ?? ''}`);
    return { roles, uncertainties: file.uncertainties ?? [] };
  };

  it('keeps its S, at its lane, when the reading takes the four letters: opened from Home', () => {
    expect(rolesRead()).toEqual({ roles: ['S Direction', 'C Comptabilité'], uncertainties: [] });
  });

  it('read with the letters of the map, the S is set aside and said, never dropped in silence, the other roles kept: the host refuses a file that carries a letter outside its own', () => {
    expect(rolesRead('ACI')).toEqual({ roles: ['C Comptabilité'], uncertainties: ['Ligne 3 : le rôle S n’est pas utilisé dans cette installation, il est laissé de côté.'] });
  });
});

describe('what the host would refuse, set aside and said (plan 3.1, E11)', () => {
  it('keeps S by default when opened from Home without map letters (F-95), and restricts to ACI when told', () => {
    const rows = [['ID', 'Étape', 'Couloir', 'A', 'S', 'RACI'], ['1', 'Saisir', 'Visites', 'Direction, Finance', 'RH', 'C : Juridique\r\nI : Visites\r\nqui ?']];
    const restricted = open(rows, 'Achats', 'ACI');
    const id = (name: string) => restricted.map.lanes.find((lane) => lane.name === name)?.id ?? '';
    expect(restricted.map.steps[0]?.raci).toEqual({ [id('Direction')]: 'A', [id('Juridique')]: 'C' });
    expect(restricted.uncertainties).toEqual([
      'Ligne 2 : le rôle S n’est pas utilisé dans cette installation, il est laissé de côté.',
      'Ligne 2 : plus d’un approbateur (A) ; une étape n’en prend qu’un.',
      'Ligne 2 : « qui ? » ne se lit pas comme un rôle RACI (écrire par exemple « A : Direction »), il est laissé de côté.',
    ]);
    const fromHome = JSON.parse(tableToPmap([{ name: 'Feuil1', rows }], 'Achats', t)) as Pmap;
    expect(validate12(fromHome), JSON.stringify(validate12.errors)).toBe(true);
    const homeId = (name: string) => fromHome.map.lanes.find((lane) => lane.name === name)?.id ?? '';
    expect(fromHome.map.steps[0]?.raci).toEqual({ [homeId('Direction')]: 'A', [homeId('RH')]: 'S', [homeId('Juridique')]: 'C' });
    expect(fromHome.uncertainties).not.toContain('Ligne 2 : le rôle S n’est pas utilisé dans cette installation, il est laissé de côté.');
  });

  it('cuts what it quotes in an uncertainty, a delay out of the format, a key made label, and spaces a tag made by a control character', () => {
    const file = open([['ID', 'Étape', 'Couloir', 'Type', 'Temps'], ['k'.repeat(200), '', 'A', 'x'.repeat(600), '200000'], ['2', 'Fin', 'A', 'constructor', '']]);
    expect(file.uncertainties?.every((text) => text.length <= 500)).toBe(true);
    expect([file.map.steps[0]?.label.length, file.map.steps[0]?.sheet, file.map.steps[1]?.type]).toEqual([150, undefined, undefined]);
    expect(file.uncertainties?.filter((text) => text.includes('inconnu'))).toHaveLength(2);
    expect([plainText('x<\u0007b'), plainText('<b>Gras</b>'), leadTimeOf('1'.repeat(400)), leadTimeOf('100000 min')]).toEqual(['x< b', 'Gras', null, { value: 100000, unit: 'minute' }]);
  });

  it('names the line of the file after empty rows, and reads a duration and a date of Excel', () => {
    const rows = csvRows('ID;Étape;Couloir;Type\n\n1;Saisir;A;Rectangle\n\n\n');
    expect(rows).toEqual([['ID', 'Étape', 'Couloir', 'Type'], [], ['1', 'Saisir', 'A;'.slice(0, 1), 'Rectangle']]);
    expect(open(rows).uncertainties).toEqual(['Ligne 3 : type « Rectangle » inconnu, l’étape devient une tâche.']);
    expect([cellText(new Date(Date.UTC(1899, 11, 30, 2, 30))), cellText(new Date(Number.NaN)), cellText(new Date(Date.UTC(2026, 10, 6)))]).toEqual(['2.5 h', '', '2026-11-06']);
  });

  it('reads the workbook it exports in an interface of another script, and never takes an empty header for a column', async () => {
    await loadLanguage('ru');
    await i18next.changeLanguage('ru');
    expect(t('raci.column_code')).toBe('Код');
    const sheets = workbookSheets(sampleMap(), 'fr', t).map((sheet) => ({ name: sheet.name, rows: [sheet.headers, ...sheet.rows.map((row) => row.map(String))] }));
    const file = JSON.parse(tableToPmap(sheets, 'Visites', t)) as Pmap;
    expect([file.map.steps.length, file.map.flows.length]).toEqual([4, 4]);
    const csv = JSON.parse(tableToPmap([{ name: 'x', rows: [['ID', 'Etape', 'Couloir', 'Next', ''], ['1', 'A', 'L', '2', ''], ['2', 'B', 'L', '', '']] }], 'x', t)) as Pmap;
    expect(csv.map.flows).toHaveLength(1);
  });
});

describe('localised lane and phase headers across languages (3.5, F-114)', () => {
  it('recognises the lane and phase column names shown by the interface in German, Italian, Czech, Japanese and Spanish', async () => {
    const cases: readonly [string, readonly string[], string][] = [
      ['de', ['Schritt', 'Bahn', 'Phase'], 'Die Spalte Phase hat auf der Karte keine Entsprechung: Sie wurde beiseitegelassen.'],
      ['it', ['Fase', 'Corsia', 'Phase'], 'La colonna Phase non ha equivalente sulla mappa: è stata tralasciata.'],
      ['cs', ['Krok', 'Dráha', 'Fáze'], 'Sloupec Fáze nemá v mapě obdobu: byl ponechán stranou.'],
      ['ja', ['ステップ', 'レーン', 'フェーズ'], '「フェーズ」列はマップに対応するものがないため、使っていません。'],
      ['es', ['Paso', 'Carril', 'Fase'], 'La columna Fase no tiene equivalente en el mapa: se ha dejado de lado.'],
    ];
    for (const [lang, header, expectedPhaseDoubt] of cases) {
      await loadLanguage(lang);
      await i18next.changeLanguage(lang);
      const file = open([header, ['Step A', 'Sales', 'P1']]);
      expect(file.map.lanes.map((lane) => lane.name)).toEqual(['Sales']);
      expect(file.map.steps.map((step) => step.label)).toEqual(['Step A']);
      expect(file.uncertainties).toEqual([expectedPhaseDoubt]);
    }
  });
});

describe('the layers of the languages of a table (plan III.C, C2)', () => {
  it('Code | Step | 担当 | Type | Next, Japanese chosen under a French interface, is read with its lane column and its types 判断 and 待ち', async () => {
    await loadLanguage('ja');
    const rows = [['Code', 'Step', '担当', 'Type', 'Next'], ['1', '貸出受付', 'L1', '判断', '2'], ['2', '書類確認', 'L2', '待ち', '']];
    const file = JSON.parse(tableToPmap([{ name: 'Feuil1', rows }], 'Achats', t, 'ASCI', { interface: 'fr', chosen: 'ja' })) as Pmap;
    expect(validate12(file), JSON.stringify(validate12.errors)).toBe(true);
    expect(file.map.lanes.map((lane) => lane.name)).toEqual(['L1', 'L2']);
    expect(file.map.steps.map((step) => step.type ?? 'task')).toEqual(['decision', 'wait']);
    expect(flowsOf(file)).toEqual(['貸出受付>書類確認']);
    // As the 3.5 reads it: the lane by default, the types unknown.
    expect(open(rows).map.lanes.map((lane) => lane.name)).toEqual([t('files.table.default_lane')]);
  });

  it('a column named by the actor label after the lane column of the 3.5 leaves it the lane, on its left or on its right', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    for (const header of [['ID', 'ステップ', '担当', 'レーン'], ['ID', 'ステップ', 'レーン', '担当']]) {
      const lane = header.indexOf('レーン');
      const rows = [header, ['1', '貸出受付', '', ''], ['2', '確認', '', '']].map((cells, index) => (index === 0 ? cells : cells.map((cell, column) => (column === lane ? `L${String(index)}` : column === 5 - lane ? 'P' : cell))));
      const file = JSON.parse(tableToPmap([{ name: 'Feuil1', rows }], 'Achats', t, 'ASCI', { interface: 'ja' })) as Pmap;
      expect([header.join(' | '), file.map.lanes.map((item) => item.name)]).toEqual([header.join(' | '), ['L1', 'L2']]);
    }
  });
});

describe('work duration and duration bounds in table import (3.5, F-111)', () => {
  it('keeps .pmap 1.2 for work duration alone and emits .pmap 1.4 when a step carries shortest or longest duration bounds', async () => {
    expect([workMinutesOf('15'), workMinutesOf('15,555 min'), workMinutesOf('0,25 h'), workMinutesOf('100001'), workMinutesOf('1 j')]).toEqual([15, 15.56, 15, null, null]);
    const onlyWork = open([
      ['ID', 'Étape', 'Couloir', 'Travail', 'Temps'],
      ['1', 'Saisir', 'Commercial', '12,5', '2 h'],
      ['2', 'Valider', 'Finance', '0,5 h', '1 j'],
    ]);
    expect(onlyWork.version).toBe('1.2');
    expect(onlyWork.map.steps.map((step) => step.sheet)).toEqual([
      { duration_minutes: 12.5, lead_time: { value: 2, unit: 'hour' } },
      { duration_minutes: 30, lead_time: { value: 1, unit: 'day' } },
    ]);

    await loadLanguage('de');
    await i18next.changeLanguage('de');
    const withBounds = open([
      ['ID', 'Schritt', 'Bahn', t('sheet.duration'), t('sheet.duration_min'), t('sheet.duration_max'), t('sheet.lead_time')],
      ['1', 'Prüfen', 'Vertrieb', '20', '10', '35', '4 h'],
      ['2', 'Freigeben', 'Finanzen', '', '5 min', '0,25 h', ''],
    ]);
    expect(withBounds.version).toBe('1.4');
    expect(withBounds.map.steps.map((step) => step.sheet)).toEqual([
      { duration_minutes: 20, duration_min_minutes: 10, duration_max_minutes: 35, lead_time: { value: 4, unit: 'hour' } },
      { duration_min_minutes: 5, duration_max_minutes: 15 },
    ]);
    expect(withBounds.uncertainties).toBeUndefined();
  });

  it('sets aside unreadable durations, unordered bounds and durations on non-content steps, and tells each uncertainty', () => {
    const file = open([
      ['ID', 'Étape', 'Couloir', 'Type', 'Durée par exécution', 'Durée la plus courte', 'Durée la plus longue'],
      ['1', 'Début', 'Accueil', 'Start', '10', '', ''],
      ['2', 'Analyser', 'Étude', 'Task', '20', '25', '15'],
      ['3', 'Arbitrer', 'Direction', 'Decision', '', '30', '10'],
      ['4', 'Clore', 'Accueil', 'Task', 'bientôt', '', '200000'],
    ]);
    expect(file.version).toBe('1.2');
    expect(file.map.steps.map((step) => step.sheet)).toEqual([
      undefined,
      { duration_minutes: 20 },
      undefined,
      undefined,
    ]);
    expect(file.uncertainties).toEqual([
      'Ligne 2 : un début, une fin ou un losange ET ou OU inclusif ne porte pas de durée de travail, elle est laissée de côté.',
      'Ligne 3 : les bornes de durée ne sont pas dans l’ordre (la plus courte au plus égale à la durée et à la plus longue), la borne incohérente est laissée de côté.',
      'Ligne 4 : les bornes de durée ne sont pas dans l’ordre (la plus courte au plus égale à la durée et à la plus longue), la borne incohérente est laissée de côté.',
      'Ligne 5 : durée de travail « bientôt » illisible (par exemple 15, 15 min, 0,5 h), elle est laissée de côté.',
      'Ligne 5 : durée de travail « 200000 » illisible (par exemple 15, 15 min, 0,5 h), elle est laissée de côté.',
    ]);
  });
});

const MEGABYTE = 1024 * 1024;
const header = row(1, ['A1', 'ID'], ['B1', 'Étape']);

describe('a workbook refused before it is read whole in the page (CYB-01)', () => {
  let unguard: () => void = () => undefined;
  let loads: ReturnType<typeof spyLoads> | null = null;
  beforeEach(() => {
    unguard = guardRowWalks();
    loads = spyLoads();
  });
  afterEach(() => {
    unguard();
    loads?.mockRestore();
  });

  it('a row numbered in the millions or the billions: refused without walking the sheet, in less than a second', async () => {
    expect((await readSheets(forgedWorkbook([{ name: 'Feuil1', rows: header }])))[0]?.rows).toEqual([['ID', 'Étape']]);
    for (const number of [50_000_000, 3_000_000_000]) {
      const started = performance.now();
      await expect(readSheets(forgedWorkbook([{ name: 'Feuil1', rows: header + row(number, [`A${String(number)}`, 'X']) }]))).rejects.toThrow(new TableError('files.unreadable'));
      expect(performance.now() - started).toBeLessThan(1000);
    }
  });

  it('a row past 20 001 or a cell past the column 202 (GT) refused; a sheet at both bounds read', async () => {
    const sheets = await readSheets(forgedWorkbook([{ name: 'Feuil1', rows: row(1, ['A1', 'ID'], ['GT1', 'Fin']) + row(20_001, ['A20001', 'X']) }]));
    expect([sheets[0]?.rows.length, sheets[0]?.rows[0]?.length, sheets[0]?.rows[20_000]]).toEqual([20_001, 202, ['X']]);
    for (const rows of [header + row(20_002, ['A20002', 'X']), row(1, ['A1', 'ID'], ['GU1', 'Fin']), header + row(2, ['XFD2', 'X'])])
      await expect(readSheets(forgedWorkbook([{ name: 'Feuil1', rows }]))).rejects.toThrow(new TableError('files.unreadable'));
  });

  it('a file over 10 MB: refused by its size before exceljs reads it', async () => {
    await expect(readSheets(new ArrayBuffer(10 * MEGABYTE + 1))).rejects.toThrow(new TableError('files.open_too_large', { max: 10 }));
    expect(loads).not.toHaveBeenCalled();
  });

  it('an archive of more than 10 000 entries, or whose entries inflate past 64 MB, even when its directory declares less: refused before exceljs reads it', async () => {
    const bomb = await zerosDeflated(64 * MEGABYTE + 1);
    const half = await zerosDeflated(32 * MEGABYTE + 1);
    const entry = (name: string, packed: Uint8Array, size: number): ForgedEntry => ({ name, method: 8, packed, size, crc: 0 });
    const sheet = [{ name: 'Feuil1', rows: header }];
    const refused = [
      forgedWorkbook(sheet, [entry('xl/media/image1.bin', bomb, 64 * MEGABYTE + 1)]),
      forgedWorkbook(sheet, [entry('xl/media/image1.bin', half, 32 * MEGABYTE + 1), entry('xl/media/image2.bin', half, 32 * MEGABYTE + 1)]),
      forgedWorkbook(sheet, [entry('xl/media/image1.bin', bomb, 1024)]),
      zipOf(Array.from({ length: 10_001 }, (_, index) => stored(`xl/media/part${String(index)}.bin`, ''))),
    ];
    for (const bytes of refused) await expect(readSheets(bytes)).rejects.toThrow(new TableError('files.unreadable'));
    expect(loads).not.toHaveBeenCalled();
  });
});

describe('a workbook within its bounds, read as before (CYB-01)', () => {
  it('each row at its number, an empty row kept empty, rich text, the result of a formula and a date read as text', async () => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Étapes');
    sheet.addRow(['ID', 'Étape', 'Couloir']);
    sheet.getRow(3).values = ['1', 'Saisir', 'Commercial'];
    sheet.getRow(4).values = ['2', { richText: [{ text: 'Val' }, { text: 'ider' }] }, { formula: 'UPPER("rh")', result: 'RH' }];
    sheet.getRow(5).getCell(1).value = new Date(Date.UTC(2026, 10, 6));
    expect(await readSheets(await bytesOf(book))).toEqual([
      { name: 'Étapes', rows: [['ID', 'Étape', 'Couloir'], [], ['1', 'Saisir', 'Commercial'], ['2', 'Valider', 'RH'], ['2026-11-06']] },
    ]);
  });

  it('an archive whose entries are deflated or stored as they are reads the same rows', async () => {
    const sheets = [{ name: 'Feuil1', rows: header + row(2, ['A2', '1'], ['B2', 'Saisir']) }];
    for (const bytes of [forgedWorkbook(sheets), forgedWorkbook(sheets, [], stored)]) expect((await readSheets(bytes))[0]?.rows).toEqual([['ID', 'Étape'], ['1', 'Saisir']]);
  });
});

/** The rows of the first sheet of a ranged workbook, and whether they were read in less than a second. */
const readIn = async (name: keyof typeof RANGED_WORKBOOKS) => {
  const started = performance.now();
  const sheets = await readSheets(RANGED_WORKBOOKS[name]);
  return { rows: sheets[0]?.rows, fast: performance.now() - started < 1000 };
};

/** Guards the four places where exceljs develops a range, and counts its loads, for each test of a describe. */
function guarded(): () => ReturnType<typeof spyLoads> | null {
  let unguard: () => void = () => undefined;
  let loads: ReturnType<typeof spyLoads> | null = null;
  beforeEach(async () => {
    await readSheets(forgedWorkbook([{ name: 'Feuil1', rows: header }]));
    unguard = guardRangeWalks();
    loads = spyLoads();
  });
  afterEach(() => {
    unguard();
    loads?.mockRestore();
  });
  return () => loads;
}

describe('the ranges exceljs would develop cell by cell at its load, neutralized before it (CYB-01, second reading)', () => {
  const loads = guarded();

  it('widths of columns past the grid, a validation or a defined name over the whole grid: the rows read in less than a second', async () => {
    for (const name of ['colsBeyondTheGrid', 'validationOfTheGrid', 'nameOfTheGrid'] as const) expect(await readIn(name), name).toEqual({ rows: RANGED_ROWS, fast: true });
  });

  it('a width on A:XFD, a list on a whole column, a name on a whole column: read in less than a second', async () => {
    for (const name of ['colsOfTheGrid', 'validationOfAColumn', 'nameOfAColumn'] as const) expect(await readIn(name), name).toEqual({ rows: RANGED_ROWS, fast: true });
  });

  it('an archive two of whose entries share their bytes, the overlap of a bomb: refused before exceljs reads it', async () => {
    const parts = zipOf([stored('xl/media/image1.bin', 'x'.repeat(1024)), stored('xl/media/image2.bin', 'y'.repeat(1024))]);
    await expect(readSheets(sharingBytes(parts, 1, 0))).rejects.toThrow(new TableError('files.unreadable'));
    expect(loads()).not.toHaveBeenCalled();
  });
});

describe('the cells of a merge read as before, by a copy bounded by the grid (CYB-01, third reading)', () => {
  guarded();

  it('a lane merged over three rows of steps names each of them, as before', async () => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Étapes');
    [['ID', 'Étape', 'Couloir'], ['1', 'Saisir', 'Commercial'], ['2', 'Valider'], ['3', 'Classer']].forEach((cells) => sheet.addRow(cells));
    sheet.mergeCells('C2:C4');
    const sheets = await readSheets(await bytesOf(book));
    expect(sheets[0]?.rows).toEqual([['ID', 'Étape', 'Couloir'], ['1', 'Saisir', 'Commercial'], ['2', 'Valider', 'Commercial'], ['3', 'Classer', 'Commercial']]);
    const file = JSON.parse(tableToPmap(sheets, 'Achats', t)) as Pmap;
    expect([file.map.lanes.map((lane) => lane.name), new Set(file.map.steps.map((step) => step.lane)).size]).toEqual([['Commercial'], 1]);
  });

  it('a merge of the whole grid, clipped to its 20 001 rows and 202 cells, each given its first text; 5 000 ordinary merges: each in less than a second', async () => {
    const whole = await readIn('mergeOfTheGrid');
    expect([whole.fast, whole.rows?.length, whole.rows?.[20_000]?.length, whole.rows?.every((cells) => cells.length === 202 && cells.every((cell) => cell === 'ID'))]).toEqual([true, 20_001, 202, true]);
    const many = await readIn('manyMerges');
    expect([many.fast, many.rows?.length, many.rows?.[2], many.rows?.[5001]]).toEqual([true, 5002, ['L3', 'L3'], ['L5002', 'L5002']]);
    expect((await readIn('ordinaryMerge')).rows).toEqual([['ID', 'Étape', '', ''], ['1', 'Saisir', '', '']]);
  });

  it('a merge past the grid clipped to it, one wholly outside it passed over; merges that overlap refused as exceljs refused them, in less than a second', async () => {
    const rows = row(1, ['A1', 'ID'], ['B1', 'Étape']) + row(20_000, ['C20000', 'Fin']);
    const past = await readSheets(forgedWorkbook([{ name: 'Feuil1', rows, after: '<mergeCells count="3"><mergeCell ref="C20000:C20005"/><mergeCell ref="GS1:GV1"/><mergeCell ref="A30000:B30001"/></mergeCells>' }]));
    expect([past[0]?.rows.length, past[0]?.rows[20_000]?.[2], past[0]?.rows[0]?.length]).toEqual([20_001, 'Fin', 202]);
    const overlap = forgedWorkbook([{ name: 'Feuil1', rows: header, after: '<mergeCells count="2"><mergeCell ref="A1:B2"/><mergeCell ref="B2:C3"/></mergeCells>' }]);
    const started = performance.now();
    for (const bytes of [overlap, RANGED_WORKBOOKS.overlappingMerges]) await expect(readSheets(bytes)).rejects.toThrow(new TableError('files.unreadable'));
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

/** The reference of the 648 readings of the 3.5 (workbookReadings.test.ts), read here and never written. */
const READINGS_FILE = join(import.meta.dirname, '../../../test/oracle/workbook-readings.json');
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');

/** The map of the reference of the 648 readings, as workbookReadings.test.ts writes it: the same workbooks, so the same readings. */
function referenceMap(letters: string): Schema<'MapView'> {
  const stream = (id: string, overrides: Partial<Schema<'StepStream'>>): Schema<'StepStream'> => ({
    step_id: id, throughput: null, entry: null, entry_volume: null, inflows: [], opened_by: null, executions: null, basis: 'none', work_minutes: null,
    work_origin: 'none', lead_hours: null, lead_origin: 'none', expected_lead_hours: null, work_per_case_minutes: null, charge_hours: null, fte: null,
    human: true, from_draft: false, ...overrides,
  });
  return mapOf({
    lanes: [laneOf('l1', 0, { name: 'Commercial', translations: { en: 'Sales' } }), laneOf('l2', 1, { name: 'Comptabilité', type: 'department' })],
    steps: [
      stepOf('s1', 'l1', 0, { type: 'start', label: 'Demande reçue' }),
      stepOf('s2', 'l1', 1, { label: 'Vérifier la demande', translations: { en: 'Check the request' }, sheet: summaryOf({ duration_minutes: 20, duration_min_minutes: 10, duration_max_minutes: 35 }) }),
      stepOf('s3', 'l2', 2, { label: 'Valider', sheet: summaryOf({ duration_minutes: 45 }) }),
      stepOf('s4', 'l2', 3, { type: 'end', label: 'Facture émise' }),
    ],
    flows: [
      { id: 'f1', source_step_id: 's1', target_step_id: 's2', label: null, documents: [], version: 1, translations: {} },
      { id: 'f2', source_step_id: 's2', target_step_id: 's3', label: 'oui', documents: [], version: 1, translations: { en: 'yes' } },
      { id: 'f3', source_step_id: 's3', target_step_id: 's4', label: null, documents: [], version: 1, translations: {} },
    ],
    raci_letters: letters,
    raci: [
      { step_id: 's2', lane_id: 'l2', role: 'A' }, { step_id: 's2', lane_id: 'l2', role: 'C' }, { step_id: 's3', lane_id: 'l1', role: 'I' },
      ...(letters.includes('S') ? [{ step_id: 's3', lane_id: 'l1', role: 'S' as const }] : []),
    ],
    value_stream: streamOf({
      steps: {
        s2: stream('s2', { throughput: 141.5, executions: 141.5, basis: 'per_case', work_minutes: 20, work_origin: 'sheet', lead_hours: 14, lead_origin: 'sheet', work_per_case_minutes: 20 }),
        s3: stream('s3', { throughput: 141.5, executions: 141.5, basis: 'per_case', work_minutes: 45, work_origin: 'sheet', lead_hours: 2, lead_origin: 'sheet', work_per_case_minutes: 45 }),
      },
    }),
  });
}

/** The sheets of an exported workbook as the import reads them, with the picture of the map as its last sheet when given. */
async function exportedSheets(map: Schema<'MapView'>, language: string, translate: Translate, picture?: MapPicture) {
  const blob = await buildMapWorkbook(workbookSheets(map, language, translate, true), { title: 'Visits', classification: 'Internal' }, { header: null, letters: {} }, picture);
  const bytes = Buffer.from(await blob.arrayBuffer());
  return readSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

type ReadMap = Pmap['map'];
/** What a reading gave, as the reference keeps it: the map of the workbook whole, then of its sheet of the value stream alone, null when refused. */
function readingsOf(sheets: readonly TableSheet[], translate: Translate, letters: string, languages?: TableLanguages): (ReadMap | null)[] {
  return [sheets, sheets.slice(3, 4)].map((part) => {
    try {
      return (JSON.parse(tableToPmap(part, 'Reading', translate, letters, languages)) as Pmap).map;
    } catch {
      return null;
    }
  });
}

/** What the 3.5 read and the path of the application lost: a lane but the one by default, a step with its lane, its type, its durations and its roles, an arrow. */
function lost(before: ReadMap | null, after: ReadMap | null, byDefault: string): string[] {
  if (before === null) return [];
  if (after === null) return ['refused'];
  const laneName = (map: ReadMap, id: string) => map.lanes.find((lane) => lane.id === id)?.name ?? id;
  const label = (map: ReadMap, id: string) => map.steps.find((step) => step.id === id)?.label ?? id;
  const losses = before.lanes.filter((lane) => lane.name !== byDefault && !after.lanes.some((other) => other.name === lane.name)).map((lane) => `lane ${lane.name}`);
  for (const step of before.steps) {
    const kept = after.steps.find((other) => other.label === step.label);
    const lane = laneName(before, step.lane);
    const same = kept !== undefined && (lane === byDefault || lane === laneName(after, kept.lane)) && (step.type === undefined || step.type === kept.type)
      && Object.entries(step.sheet ?? {}).every(([key, value]) => JSON.stringify(kept.sheet?.[key as keyof PmapStepSheet]) === JSON.stringify(value))
      && Object.entries(step.raci ?? {}).every(([id, letter]) => Object.entries(kept.raci ?? {}).some(([other, mine]) => mine === letter && laneName(after, other) === laneName(before, id)));
    if (!same) losses.push(`step ${step.label}`);
  }
  // An arrow without a label in the 3.5 is kept with or without one: a label found since is a gain.
  const arrowsOf = (map: ReadMap, labelled: boolean) => map.flows.map((flow) => `${label(map, flow.source)}>${label(map, flow.target)}${labelled && flow.label !== undefined ? `:${flow.label}` : ''}`);
  const now = new Set([...arrowsOf(after, true), ...arrowsOf(after, false)]);
  return [...losses, ...arrowsOf(before, true).filter((arrow) => !now.has(arrow)).map((arrow) => `arrow ${arrow}`)];
}

describe('the workbooks the application exports, read by the path of the application (3.6, C2)', () => {
  it('nothing the 3.5 read is lost: each step, lane, arrow and duration of the 648 reference readings is still there with the languages given; gains allowed', async () => {
    const reference = JSON.parse(readFileSync(READINGS_FILE, 'utf8')) as { readings: Record<string, Record<string, { sha: string } | undefined> | undefined> };
    for (const language of BUNDLED_LANGUAGES) await loadLanguage(language);
    const translate = (language: string): Translate => (key, options) => i18next.getFixedT(language)(key, options);
    const problems: string[] = [];
    for (const language of BUNDLED_LANGUAGES) {
      await i18next.changeLanguage(language);
      for (const [setting, letters] of [['RACI', 'ACI'], ['RASCI', 'ASCI']] as const) {
        const sheets = await exportedSheets(referenceMap(letters), language, translate(language));
        for (const reader of BUNDLED_LANGUAGES) {
          const where = `${language} ${setting} under ${reader}`;
          const before = readingsOf(sheets, translate(reader), letters);
          if (sha(JSON.stringify(before)) !== reference.readings[`${language} ${setting}`]?.[reader]?.sha) problems.push(`${where}: not the reading of the reference`);
          const after = readingsOf(sheets, translate(reader), letters, { interface: reader });
          for (const [index, part] of ['whole', 'stream'].entries()) problems.push(...lost(before[index] ?? null, after[index] ?? null, translate(reader)('files.table.default_lane')).map((loss) => `${where}, ${part}: ${loss}`));
        }
      }
    }
    await i18next.changeLanguage('fr');
    expect(problems).toEqual([]);
  }, 600_000);

  it('a workbook whose last sheet is « Carte », a picture under a single cell (task 2.9), is read again as without it, with and without the languages', async () => {
    const picture = {
      name: 'Carte', width: 640, height: 320,
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    };
    const [plain, pictured] = await Promise.all([exportedSheets(referenceMap('ASCI'), 'fr', t), exportedSheets(referenceMap('ASCI'), 'fr', t, picture)]);
    expect([pictured.map((sheet) => sheet.name), pictured.at(-1)?.rows[0]?.[0]]).toEqual([[...plain.map((sheet) => sheet.name), 'Carte'], 'Internal']);
    for (const languages of [undefined, { interface: 'fr' }]) {
      const file = tableToPmap(pictured, 'Visites', t, 'ASCI', languages);
      expect(file).toBe(tableToPmap(plain, 'Visites', t, 'ASCI', languages));
      expect([(JSON.parse(file) as Pmap).map.steps.length, (JSON.parse(file) as Pmap).map.flows.length]).toEqual([4, 3]);
    }
  });
});
