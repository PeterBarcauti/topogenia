// assembly.ts
// The punctuation that joins translated texts, by the language of the texts (task 2.22): an enumeration, the members of a sentence, sentences one after the other, a precision between parentheses, facts side by side, a label and its value; each form is a key of the language files (ui:assembly.*), read through the texts already fixed on the language of the screen or of the export, never a sign written in the code.

import type { Translate } from './i18n.ts';

/** A sentence closed: a full stop or a question mark of any writing, a closing quotation or bracket after it allowed. */
const CLOSED = /\p{Sentence_Terminal}[\p{Pe}\p{Pf}]*$/u;

/** Two characters of the private use area, never in a language file: they mark the places of the two texts in a form. */
const FIRST = String.fromCodePoint(0xe000);
const SECOND = String.fromCodePoint(0xe001);

/**
 * A key of two texts, filled without reading the texts again: i18next puts a value in place of the first occurrence
 * of a name, which may lie in a text put before (a document named « {{note}} »). The form is asked with two marks,
 * then each text takes the place of its mark.
 */
function filled(key: string, names: readonly [string, string], texts: readonly [string, string], t: Translate): string {
  const form = t(key, { [names[0]]: FIRST, [names[1]]: SECOND });
  return form.split(FIRST).map((part) => part.split(SECOND).join(texts[1])).join(texts[0]);
}

/** An enumeration without a conjunction (« Libellé, Couloir », 「ラベル、自動化」): the items as given, none filtered. */
export function listed(items: readonly string[], t: Translate): string {
  return items.join(t('assembly.list'));
}

/** Members of a sentence, each of which may hold an enumeration (« A : 1 ; B : 2 », 「A：1；B：2」). */
export function clauses(items: readonly string[], t: Translate): string {
  return items.join(t('assembly.clauses'));
}

/**
 * Whole sentences one after the other, each but the last closed (« Chargé. Ajoutées : 2 », 「読み込みました。追加：2」). The
 * key writes the next sentence after the text so far ({{text}} {{next}}): a writing without spaces between sentences
 * writes them side by side, and no language file holds a blank text (ADR 134). Such a writing runs a member left open
 * into the next one: in development, it is refused.
 */
export function sentences(items: readonly string[], t: Translate): string {
  if (import.meta.env.DEV && t('assembly.sentences', { text: '', next: '' }) === '') {
    const open = items.slice(0, -1).find((item) => !CLOSED.test(item));
    if (open !== undefined) throw new Error(`A sentence followed by another one does not close: ${open}`);
  }
  return items.length === 0 ? '' : items.reduce((text, next) => filled('assembly.sentences', ['text', 'next'], [text, next], t));
}

/**
 * A precision between parentheses after a text (« Devis (produit) », 「申請書（受領）」), the shortcut of a command in its
 * tooltip included (「元に戻す（Ctrl+Z）」): one form whatever the writing of the precision; both texts are kept as given.
 */
export function aside(main: string, note: string, t: Translate): string {
  return filled('assembly.aside', ['main', 'note'], [main, note], t);
}

/**
 * The sign between two facts side by side (« VIS-E003 · Conforme ? », 「VIS-E003・Conforme ?」), for a fact put after
 * a text the component writes itself (a code in bold, a status in its own span): the separator alone, spaces included.
 * The separator follows the language of the frame that assembles the line (task 2.22, reprise c r1): the language shown
 * (`useShownTexts`) on a surface of drawing or of presentation written wholly in the language the map is shown in; the
 * language of the interface (`useTranslation`) in the panels, the dialogs, the lists of choices and the tooltips.
 */
export function factSeparator(t: Translate): string {
  return t('assembly.facts');
}

/** Facts side by side (« Mensuelle · 30 minutes », 「毎月・30 分」): the facts as given, none filtered. */
export function facts(items: readonly string[], t: Translate): string {
  return items.join(factSeparator(t));
}

/** A label and its value (« Ouvrir la carte : Paiement », 「マップを開く：支払い」); both texts are kept as given. */
export function labelled(label: string, value: string, t: Translate): string {
  return filled('assembly.labelled', ['label', 'value'], [label, value], t);
}
