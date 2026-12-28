// fullWidth.ts
// The fold of the full width forms, written once for the interface (decision 153, point 2; cadrage of lot 1, question J): the full width form of a character a field keeps becomes that ASCII character, every other character stays as typed; never a fold of compatibility (NFKC), which would change other signs.

/** The full width forms of the ASCII signs: U+FF01 FULLWIDTH EXCLAMATION MARK to U+FF5E FULLWIDTH TILDE. */
const FULL_WIDTH_FORM = /[\uFF01-\uFF5E]/g;

/** What separates a full width form from its ASCII sign, U+0021 EXCLAMATION MARK to U+007E TILDE. */
const FULL_WIDTH_OFFSET = 0xfee0;

/**
 * The text with each full width form whose ASCII sign the field keeps replaced by that sign. `kept` is the pattern of
 * one ASCII character the field keeps: the Latin letters for a project code. Every other character stays as typed, the
 * full width forms the field does not keep included, so that a fault can name them as they were typed; kana,
 * ideographs, hangul and the half width katakana are never folded.
 */
export function foldFullWidth(text: string, kept: RegExp): string {
  const keeps = new RegExp(kept.source, kept.flags.replace(/[gy]/g, ''));
  return text.replace(FULL_WIDTH_FORM, (form) => {
    const sign = String.fromCharCode(form.charCodeAt(0) - FULL_WIDTH_OFFSET);
    return keeps.test(sign) ? sign : form;
  });
}
