// sheetNotesDraft.test.ts
// The review of a sheet proposed from the notes of its step, pure (3.6, lot 6 bis, ADR 143): the sections proposed and those taken at first, the content saved merged into the one the host read (its rules and its notes as read), the duration and its bounds replaced as a whole, nothing that would change, the bounds out of order; the same for every writing.

import type { Schema } from '../../../api/client.ts';
import { contentOf } from '../../../test/sheets.ts';
import { changesNothing, outOfOrder, proposedSections, reviewOf, savedBody } from './sheetNotesDraft.ts';

type SheetNotes = Schema<'AssistantSheetNotesView'>;
type Proposed = Schema<'AssistantProposedSheetView'>;

const NONE: Proposed = {
  actor: null, purpose: null, tools: null, frequency: null, duration_minutes: null, duration_min_minutes: null, duration_max_minutes: null, lead_time: null, procedure: [],
};

/** Notes as the host read them: a byte order mark at both edges, which the host keeps and a trim would take away. */
const NOTES = '﻿Commercial : vérifie la demande, 15 min, parfois 10 ou 25.﻿';

const notesOf = (overrides: Partial<SheetNotes> = {}): SheetNotes => ({
  step_id: 's2', step_code: 'VIS-E002', step_label: 'Vérifier la demande', version: 3, changed_since_copy: false, status: 'draft',
  current: contentOf({ actor: 'Commercial', free_text: NOTES, rule_ids: ['RG-02', 'RG-01'] }),
  proposed: {
    actor: 'Assistant commercial', purpose: 'Vérifier la demande', tools: 'Calc', frequency: 'daily', duration_minutes: 15, duration_min_minutes: 10,
    duration_max_minutes: 25, lead_time: { value: 2, unit: 'day' }, procedure: [{ text: 'Ouvrir la demande', tool: 'Calc', nature: 'check' }, { text: 'Répondre', tool: null, nature: null }],
  },
  documents: [], pain_points: [], uncertainties: [], dropped_lines: [], dropped_fields: [], ...overrides,
});

describe('the lines of the review of a sheet proposed from its notes (ADR 143)', () => {
  it('one line per section: checked when empty, unchecked when filled, with the current value', () => {
    expect(proposedSections(notesOf())).toEqual(['actor', 'purpose', 'tools', 'frequency', 'duration', 'lead_time', 'procedure']);
    // The actor is filled: left; the others are empty: taken.
    expect(reviewOf(notesOf()).taken).toEqual(['purpose', 'tools', 'frequency', 'duration', 'lead_time', 'procedure']);
    expect(reviewOf(notesOf()).removeNotes).toBe(false);
    // A section the reply leaves empty has no line; a blank text is no value.
    expect(proposedSections(notesOf({ proposed: { ...NONE, tools: '  ', duration_max_minutes: 25 } }))).toEqual(['duration']);
    expect(proposedSections(notesOf({ proposed: NONE }))).toEqual([]);
  });

  it('duration and bounds form one line, unchecked when one of the three is filled, replacing the whole triplet', () => {
    const current = contentOf({ duration_minutes: 30, duration_min_minutes: 20, duration_max_minutes: 40 });
    const notes = notesOf({ current, proposed: { ...NONE, duration_min_minutes: 10, duration_max_minutes: 25 } });
    expect(reviewOf(notesOf({ current: contentOf({ duration_max_minutes: 40 }), proposed: notes.proposed })).taken).toEqual([]);
    const review = reviewOf(notes);
    expect(review.values).toMatchObject({ duration: '', durationMin: '10', durationMax: '25' });
    expect(savedBody(notes, review).fields).toEqual({
      duration_minutes: { value: null, number: 30 }, duration_min_minutes: { value: null, number: 20 }, duration_max_minutes: { value: null, number: 40 },
    });
    // Taken, the line replaces the triplet: the duration of 30 minutes, out of the range proposed, goes with it.
    expect(savedBody(notes, { ...review, taken: ['duration'] }).fields).toEqual({
      duration_min_minutes: { value: null, number: 10 }, duration_max_minutes: { value: null, number: 25 },
    });
  });

  it('Apply stays inactive while shortest <= duration <= longest does not hold, with the message of the form', () => {
    const notes = notesOf({ current: contentOf({ free_text: NOTES }) });
    const review = reviewOf(notes);
    expect(outOfOrder(notes, review)).toBe(false);
    const crossed = { ...review, values: { ...review.values, durationMin: '30', durationMax: '10' } };
    expect(outOfOrder(notes, crossed)).toBe(true);
    expect(outOfOrder(notes, { ...crossed, values: { ...crossed.values, durationMin: '10', durationMax: '30' } })).toBe(false);
    // Left unticked, the line saves nothing of its own: the triplet of the sheet stays, in order.
    expect(outOfOrder(notes, { ...crossed, taken: crossed.taken.filter((section) => section !== 'duration') })).toBe(false);
  });

  it('Apply stays inactive when nothing would change', () => {
    const notes = notesOf();
    const review = reviewOf(notes);
    expect(changesNothing(notes, { ...review, taken: [] })).toBe(true);
    expect(changesNothing(notes, review)).toBe(false);
    // A section taken with the value the sheet has, or emptied by the person, changes nothing.
    expect(changesNothing(notes, { ...review, taken: ['actor'], values: { ...review.values, actor: ' Commercial ' } })).toBe(true);
    expect(changesNothing(notes, { ...review, taken: ['purpose'], values: { ...review.values, purpose: '  ' } })).toBe(true);
    expect(changesNothing(notes, { ...review, taken: ['actor'] })).toBe(false);
    // Removing notes there are none of changes nothing; removing those there are does.
    expect(changesNothing(notesOf({ current: contentOf() }), { ...review, taken: [], removeNotes: true })).toBe(true);
    expect(changesNothing(notes, { ...review, taken: [], removeNotes: true })).toBe(false);
  });
});

describe('the content a review saves (ADR 143)', () => {
  it('applies by the route of the sheet with the version of the reply, the rules cited and the notes as the host read them', () => {
    const notes = notesOf();
    const body = savedBody(notes, reviewOf(notes));
    // The notes leave as the host read them, their byte order marks kept; the rules cited in their order.
    expect(body.free_text).toBe(NOTES);
    expect(body.rules).toEqual(['RG-02', 'RG-01']);
    expect(body.fields).toEqual({
      actor: { value: 'Commercial', number: null }, purpose: { value: 'Vérifier la demande', number: null }, tools: { value: 'Calc', number: null },
      frequency: { value: 'daily', number: null }, duration_minutes: { value: null, number: 15 }, duration_min_minutes: { value: null, number: 10 },
      duration_max_minutes: { value: null, number: 25 }, lead_time: { value: 'day', number: 2 },
    });
    expect(body.procedure).toEqual([{ id: null, text: 'Ouvrir la demande', tool: 'Calc', nature: 'check' }, { id: null, text: 'Répondre', tool: null, nature: null }]);
  });

  it('a procedure taken keeps the identifiers of the operations it writes again: the same lines change nothing (3.6, lot 13, task 13.25)', () => {
    const current = contentOf({ procedure: [{ id: 'o1', text: 'Ouvrir la demande', tool: 'Calc', nature: 'check' }] });
    const line = { text: 'Ouvrir la demande', tool: 'Calc', nature: 'check' } as const;
    const same = notesOf({ current, proposed: { ...NONE, procedure: [line] } });
    expect(changesNothing(same, { ...reviewOf(same), taken: ['procedure'] })).toBe(true);
    const more = notesOf({ current, proposed: { ...NONE, procedure: [{ text: 'Classer', tool: null, nature: null }, line] } });
    expect(savedBody(more, { ...reviewOf(more), taken: ['procedure'] }).procedure).toEqual([{ id: null, text: 'Classer', tool: null, nature: null }, { id: 'o1', ...line }]);
  });

  it('Remove the notes, unchecked, keeps them; checked, warns and empties them in the same save', () => {
    const notes = notesOf();
    const review = reviewOf(notes);
    expect(savedBody(notes, review).free_text).toBe(NOTES);
    const removed = savedBody(notes, { ...review, removeNotes: true });
    expect(removed.free_text).toBeNull();
    expect(removed.fields?.purpose).toEqual({ value: 'Vérifier la demande', number: null });
    expect(removed.rules).toEqual(['RG-02', 'RG-01']);
  });

  it.each([
    ['French', 'Commercial', 'Contrôler le dossier', 'Notes de l’atelier'],
    ['English', 'Sales', 'Check the file', 'Workshop notes'],
    ['Japanese', '営業', '書類を確認する', '﻿打ち合わせのメモ　半日'],
    ['Chinese', '销售', '检查文件', '会议记录﻿'],
  ])('a proposed sheet in %s is saved as typed, its notes as the host read them', (_writing, actor, line, freeText) => {
    const notes = notesOf({ current: contentOf({ free_text: freeText }), proposed: { ...NONE, actor, procedure: [{ text: line, tool: null, nature: 'check' }] } });
    const body = savedBody(notes, reviewOf(notes));
    expect([body.fields?.actor?.value, body.procedure, body.free_text]).toEqual([actor, [{ id: null, text: line, tool: null, nature: 'check' }], freeText]);
  });
});
