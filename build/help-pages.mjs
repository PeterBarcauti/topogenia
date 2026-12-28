// help-pages.mjs
// The help pages each package must carry (ADR 159, point 7): the help of the default language, the English help a language without a help key opens, and the page of each other value of locale.help in the language files of the interface, at the addresses web/src/app/help.ts writes; no language is written here, the help key is the only source.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The folder of a package that holds the built interface and its help. */
const SERVED = 'wwwroot';

/** The address under the base of the interface that help.ts gives a constant, on a line of its own: `export const NAME = `${import.meta.env.BASE_URL}…`;`. */
function writtenAddress(source, name) {
  const address = new RegExp(`^export const ${name} = \`\\$\\{import\\.meta\\.env\\.BASE_URL\\}([^\`$]+)\`;$`, 'm').exec(source)?.[1];
  if (address === undefined) throw new Error(`web/src/app/help.ts no longer writes ${name} as an address under the base of the interface`);
  return address;
}

/**
 * The address of another help key around the key, read in the body of helpAddress alone (from its signature to its
 * closing brace at the start of a line): the line of its `return` that composes the address under the base of the
 * interface with the parameter of the function. The same writing anywhere else in help.ts (a comment, another
 * function) is not read.
 */
function keyAddress(source) {
  const signature = /^export function helpAddress\((\w+)\b[^)]*\)[^{]*\{$/m.exec(source);
  const end = signature === null ? -1 : source.indexOf('\n}', signature.index);
  const body = end === -1 ? '' : source.slice(signature.index + signature[0].length, end);
  const written = end === -1 ? null
    : new RegExp(`^\\s*return\\b[^;\`]*\`\\$\\{import\\.meta\\.env\\.BASE_URL\\}([^\`$]*)\\$\\{${signature[1]}\\}([^\`$]*)\`;$`, 'm').exec(body);
  if (written === null) throw new Error('web/src/app/help.ts no longer writes, in the return of helpAddress, the address of a help key under the base of the interface');
  return { before: written[1], after: written[2] };
}

/**
 * The addresses of the help as help.ts writes them, under the base of the interface: the page of the default language
 * (HELP_URL_FR), the English page opened for a language without a help key (HELP_URL_EN, ADR 134, point 5), and the
 * page of another help key, its folder named by the key (helpAddress).
 */
export function helpAddresses(source) {
  const { before, after } = keyAddress(source);
  return { defaultPage: writtenAddress(source, 'HELP_URL_FR'), fallbackPage: writtenAddress(source, 'HELP_URL_EN'), keyPage: (key) => `${before}${key}${after}` };
}

/** The order of two texts by their code points, the same on every machine. */
const byCodePoints = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The help pages a package must carry, each with what requires it: the page of the default language and the English
 * page always, first; then the page of each value of locale.help that the language files hold as a text, as the extract
 * of the languages reads them (web/scripts/languageExtract.ts), in the order of the names of the files, the default
 * language at the root of the help as help.ts opens it. A file without the key adds nothing: its language opens the
 * English help.
 */
export function helpPages(addresses, defaultLanguage, files) {
  const pages = new Map([[addresses.defaultPage, ['the default language']], [addresses.fallbackPage, ['a language without a help key']]]);
  const byValue = new Map();
  for (const { name, text } of [...files].sort((a, b) => byCodePoints(a.name, b.name))) {
    if (!name.endsWith('.json')) continue;
    const help = JSON.parse(text)?.locale?.help;
    if (typeof help === 'string') byValue.set(help, [...(byValue.get(help) ?? []), name]);
  }
  for (const [help, names] of byValue) {
    const page = help === defaultLanguage ? addresses.defaultPage : addresses.keyPage(help);
    pages.set(page, [...(pages.get(page) ?? []), `locale.help "${help}" of ${names.join(', ')}`]);
  }
  return [...pages].map(([page, reasons]) => ({ page: `${SERVED}/${page}`, reasons }));
}

/** The help pages a package lacks among its names, each named with what requires it. */
export const lackingHelpPages = (names, pages) => pages.filter(({ page }) => !names.includes(page)).map(({ page, reasons }) => `${page} (${reasons.join('; ')})`);

/**
 * The default language as i18n.ts writes it, on a line of its own: `export const DEFAULT_LANGUAGE = 'fr';`, between
 * single or double quotes, the same on both sides (a change of quotes by a formatter changes nothing); any other
 * writing stops the reading, its cause named.
 */
export function defaultLanguageOf(source) {
  const language = /^export const DEFAULT_LANGUAGE = (['"])([^'"\s]+)\1;$/m.exec(source)?.[2];
  if (language === undefined) throw new Error('web/src/shared/i18n/i18n.ts no longer writes DEFAULT_LANGUAGE as a text between quotes');
  return language;
}

/** The help pages a package must carry, read in the sources of the interface: help.ts, the default language of i18n.ts and the language files. */
export function helpPagesOf(web) {
  const i18n = join(web, 'src', 'shared', 'i18n');
  const defaultLanguage = defaultLanguageOf(readFileSync(join(i18n, 'i18n.ts'), 'utf8'));
  const locales = join(i18n, 'locales');
  const files = readdirSync(locales).filter((name) => name.endsWith('.json')).map((name) => ({ name, text: readFileSync(join(locales, name), 'utf8') }));
  return helpPages(helpAddresses(readFileSync(join(web, 'src', 'app', 'help.ts'), 'utf8')), defaultLanguage, files);
}
