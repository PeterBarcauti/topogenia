// fileNames.ts
// The rules of Windows on a name of a file, on its text alone: the copy of WindowsNames.cs of the host (ADR 148 point 5), held equal by the table of cases web/src/test/oracle/file-names.json; the characters not shown as written, the signs Windows forbids, the names of its devices, the names it would read as another.

/** The digits that end the name of a serial or parallel port: Windows reads the three superscript digits as digits too. */
const PORT_DIGITS = '0123456789¹²³';

/**
 * The characters Unicode says are not to be drawn (`Default_Ignorable_Code_Point`), as ranges of code points: the fillers
 * of the Korean script, the selectors of a variant, the marks and the vowels never drawn that no category tells, and the
 * code points kept for such characters.
 */
const UNDRAWN: readonly (readonly [number, number])[] = [
  [0x00ad, 0x00ad], [0x034f, 0x034f], [0x061c, 0x061c], [0x115f, 0x1160], [0x17b4, 0x17b5], [0x180b, 0x180f], [0x200b, 0x200f],
  [0x202a, 0x202e], [0x2060, 0x206f], [0x3164, 0x3164], [0xfe00, 0xfe0f], [0xfeff, 0xfeff], [0xffa0, 0xffa0], [0xfff0, 0xfff8],
  [0x1bca0, 0x1bca3], [0x1d173, 0x1d17a], [0xe0000, 0xe0fff],
];

/** The devices of Windows that a name reaches in any folder, whatever its extension; the ports come besides. */
const DEVICES: ReadonlySet<string> = new Set(['CON', 'PRN', 'AUX', 'NUL', 'CONIN$', 'CONOUT$']);

/** The two kinds of ports named by three letters and a digit. */
const PORTS: ReadonlySet<string> = new Set(['COM', 'LPT']);

/** The signs Windows forbids in a name: the colon (a stream of a file), the two separators of a path and six others. */
const FORBIDDEN: ReadonlySet<string> = new Set([':', '\\', '/', '"', '<', '>', '|', '?', '*']);

/** A control character, a format character (it hides or reorders a text), a separator of lines or of paragraphs. */
const CONTROL_OR_FORMAT = /^[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]$/u;

/**
 * A character (one code point) that is not shown as it is written: a control or format character, a separator of lines
 * or of paragraphs, a character Unicode says is not to be drawn. The two joiners that the letters of several scripts need
 * are kept.
 */
export function isHiddenCharacter(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  if (code === 0x200c || code === 0x200d) return false;
  return CONTROL_OR_FORMAT.test(character) || UNDRAWN.some(([first, last]) => code >= first && code <= last);
}

/** A sign Windows forbids in a name. */
export const isForbiddenCharacter = (character: string): boolean => FORBIDDEN.has(character);

/** The name of a device of Windows: what stands before the first dot, its final spaces left out, whatever the case. */
export function isDeviceName(name: string): boolean {
  const dot = name.indexOf('.');
  const stem = (dot < 0 ? name : name.slice(0, dot)).replace(/ +$/, '').replace(/[a-z]/g, (letter) => letter.toUpperCase());
  return DEVICES.has(stem) || (stem.length === 4 && PORTS.has(stem.slice(0, 3)) && PORT_DIGITS.includes(stem.charAt(3)));
}

/**
 * A name Windows would read as another or forbids: an empty one, one that climbs or stays (`..`, `.`), one it would cut
 * (a final dot or a final space of any kind), a sign it forbids, a device (with or without an extension), a name that
 * holds the mark of an object of Windows (`name.{identifier}`).
 */
export function isRefusedName(name: string): boolean {
  if (name === '' || name === '.' || name === '..' || name.endsWith('.') || /\p{Zs}$/u.test(name)) return true;
  return Array.from(name).some(isForbiddenCharacter) || isDeviceName(name) || name.includes('.{');
}
