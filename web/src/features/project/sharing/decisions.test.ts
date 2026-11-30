// decisions.test.ts
// The rules of decision of the shared file (ADR 129 points 5, 7 and 9): what saving, opening and relinking do, the languages left out judged before anything else, never an import under another code.

import { PACKAGE_EXTENSION } from '../../../shared/i18n/i18n.ts';
import { openOutcome, relinkOutcome, saveOutcome, saveRefusal, type FileFacts, type LocalProject } from './decisions.ts';
import type { OpenOutcome } from './model.ts';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

const file = (facts: Partial<FileFacts> = {}): FileFacts => ({
  packageCode: 'CONGES', codeState: 'free', contentSha256: HASH_A, ignoredLanguages: [], ...facts,
});
const NONE: LocalProject = { exists: false, inTrash: false, linkedHere: false, sameHash: false, otherFile: null, localChanged: false };
const linked = (facts: Partial<LocalProject> = {}): LocalProject => ({ ...NONE, exists: true, linkedHere: true, ...facts });
const taken = (facts: Partial<LocalProject> = {}): LocalProject => ({ ...NONE, exists: true, ...facts });

describe('saveOutcome', () => {
  it('says there is nothing to save when neither changed', () => {
    expect(saveOutcome(false, false)).toBe('nothing');
  });

  it('saves only when the project changed and the file did not', () => {
    expect(saveOutcome(true, false)).toBe('write');
    expect([saveOutcome(false, false), saveOutcome(false, true), saveOutcome(true, true)]).not.toContain('write');
  });

  it('offers to reload when only the file changed', () => {
    expect(saveOutcome(false, true)).toBe('offer_reload');
  });

  it('opens the conflict when both changed', () => {
    expect(saveOutcome(true, true)).toBe('conflict');
  });
});

describe('saveRefusal', () => {
  it('refuses to save over a file that holds languages left out here, before the code and before any decision', () => {
    expect(saveRefusal(file({ ignoredLanguages: ['de', 'it'] }), 'CONGES')).toEqual({ kind: 'refuse_languages', languages: ['de', 'it'] });
    expect(saveRefusal(file({ packageCode: 'ESSAI', ignoredLanguages: ['de'] }), 'CONGES')).toEqual({ kind: 'refuse_languages', languages: ['de'] });
  });

  it('refuses to save over a file of another project', () => {
    expect(saveRefusal(file({ packageCode: 'ESSAI' }), 'CONGES')).toEqual({ kind: 'other_project', fileCode: 'ESSAI' });
  });

  it('lets the decision go on for a file of the project in the languages kept here', () => {
    expect(saveRefusal(file(), 'CONGES')).toBeNull();
  });
});

describe('openOutcome', () => {
  it('refuses a link while the file holds languages left out here, before any other outcome', () => {
    const refused = { kind: 'refuse_languages', languages: ['de'] };
    const languages = file({ ignoredLanguages: ['de'] });
    expect(openOutcome(languages, NONE)).toEqual(refused);
    expect(openOutcome({ ...languages, codeState: 'taken' }, linked({ sameHash: true }))).toEqual(refused);
    expect(openOutcome({ ...languages, codeState: 'taken' }, linked({ localChanged: true }))).toEqual(refused);
    expect(openOutcome({ ...languages, codeState: 'taken' }, taken())).toEqual(refused);
    expect(openOutcome({ ...languages, codeState: 'in_trash' }, { ...NONE, inTrash: true })).toEqual(refused);
  });

  it('imports and links a file whose code is free', () => {
    expect(openOutcome(file(), NONE)).toEqual({ kind: 'import_and_link' });
  });

  it('opens a project linked to the same file with the same hash', () => {
    expect(openOutcome(file({ codeState: 'taken' }), linked({ sameHash: true }))).toEqual({ kind: 'open' });
    expect(openOutcome(file({ codeState: 'taken' }), linked({ sameHash: true, localChanged: true }))).toEqual({ kind: 'open' });
  });

  it('reloads a linked project whose file changed, or opens the conflict when the project changed too', () => {
    expect(openOutcome(file({ codeState: 'taken' }), linked())).toEqual({ kind: 'reload' });
    expect(openOutcome(file({ codeState: 'taken' }), linked({ localChanged: true }))).toEqual({ kind: 'conflict' });
  });

  it('asks before linking and replacing a project of that code not linked to this file', () => {
    expect(openOutcome(file({ codeState: 'taken' }), taken())).toEqual({ kind: 'ask_link_and_replace', otherFile: null });
    expect(openOutcome(file({ codeState: 'taken' }), taken({ otherFile: `CONGES_Conges${PACKAGE_EXTENSION}` })))
      .toEqual({ kind: 'ask_link_and_replace', otherFile: `CONGES_Conges${PACKAGE_EXTENSION}` });
    // The hash and the changes of a project linked to another file never open nor reload it.
    expect(openOutcome(file({ codeState: 'taken' }), taken({ otherFile: `autre${PACKAGE_EXTENSION}`, sameHash: true, localChanged: true })))
      .toEqual({ kind: 'ask_link_and_replace', otherFile: `autre${PACKAGE_EXTENSION}` });
  });

  it('asks to restore or erase first when the code is in the trash', () => {
    expect(openOutcome(file({ codeState: 'in_trash' }), NONE)).toEqual({ kind: 'restore_or_erase_first' });
    expect(openOutcome(file(), { ...NONE, inTrash: true })).toEqual({ kind: 'restore_or_erase_first' });
  });

  it('never gives an outcome that imports under another code', () => {
    // The import is only for a code that the host and the projects here both say is free: a code taken by either is
    // never imported, so the host never has to choose another one.
    const outcomes: OpenOutcome[] = [
      openOutcome(file({ codeState: 'taken' }), NONE),
      openOutcome(file({ codeState: 'in_trash' }), NONE),
      openOutcome(file(), taken()),
      openOutcome(file(), linked()),
      openOutcome(file(), { ...NONE, inTrash: true }),
    ];
    expect(outcomes.map((outcome) => outcome.kind)).not.toContain('import_and_link');
    expect(openOutcome(file({ codeState: 'taken' }), NONE)).toEqual({ kind: 'ask_link_and_replace', otherFile: null });
  });
});

describe('relinkOutcome', () => {
  it('refuses a relink while the file holds languages left out here, before any other outcome', () => {
    expect(relinkOutcome(file({ ignoredLanguages: ['de'] }), 'CONGES', HASH_A)).toEqual({ kind: 'refuse_languages', languages: ['de'] });
    expect(relinkOutcome(file({ packageCode: 'ESSAI', ignoredLanguages: ['de'] }), 'CONGES', HASH_B)).toEqual({ kind: 'refuse_languages', languages: ['de'] });
  });

  it('refuses to relink a file of another project', () => {
    expect(relinkOutcome(file({ packageCode: 'ESSAI' }), 'CONGES', HASH_A)).toEqual({ kind: 'other_project', fileCode: 'ESSAI' });
  });

  it('links without writing when the file and the project hold the same content, and gives the three choices when they differ', () => {
    expect(relinkOutcome(file(), 'CONGES', HASH_A)).toEqual({ kind: 'same' });
    expect(relinkOutcome(file(), 'CONGES', HASH_B)).toEqual({ kind: 'differs' });
  });
});
