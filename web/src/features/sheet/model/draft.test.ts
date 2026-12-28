// draft.test.ts
// The sheet as typed: the draft read from the content, what is sent of it, the mode at the loading, the summary of the map, the tools offered (annex B 4).

import { afterEach, describe, expect, it, vi } from 'vitest';
import { contentOf, sheetViewOf } from '../../../test/sheets.ts';
import { bodyOf, boundOutOfOrder, citedTools, draftOf, EMPTY_DRAFT, offeredTools, inOrderDraft, onlyFreeText, summaryOf } from './draft.ts';

/** A browser set to Turkish: every locale lower-casing is asked in that language, as the browser would. */
function inTurkishBrowser(): void {
  const original: unknown = Reflect.get(String.prototype, 'toLocaleLowerCase');
  vi.spyOn(String.prototype, 'toLocaleLowerCase').mockImplementation(function (this: string) {
    return String(Reflect.apply(original as () => string, this, ['tr']));
  });
}

describe('what is sent (B-4-47 to B-4-49)', () => {
  it('trims the texts, leaves out the empty fields and the operations without text, sends an empty free text as null', () => {
    const body = bodyOf({
      ...EMPTY_DRAFT, actor: '  ', purpose: '  Facturer le client ', tools: 'Tableur', frequency: 'weekly', duration: '20',
      procedure: [{ text: ' Extraire ', tool: '  ', nature: 'extract' }, { text: '   ', tool: 'Messagerie', nature: 'send' }, { text: 'Contrôler', tool: ' Calc ', nature: null }],
      freeText: '   ',
    });
    expect(body).toEqual({
      fields: {
        purpose: { value: 'Facturer le client', number: null }, tools: { value: 'Tableur', number: null }, frequency: { value: 'weekly', number: null },
        duration_minutes: { value: null, number: 20 },
      },
      procedure: [{ id: null, text: 'Extraire', tool: null, nature: 'extract' }, { id: null, text: 'Contrôler', tool: 'Calc', nature: null }],
      free_text: null, rules: [],
    });
  });

  it('sends the free text trimmed, a duration of zero, and no duration when the field is empty or not a number', () => {
    expect([bodyOf({ ...EMPTY_DRAFT, duration: '0', freeText: ' Libre ' }), bodyOf({ ...EMPTY_DRAFT, duration: 'abc' }), bodyOf({ ...EMPTY_DRAFT, duration: ' ' })]).toEqual([
      { fields: { duration_minutes: { value: null, number: 0 } }, procedure: [], free_text: 'Libre', rules: [] },
      { fields: {}, procedure: [], free_text: null, rules: [] },
      { fields: {}, procedure: [], free_text: null, rules: [] },
    ]);
  });
});

describe('the identifiers of the operations (3.6, lot 13, task 13.25)', () => {
  it('are read with the procedure and sent back with it, null for a line the host never saw', () => {
    const draft = draftOf(contentOf({ procedure: [{ id: 'o1', text: 'Saisir', tool: null, nature: null }, { text: 'Classer', tool: null, nature: null }] }));
    expect(draft.procedure).toEqual([{ id: 'o1', text: 'Saisir', tool: '', nature: null }, { text: 'Classer', tool: '', nature: null }]);
    expect(bodyOf({ ...draft, procedure: [...draft.procedure].reverse() }).procedure).toEqual([
      { id: null, text: 'Classer', tool: null, nature: null }, { id: 'o1', text: 'Saisir', tool: null, nature: null },
    ]);
  });
});

describe('the rules sent (lot 4, B2; contract A, 5.1)', () => {
  it('bodyOf always sends the whole list of rules, empty when none', () => {
    expect(bodyOf(EMPTY_DRAFT).rules).toEqual([]);
    // As typed, in the order chosen, a fault kept: the host refuses it, the screen never drops nor corrects it.
    expect(bodyOf({ ...EMPTY_DRAFT, rules: ['PRET-001', 'pret-001', 'PRÉT 2'] }).rules).toEqual(['PRET-001', 'pret-001', 'PRÉT 2']);
    expect([draftOf(contentOf({ rule_ids: ['B-2', 'A-1'] })).rules, draftOf(contentOf()).rules]).toEqual([['B-2', 'A-1'], []]);
  });

  it('a sheet that cites only a rule is not empty and is sent', () => {
    expect(bodyOf({ ...EMPTY_DRAFT, rules: ['PRET-001'] })).toEqual({ fields: {}, procedure: [], free_text: null, rules: ['PRET-001'] });
    // A rule cited is a content of the form: the panel does not open on the free text alone.
    expect([onlyFreeText(contentOf({ free_text: 'Notes', rule_ids: ['PRET-001'] })), onlyFreeText(contentOf({ free_text: 'Notes', rule_ids: [] }))]).toEqual([false, true]);
  });
});

describe('the draft read and the mode chosen (B-4-19, B-4-20)', () => {
  it('reads each field, the duration as typed, the procedure with an empty tool for none, the free text', () => {
    const content = contentOf({
      actor: 'Assistante', purpose: 'Facturer', tools: 'Calc', frequency: 'monthly', duration_minutes: 12.5,
      procedure: [{ text: 'Saisir', tool: null, nature: 're_enter' }], free_text: 'Notes',
    });
    expect(draftOf(content)).toEqual({
      actor: 'Assistante', purpose: 'Facturer', tools: 'Calc', frequency: 'monthly', duration: '12.5', durationMin: '', durationMax: '', leadTime: '', leadTimeUnit: 'hour',
      procedure: [{ text: 'Saisir', tool: '', nature: 're_enter' }], freeText: 'Notes', rules: [],
    });
    expect(draftOf(contentOf())).toEqual(EMPTY_DRAFT);
  });

  it('reads the lead time and its unit, and sends them together, or none when the field is empty (spec 14.2, S3)', () => {
    const draft = draftOf(contentOf({ lead_time: { value: 1.5, unit: 'day' } }));
    expect([draft.leadTime, draft.leadTimeUnit]).toEqual(['1.5', 'day']);
    expect(bodyOf(draft).fields?.lead_time).toEqual({ value: 'day', number: 1.5 });
    expect(bodyOf({ ...draft, leadTime: ' ' }).fields?.lead_time).toBeUndefined();
  });

  it('reads the shortest and the longest duration, and sends each one typed (Makigami M5)', () => {
    const draft = draftOf(contentOf({ duration_minutes: 15, duration_min_minutes: 10, duration_max_minutes: 25.5 }));
    expect([draft.durationMin, draft.duration, draft.durationMax]).toEqual(['10', '15', '25.5']);
    expect(bodyOf(draft).fields).toEqual({
      duration_minutes: { value: null, number: 15 }, duration_min_minutes: { value: null, number: 10 }, duration_max_minutes: { value: null, number: 25.5 },
    });
    expect(bodyOf({ ...draft, durationMin: ' ', duration: '' }).fields).toEqual({ duration_max_minutes: { value: null, number: 25.5 } });
    expect(onlyFreeText(contentOf({ free_text: 'Notes', duration_max_minutes: 30 }))).toBe(false);
  });

  it('says the bound out of order as the host refuses it: the shortest past the duration, the longest under it or under the shortest', () => {
    const bounds = (durationMin: string, duration: string, durationMax: string) => boundOutOfOrder({ ...EMPTY_DRAFT, durationMin, duration, durationMax });
    expect([bounds('10', '15', '25'), bounds('15', '15', '15'), bounds('10', '', ''), bounds('', '', '')]).toEqual([null, null, null, null]);
    expect([bounds('20', '15', ''), bounds('20', '15', '10'), bounds('', '15', '10'), bounds('30', '', '20')]).toEqual(['min', 'min', 'max', 'max']);
  });

  it('keeps every duration typed in order and leaves out the faulty bound alone, the accepted one in its place when it stays in order (second reading, B)', () => {
    const accepted = contentOf({ duration_minutes: 20, duration_min_minutes: 10, duration_max_minutes: 25 });
    const sent = (durationMin: string, duration: string, durationMax: string) => {
      const draft = inOrderDraft({ ...EMPTY_DRAFT, durationMin, duration, durationMax }, accepted);
      return [draft.durationMin, draft.duration, draft.durationMax];
    };
    expect(sent('45', '30', '')).toEqual(['10', '30', '']);
    expect(sent('', '30', '2')).toEqual(['', '30', '']);
    expect(sent('', '22', '2')).toEqual(['', '22', '25']);
    expect(sent('50', '30', '5')).toEqual(['10', '30', '']);
    expect(inOrderDraft({ ...EMPTY_DRAFT, durationMin: '45', duration: '30' }, undefined).durationMin).toBe('');
  });

  it('opens on the free text when the sheet holds only a free text', () => {
    expect([
      onlyFreeText(contentOf({ free_text: 'Notes' })), onlyFreeText(contentOf()), onlyFreeText(contentOf({ free_text: 'Notes', tools: 'Calc' })),
      onlyFreeText(contentOf({ free_text: 'Notes', procedure: [{ text: 'Saisir', tool: null, nature: null }] })), onlyFreeText(contentOf({ free_text: 'Notes', duration_minutes: 0 })),
    ]).toEqual([true, false, false, false, false]);
  });
});

describe('the summary of the map (B-4-50)', () => {
  it('takes the state, the completeness, the right to fill, the frequency and the duration of the sheet read', () => {
    const view = sheetViewOf({
      status: 'draft', completeness: 60, content: contentOf({ frequency: 'daily', duration_minutes: 15 }),
      permissions: { fill: false, validate: false, request_clarification: false, assign: false },
    });
    expect(summaryOf(view)).toEqual({ status: 'draft', completeness: 60, can_fill: false, frequency: 'daily', duration_minutes: 15, lead_time: null });
  });
});

describe('the tools offered (B-4-24)', () => {
  it('reads the tools cited, split on commas, semicolons and line breaks', () => {
    expect(citedTools(' Calc, Tableur ;Messagerie\n\n Portail ,')).toEqual(['Calc', 'Tableur', 'Messagerie', 'Portail']);
  });

  it('offers the suggestions not cited yet, whatever their case', () => {
    expect(offeredTools(['Calc', 'Tableur', 'Portail'], 'calc; tableur')).toEqual(['Portail']);
  });
});

describe('the tools offered in a Turkish browser (F-284)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('a suggested tool already cited is left out in a Turkish browser', () => {
    inTurkishBrowser();
    expect(offeredTools(['Visio', 'Tableur'], 'VISIO; mail')).toEqual(['Tableur']);
    expect(offeredTools(['VISIO'], 'visio')).toEqual([]);
  });
});
