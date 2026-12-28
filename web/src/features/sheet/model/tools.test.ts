// tools.test.ts
// The tools of a sheet as pills (essai J10): the tint of a known software and the one drawn from a name, the tools a typing ends, at the separators an input method types too (decision 152, point 9), a tool never kept twice, the tools settled while one is typed, a text saved cut at the seven separators of the core (3.6).

import { afterEach, describe, expect, it, vi } from 'vitest';
import { distinctTools, joinTools, settledTools, toolTint, typedTools } from './tools.ts';

/** A browser set to Turkish: every locale lower-casing is asked in that language, as the browser would. */
function inTurkishBrowser(): void {
  const original: unknown = Reflect.get(String.prototype, 'toLocaleLowerCase');
  vi.spyOn(String.prototype, 'toLocaleLowerCase').mockImplementation(function (this: string) {
    return String(Reflect.apply(original as () => string, this, ['tr']));
  });
}

describe('the tint of a tool', () => {
  it('is the one of the office software its name cites, whatever its case and the words around it', () => {
    expect(['Excel', 'fichier EXCEL de suivi', 'Word', 'PowerPoint', 'Power Point', 'Outlook', 'Teams', 'PDF', 'SharePoint', 'Power BI'].map(toolTint))
      .toEqual([4, 4, 3, 5, 5, 8, 2, 1, 8, 6]);
  });

  it('is drawn from the name for any other tool: the same for the same tool whatever its case, one of the eight tints', () => {
    expect(toolTint('Portail du fournisseur')).toBe(toolTint('  portail du FOURNISSEUR '));
    expect(['Tablette', 'Portail', 'Messagerie', 'Registre papier', 'Outil de gestion des temps'].map(toolTint).every((tint) => tint >= 1 && tint <= 8)).toBe(true);
    // A word that only holds the name of a software is not that software.
    expect(toolTint('Excellence')).toBe(toolTint('excellence'));
  });
});

describe('the tools typed', () => {
  it('are ended by a comma, a semicolon or a line break, what follows the last one still being typed', () => {
    expect(typedTools('Excel, extraction SIG R205')).toEqual({ ended: ['Excel'], typing: ' extraction SIG R205' });
    expect(typedTools('Excel;Visio\n')).toEqual({ ended: ['Excel', 'Visio'], typing: '' });
    expect(typedTools('Tabl')).toEqual({ ended: [], typing: 'Tabl' });
    expect(typedTools(' , ,')).toEqual({ ended: [], typing: '' });
  });

  it('typed tools are ended by a comma, a semicolon, a line break, their full width forms and the ideographic commas', () => {
    // Japanese: the ideographic comma, the full width comma and semicolon, the half width ideographic comma.
    expect(typedTools('エクセル、ワード，Visio；Outlook､Teams')).toEqual({ ended: ['エクセル', 'ワード', 'Visio', 'Outlook'], typing: 'Teams' });
    // Chinese: the full width comma and the ideographic comma of a pinyin input method.
    expect(typedTools('文档，表格、')).toEqual({ ended: ['文档', '表格'], typing: '' });
    // The middle dot and its half width form tie the parts of one name: they end nothing (decision 152, set aside).
    expect(typedTools('人事・給与システム，ｶﾞｲﾄﾞ･ﾌﾞｯｸ')).toEqual({ ended: ['人事・給与システム'], typing: 'ｶﾞｲﾄﾞ･ﾌﾞｯｸ' });
    // French and English unchanged.
    expect(typedTools('Excel, Word;Visio\nTabl')).toEqual({ ended: ['Excel', 'Word', 'Visio'], typing: 'Tabl' });
  });

  it('are never kept twice, whatever the case, the first writing kept', () => {
    expect(distinctTools(['Visio', 'Excel', 'visio', 'EXCEL', 'Outlook'])).toEqual(['Visio', 'Excel', 'Outlook']);
  });

  it('are written with a comma between two', () => {
    expect([joinTools(['Excel', 'Visio']), joinTools([])]).toEqual(['Excel, Visio', '']);
  });
});

describe('the tools settled', () => {
  it('are those of the field but the one being typed, its last one', () => {
    expect(settledTools('Excel, Visio, Outl', 'Outl')).toEqual(['Excel', 'Visio']);
    expect(settledTools('Excel; Visio\nOutlook', '')).toEqual(['Excel', 'Visio', 'Outlook']);
    // The same name typed again after a pill: the pill stays, the typing is the last one.
    expect(settledTools('Excel, Excel', ' Excel')).toEqual(['Excel']);
    expect(settledTools('', '')).toEqual([]);
  });

  it('a text saved is cut at the seven separators of the core, never at a slash nor at a middle dot (3.6, lot 13, task 13.13)', () => {
    expect(settledTools('Excel、Word', '')).toEqual(['Excel', 'Word']);
    expect(settledTools('A,B;C\r\nD、E，F；G､H', '')).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    expect(settledTools('Calc / Excel, 人事／給与, 人事・給与', '')).toEqual(['Calc / Excel', '人事／給与', '人事・給与']);
  });
});

describe('the tools in a Turkish browser (F-284)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('a tool typed in upper case is the same tool in a Turkish browser', () => {
    const lower = toolTint('visio');
    inTurkishBrowser();
    expect(toolTint('VISIO')).toBe(lower);
    expect(toolTint('Visio')).toBe(7);
    expect(distinctTools(['Visio', 'VISIO', 'Mail'])).toEqual(['Visio', 'Mail']);
  });
});
