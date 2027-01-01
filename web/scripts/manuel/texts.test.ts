// texts.test.ts
// Lot 8, task 8.6: the texts the captures of the manual type are one file per language (texts/<code>.json), read with the file of the interface, both required; the French and English texts are those of the 3.5 captures, word for word, but the prefix of the English rules (LEAVE since the 3.6); the texts of the 3.6 captures are under one key; the codes are Latin letters; the prefix of the rule numbers is read in the file; the name of a shared file is read on the model of its status, the compliant flow of the target state by its two ends and the label of the sample; no FRENCH nor code of a language is written in the scripts.

import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

type Module = typeof import('./texts.ts');

const HERE = import.meta.dirname;
const TEXTS = join(HERE, 'texts');
const LOCALES = join(HERE, '..', '..', 'src', 'shared', 'i18n', 'locales');
const jsonNames = (folder: string): string[] => readdirSync(folder).filter((name) => name.endsWith('.json')).map((name) => name.replace(/\.json$/, '')).sort();
/** The languages of the captures, the files of texts/; the languages of the interface, the files of locales/. */
const LANGUAGES = jsonNames(TEXTS);
const INTERFACE = jsonNames(LOCALES);
/**
 * The name of the product, the format of a .pmap and the extension of a shared file: read in the interface file of each
 * language of the captures, one name for all of them, never written here.
 */
const PRODUCTS = [...new Set(LANGUAGES.filter((language) => INTERFACE.includes(language))
  .map((language) => (JSON.parse(readFileSync(join(LOCALES, `${language}.json`), 'utf8')) as { app: { name: string } }).app.name.toLowerCase()))];
const PRODUCT = PRODUCTS[0] ?? '';

/** The script of the texts as the captures load it, MANUEL_LANG given or not: a new instance each time. */
async function loaded(language: string | undefined): Promise<Module> {
  vi.resetModules();
  vi.stubEnv('MANUEL_LANG', language);
  return import('./texts.ts');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

type RulesFile = { name: string; body: unknown };
/** What the captures type in a language: the codes, the replies pasted, the texts typed, the rules files loaded. */
type Typed = {
  codes: string[]; proposal: unknown; prompt: string; analysis: unknown; commandBar: string; profile: string; collection: string;
  document: string; milestones: string[]; rules: { first: RulesFile; second: RulesFile; unknown: string }; sharedLabel: string;
};

function typed(texts: Module): Typed {
  const file = (one: { name: string; buffer: Buffer }): RulesFile => ({ name: one.name, body: JSON.parse(one.buffer.toString('utf-8')) as unknown });
  const { codes, milestones } = texts.TEXTS;
  return {
    codes: [texts.SAMPLE, texts.TARGET, codes.milestone_project, codes.rule_prefix],
    proposal: texts.PROPOSAL, prompt: texts.TEXTS.prompt, analysis: texts.ANALYSIS, commandBar: texts.TEXTS.command_bar, profile: texts.TEXTS.profile,
    collection: texts.TEXTS.collection, document: texts.TEXTS.document, milestones: [milestones.relabelled, milestones.added, milestones.name, milestones.note],
    rules: { first: file(texts.RULES.first), second: file(texts.RULES.second), unknown: texts.RULES.unknown }, sharedLabel: texts.TEXTS.shared_label,
  };
}

/** What the 3.5 captures typed, read from their scripts before task 8.6 (the branches of their 26 FRENCH conditionals); the English rules have an English prefix since the 3.6. */
const THREE_FIVE: Record<string, Typed> = {
  fr: {
    codes: ['CONGES', 'CIBLE', 'AVANT', 'CONGE'],
    proposal: { format: PRODUCT, version: '1.2', project: { name: 'Demande d’achat' }, map: { lanes: [
      { id: 'c1', name: 'Demandeur' },
      { id: 'c2', name: 'Acheteur', type: 'department' },
      { id: 'c3', name: 'Direction', type: 'department' },
    ], steps: [
      { id: 'e1', lane: 'c1', label: 'Besoin identifié', type: 'start' },
      { id: 'e2', lane: 'c1', label: 'Saisir la demande d’achat' },
      { id: 'e3', lane: 'c2', label: 'Montant > 5 000 € ?', type: 'decision' },
      { id: 'e4', lane: 'c3', label: 'Valider la dépense' },
      { id: 'e5', lane: 'c2', label: 'Passer la commande' },
      { id: 'e6', lane: 'c1', label: 'Commande passée', type: 'end' },
    ], flows: [
      { source: 'e1', target: 'e2' },
      { source: 'e2', target: 'e3' },
      { source: 'e3', target: 'e4', label: 'oui' },
      { source: 'e3', target: 'e5', label: 'non' },
      { source: 'e4', target: 'e5' },
      { source: 'e5', target: 'e6' },
    ] } },
    prompt: 'Décris le processus suivant et propose sa carte : un salarié saisit une demande d’achat ; au-delà de 5 000 €, la direction valide la dépense ; l’acheteur passe la commande.',
    analysis: { request: 'Qu’est-ce qui ralentit le traitement d’une demande ?', reply: { form: 'findings', message: 'Trois points à regarder sur la demande de congés.', cited: [], findings: [
      { kind: 'loop', title: 'Boucle de correction', detail: 'Une demande non conforme repart en saisie, sans délai ni limite de tours.', objects: ['CONGES-E008', 'CONGES-E002'], suggestion: 'Fixer un délai de correction et prévenir le manager au-delà.' },
      { kind: 're_entry', title: 'Solde ressaisi', detail: 'Le solde est lu dans la paie, puis comparé à la main à la demande.', objects: ['CONGES-E013', 'CONGES-E014'], suggestion: 'Afficher le solde dans le formulaire de demande.' },
      { kind: 'break', title: 'Rupture de support', detail: 'La demande arrive par le portail, l’avis du manager repart par courriel.', objects: ['CONGES-E004'], suggestion: 'Répondre dans le portail, là où la demande est saisie.' },
    ] } },
    commandBar: 'E8 > E4 : corrigée',
    profile: 'mon-profil-sso',
    collection: 'modeles/achats/purchasing.fr.pmaps',
    document: 'Planning des absences',
    milestones: ['Lire le solde dans le portail', 'Contrôler la paie', 'Après l’atelier', 'Deux étapes revues avec l’équipe.'],
    rules: { first: { name: 'regles-conges.json', body: { formatVersion: '1.0', defaultLanguage: 'fr', rules: [
      { id: 'CONGE-001', status: 'approved', title: 'Prévenance de quinze jours', text: 'Une demande de congés est saisie quinze jours au moins avant son premier jour.', version: 1, approvedOn: '2026-10-01' },
      { id: 'CONGE-002', status: 'approved', title: 'Solde lu avant l’avis', text: 'Le manager lit le solde de congés du salarié avant de donner son avis.', version: 1, approvedOn: '2026-10-01' },
      { id: 'CONGE-003', status: 'proposed', title: 'Congés d’été posés avant le 31 mars', text: 'Les congés d’été sont demandés avant le 31 mars de l’année.' },
    ] } }, second: { name: 'regles-conges-v2.json', body: { formatVersion: '1.0', defaultLanguage: 'fr', rules: [
      { id: 'CONGE-001', status: 'approved', title: 'Prévenance de quinze jours', text: 'Une demande de congés est saisie quinze jours au moins avant son premier jour.', version: 1, approvedOn: '2026-10-01' },
      { id: 'CONGE-002', status: 'approved', title: 'Solde lu avant l’avis', text: 'Le manager lit le solde de congés du salarié, et celui de l’équipe, avant de donner son avis.', version: 2, approvedOn: '2026-11-20' },
      { id: 'CONGE-004', status: 'proposed', title: 'Report des congés non pris', text: 'Cinq jours non pris au 31 mai se reportent sur l’année suivante.' },
    ] } }, unknown: 'CONGE-009' },
    sharedLabel: 'Besoin de congés exprimé',
  },
  en: {
    codes: ['LEAVE', 'TARGET', 'BEFORE', 'LEAVE'],
    proposal: { format: PRODUCT, version: '1.2', project: { name: 'Purchase request' }, map: { lanes: [
      { id: 'c1', name: 'Requester' },
      { id: 'c2', name: 'Buyer', type: 'department' },
      { id: 'c3', name: 'Management', type: 'department' },
    ], steps: [
      { id: 'e1', lane: 'c1', label: 'Need identified', type: 'start' },
      { id: 'e2', lane: 'c1', label: 'Enter the purchase request' },
      { id: 'e3', lane: 'c2', label: 'Amount > €5,000?', type: 'decision' },
      { id: 'e4', lane: 'c3', label: 'Approve the expense' },
      { id: 'e5', lane: 'c2', label: 'Place the order' },
      { id: 'e6', lane: 'c1', label: 'Order placed', type: 'end' },
    ], flows: [
      { source: 'e1', target: 'e2' },
      { source: 'e2', target: 'e3' },
      { source: 'e3', target: 'e4', label: 'yes' },
      { source: 'e3', target: 'e5', label: 'no' },
      { source: 'e4', target: 'e5' },
      { source: 'e5', target: 'e6' },
    ] } },
    prompt: 'Describe the following process and propose its map: an employee enters a purchase request; above €5,000, management approves the expense; the buyer places the order.',
    analysis: { request: 'What slows down the handling of a request?', reply: { form: 'findings', message: 'Three points to look at in the leave request.', cited: [], findings: [
      { kind: 'loop', title: 'Correction loop', detail: 'A request that is not compliant goes back to be entered again, with no deadline and no limit on the rounds.', objects: ['LEAVE-E008', 'LEAVE-E002'], suggestion: 'Set a deadline for the correction and warn the manager beyond it.' },
      { kind: 're_entry', title: 'Balance entered again', detail: 'The balance is read in the payroll, then compared by hand with the request.', objects: ['LEAVE-E013', 'LEAVE-E014'], suggestion: 'Show the balance in the request form.' },
      { kind: 'break', title: 'Media break', detail: 'The request arrives through the portal, the opinion of the manager goes back by email.', objects: ['LEAVE-E004'], suggestion: 'Reply in the portal, where the request is entered.' },
    ] } },
    commandBar: 'E8 > E4 : corrected',
    profile: 'my-sso-profile',
    collection: 'en/templates/purchasing/purchasing.en.pmaps',
    document: 'Absence schedule',
    milestones: ['Read the balance in the portal', 'Check the payroll', 'After the workshop', 'Two steps reviewed with the team.'],
    rules: { first: { name: 'leave-rules.json', body: { formatVersion: '1.0', defaultLanguage: 'en', rules: [
      { id: 'LEAVE-001', status: 'approved', title: 'Fifteen days of notice', text: 'A leave request is entered at least fifteen days before its first day.', version: 1, approvedOn: '2026-10-01' },
      { id: 'LEAVE-002', status: 'approved', title: 'Balance read before the opinion', text: 'The manager reads the leave balance of the employee before giving an opinion.', version: 1, approvedOn: '2026-10-01' },
      { id: 'LEAVE-003', status: 'proposed', title: 'Summer leave asked before 31 March', text: 'Summer leave is requested before 31 March of the year.' },
    ] } }, second: { name: 'leave-rules-v2.json', body: { formatVersion: '1.0', defaultLanguage: 'en', rules: [
      { id: 'LEAVE-001', status: 'approved', title: 'Fifteen days of notice', text: 'A leave request is entered at least fifteen days before its first day.', version: 1, approvedOn: '2026-10-01' },
      { id: 'LEAVE-002', status: 'approved', title: 'Balance read before the opinion', text: 'The manager reads the leave balance of the employee, and that of the team, before giving an opinion.', version: 2, approvedOn: '2026-11-20' },
      { id: 'LEAVE-004', status: 'proposed', title: 'Carry-over of leave not taken', text: 'Five days not taken by 31 May carry over to the next year.' },
    ] } }, unknown: 'LEAVE-009' },
    sharedLabel: 'Need for leave expressed',
  },
};

/**
 * The keys of every file of texts, in their order, fixed as the texts of the 3.5 are: a key added, removed or moved in one
 * file, or in all of them at once, is seen here.
 */
const KEYS = [
  'codes.sample', 'codes.target', 'codes.milestone_project', 'codes.rule_prefix', 'collection', 'profile', 'browser_locale', 'purchase.name',
  'purchase.lanes.requester', 'purchase.lanes.buyer', 'purchase.lanes.management', 'purchase.steps.need', 'purchase.steps.enter',
  'purchase.steps.amount', 'purchase.steps.approve', 'purchase.steps.order', 'purchase.steps.ordered', 'purchase.flows.yes',
  'purchase.flows.no', 'prompt', 'analysis.request', 'analysis.message', 'analysis.loop.title', 'analysis.loop.detail',
  'analysis.loop.suggestion', 'analysis.re_entry.title', 'analysis.re_entry.detail', 'analysis.re_entry.suggestion',
  'analysis.break.title', 'analysis.break.detail', 'analysis.break.suggestion', 'command_bar', 'document', 'milestones.relabelled',
  'milestones.added', 'milestones.name', 'milestones.note', 'rules.files.first', 'rules.files.second', 'rules.notice.title',
  'rules.notice.text', 'rules.balance.title', 'rules.balance.text', 'rules.balance.text_v2', 'rules.summer.title', 'rules.summer.text',
  'rules.carry.title', 'rules.carry.text', 'shared_label', 'v36.second_language', 'v36.batch_language', 'v36.batch_prefix',
  'v36.notes.step', 'v36.notes.flow', 'v36.notes.map', 'v36.sheet.translation', 'v36.sheet.purpose', 'v36.sheet.tool',
  'v36.diagram_file', 'v36.improvement_effect', 'v36.board.name', 'v36.board.code', 'v36.board.lanes.requester',
  'v36.board.lanes.store', 'v36.board.steps.need', 'v36.board.steps.slip', 'v36.board.steps.prepare', 'v36.board.steps.handed',
  'v36.board.flow', 'v36.board.notes.step', 'v36.board.notes.flow', 'v36.board.notes.map', 'v36.board.uncertainties.word',
  'v36.board.uncertainties.arrow', 'v37.files.blank', 'v37.files.filled', 'v37.files.proof', 'v37.files.schedule', 'v37.files.grid',
  'v37.files.opinion', 'v37.files.balance', 'v37.files.board', 'v37.images.blank', 'v37.images.filled', 'v37.images.proof', 'v37.images.schedule', 'v37.images.grid',
  'v37.images.opinion', 'v37.images.balance', 'v37.images.board', 'v37.photo.new_lane', 'v37.photo.steps.open', 'v37.photo.steps.schedule',
  'v37.photo.steps.balance', 'v37.photo.steps.decide', 'v37.photo.steps.sign', 'v37.photo.steps.file',
];

/** The keys of a file of texts, each with its value: a text for every leaf, never a list. */
const leavesOf = (node: unknown, path = ''): [string, unknown][] => (typeof node === 'object' && node !== null && !Array.isArray(node)
  ? Object.entries(node).flatMap(([key, value]) => leavesOf(value, path === '' ? key : `${path}.${key}`))
  : [[path, node]]);

describe('the texts of the captures, one file per language (lot 8, 8.6)', () => {
  it('the texts of the captures are one file per language, and a language without its file or its interface file stops the script', async () => {
    expect(LANGUAGES).toEqual(['en', 'fr', 'ja']);
    // One name of the product for every language of the captures, read in its interface file.
    expect(PRODUCTS).toEqual([expect.stringMatching(/^[a-z]+$/)]);
    for (const language of LANGUAGES) {
      expect(INTERFACE).toContain(language);
      expect((await loaded(language)).LANGUAGE).toBe(language);
    }
    await expect(loaded('xx')).rejects.toThrow(/texts of the captures.*xx\.json/s);
    await expect(loaded(undefined)).rejects.toThrow('MANUEL_LANG');
    await expect(loaded('../ja')).rejects.toThrow('MANUEL_LANG');
    const { readLanguage } = await loaded('ja');
    const folder = mkdtempSync(join(tmpdir(), 'manuel-texts-'));
    try {
      const folders = { texts: join(folder, 'texts'), locales: join(folder, 'locales') };
      mkdirSync(folders.texts);
      mkdirSync(folders.locales);
      writeFileSync(join(folders.texts, 'aa.json'), JSON.stringify({ prompt: 'A' }));
      writeFileSync(join(folders.locales, 'bb.json'), JSON.stringify({ app: { name: 'B' } }));
      expect(() => readLanguage('aa', folders)).toThrow(/file of the interface.*aa\.json/s);
      expect(() => readLanguage('bb', folders)).toThrow(/texts of the captures.*bb\.json/s);
      writeFileSync(join(folders.locales, 'aa.json'), JSON.stringify({ app: { name: 'A' } }));
      expect(readLanguage('aa', folders)).toEqual({ language: 'aa', texts: { prompt: 'A' }, messages: { app: { name: 'A' } } });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('every file of texts has the keys listed here, in their order, each a text that is not empty, and no list', () => {
    for (const language of LANGUAGES) {
      const leaves = leavesOf(JSON.parse(readFileSync(join(TEXTS, `${language}.json`), 'utf8')));
      expect([language, leaves.map(([key]) => key)]).toEqual([language, KEYS]);
      expect([language, leaves.filter(([, value]) => typeof value !== 'string' || value.trim() === '')]).toEqual([language, []]);
    }
  });

  it('the French and English texts are those of the 3.5 captures, word for word, the prefix of the English rules apart', async () => {
    for (const language of ['fr', 'en']) {
      const texts = await loaded(language);
      expect([language, typed(texts)]).toEqual([language, THREE_FIVE[language]]);
      // Word for word, the order of the keys too: the replies pasted and the rules files are these texts.
      expect(JSON.stringify(typed(texts))).toBe(JSON.stringify(THREE_FIVE[language]));
      for (const file of [texts.RULES.first, texts.RULES.second]) expect(file.buffer.toString('utf-8')).toBe(JSON.stringify(JSON.parse(file.buffer.toString('utf-8')), null, 2));
      expect(texts.PURCHASE_NAME).toBe(texts.PROPOSAL.project.name);
    }
  });
});

describe('the codes and the rule numbers, read in the file of the language (lot 8, 8.6)', () => {
  it('the codes are Latin letters, three to six', async () => {
    const codes: Record<string, string[]> = {};
    for (const language of LANGUAGES) {
      const texts = await loaded(language);
      codes[language] = typed(texts).codes;
      for (const one of typed(texts).codes) expect([language, one]).toEqual([language, expect.stringMatching(/^[A-Z]{3,6}$/)]);
      expect(texts.code(4)).toBe(`${texts.SAMPLE}-E004`);
    }
    // The Japanese sample KYUKA (lot 7); the target state and the milestone opened as a project named in English, as the Japanese templates (decision 137).
    expect(codes).toEqual({ fr: ['CONGES', 'CIBLE', 'AVANT', 'CONGE'], en: ['LEAVE', 'TARGET', 'BEFORE', 'LEAVE'], ja: ['KYUKA', 'TARGET', 'BEFORE', 'KYUKA'] });
  });

  it('the prefix of the rule numbers is read in the file of the language: CONGE in French, LEAVE in English, KYUKA in Japanese', async () => {
    const idsOf = (file: { buffer: Buffer }) => (JSON.parse(file.buffer.toString('utf-8')) as { rules: { id: string }[] }).rules.map((rule) => rule.id);
    for (const [language, prefix] of [['fr', 'CONGE'], ['en', 'LEAVE'], ['ja', 'KYUKA']] as const) {
      const { RULES, LANGUAGE } = await loaded(language);
      expect([language, idsOf(RULES.first), idsOf(RULES.second), RULES.unknown]).toEqual([language, [`${prefix}-001`, `${prefix}-002`, `${prefix}-003`], [`${prefix}-001`, `${prefix}-002`, `${prefix}-004`], `${prefix}-009`]);
      expect((JSON.parse(RULES.first.buffer.toString('utf-8')) as { defaultLanguage: string }).defaultLanguage).toBe(LANGUAGE);
    }
    // The prefix is the one the file gives, whatever it is.
    const { rulesOf, TEXTS: texts } = await loaded('ja');
    const trial = rulesOf({ ...texts, codes: { ...texts.codes, rule_prefix: 'ESSAI' } }, 'ja');
    expect([idsOf(trial.first), trial.unknown]).toEqual([['ESSAI-001', 'ESSAI-002', 'ESSAI-003'], 'ESSAI-009']);
  });
});

describe('what the scripts read on the host instead of typing it (lot 8, 8.6)', () => {
  it('the name of the shared file is read on the model of sharing.status_saved in each language, the model taken literally, the file name as long as possible: a name with ・ or · stays whole (休暇・申請 and its extension, with the Japanese model); an empty name stops', async () => {
    const { fileOfStatus } = await loaded('ja');
    const modelOf = (language: string) => (JSON.parse(readFileSync(join(LOCALES, `${language}.json`), 'utf8')) as { sharing: { status_saved: string } }).sharing.status_saved;
    const names = ['休暇・申請', '请假·申请', 'Congés · été', 'CONGES (2) [a+b]*?^$|'].map((name) => `${name}.${PRODUCT}`);
    for (const language of INTERFACE) {
      const model = modelOf(language);
      for (const name of names) expect([language, fileOfStatus(model, model.replace('{{file}}', name).replace('{{time}}', '14:32'))]).toEqual([language, name]);
      expect(() => fileOfStatus(model, model.replace('{{file}}', '').replace('{{time}}', '14:32'))).toThrow('No name of a file');
      expect(() => fileOfStatus(model, model.replace('{{file}}', '  ').replace('{{time}}', '14:32'))).toThrow('No name of a file');
    }
    expect(fileOfStatus(modelOf('ja'), `休暇・申請.${PRODUCT}・9:05 に保存`)).toBe(`休暇・申請.${PRODUCT}`);
    // Taken literally: a dot of the model is a dot, a bracket a bracket.
    expect(fileOfStatus('{{file}} (saved). {{time}}', 'a.b (saved). 1')).toBe('a.b');
    expect(() => fileOfStatus('{{file}} (saved). {{time}}', 'a.b saved, 1')).toThrow('No name of a file');
    expect(() => fileOfStatus('saved at {{time}}', 'saved at 1')).toThrow('No name of a file');
  });

  it('the compliant arrow is found by its two ends, and a label other than the one of the sample stops the script', async () => {
    const { compliantFlow } = await loaded('ja');
    const mapOf = (prefix: string, flows: readonly (readonly [number, number, string])[]) => ({
      steps: [3, 4, 8].map((number) => ({ id: `${prefix}${String(number)}`, code: `${prefix}-E00${String(number)}` })),
      flows: flows.map(([from, to, label], index) => ({ id: `f${String(index)}`, source_step_id: `${prefix}${String(from)}`, target_step_id: `${prefix}${String(to)}`, label, version: 1 })),
    });
    const sample = mapOf('KYUKA', [[3, 8, 'いいえ'], [3, 4, 'はい']]);
    // A flow with the same label elsewhere is not the compliant flow: its ends are E003 and E004.
    expect(compliantFlow(mapOf('TARGET', [[8, 4, 'はい'], [3, 8, 'いいえ'], [3, 4, 'はい']]), 'TARGET', sample, 'KYUKA').id).toBe('f2');
    expect(compliantFlow(mapOf('TARGET', [[3, 4, '是']]), 'TARGET', mapOf('ESSAI', [[3, 4, '是']]), 'ESSAI').id).toBe('f0');
    expect(() => compliantFlow(mapOf('TARGET', [[3, 4, 'yes']]), 'TARGET', sample, 'KYUKA')).toThrow(/yes.*はい/s);
    expect(() => compliantFlow(mapOf('TARGET', [[3, 8, 'はい']]), 'TARGET', sample, 'KYUKA')).toThrow(/TARGET-E003.*TARGET-E004/s);
    expect(() => compliantFlow(mapOf('TARGET', [[3, 4, 'はい']]), 'TARGET', mapOf('KYUKA', [[3, 8, 'いいえ']]), 'KYUKA')).toThrow(/KYUKA-E003.*KYUKA-E004/s);
  });
});

/** The places of a script that name a language: the identifier FRENCH, a string equal to a code of a language or with a code as a part of a path or of a name of a file. */
function namedLanguages(source: string, codes: readonly string[]): string[] {
  const tree = ts.createSourceFile('probe.ts', source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && node.text === 'FRENCH') found.push('FRENCH');
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateLiteralToken(node)) && node.text.split(/[\\/.]/).some((part) => codes.includes(part))) found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

describe('the scripts of the captures name no language (lot 8, 8.6)', () => {
  it('no FRENCH nor language code is written in scripts/manuel', () => {
    const scripts = readdirSync(HERE).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'));
    expect(scripts.length).toBeGreaterThanOrEqual(8);
    expect(INTERFACE.length).toBeGreaterThan(10);
    expect(scripts.flatMap((name) => namedLanguages(readFileSync(join(HERE, name), 'utf8'), INTERFACE).map((place) => `${name}: ${place}`))).toEqual([]);
    // The detector is proven: the identifier, a code alone, in a path, in the name of a file; a word that starts like a code is not one.
    expect(namedLanguages("const a = FRENCH ? 'x' : 'y'; const b = 'ja'; const c = 'en/templates/x'; const d = `${dir}/fr.json`; const e = 'purchasing.de.pmaps'; const f = 'frame'; const g = 'entry.item';", ['fr', 'en', 'ja', 'de']))
      .toEqual(['FRENCH', 'ja', 'en/templates/x', '/fr.json', 'purchasing.de.pmaps']);
  });
});
