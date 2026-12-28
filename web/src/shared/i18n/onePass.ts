// onePass.ts
// The interpolation of the texts of the interface in one pass (task 2.23): each mark of a template written once, as i18next writes that mark alone; a text given as a value is never read again, neither its braces nor $t(...) nor the signs of a replacement.

import type { i18n, I18nFormatModule } from 'i18next';

/**
 * The marks of a template, as i18next reads them by default: a value, `{{name}}` (spaces allowed inside, `{{-name}}`
 * unescaped), or a nested text, `$t(key)`; a nested mark with a comma (options or formats) is taken whole, to be written
 * as it stands. These are the settings of the product instance, not read from the instance: a test names them. The
 * test that no text of the product has a nested mark with a comma reads them by this pattern.
 */
export const MARKS = /\{\{(.+?)\}\}|\$t\(((?:[^()"']+|"[^"]*"|'[^']*'|\((?:[^()]|"[^"]*"|'[^']*')*\))*?)\)/g;

/** The marks of a value only, for a call that asks for no nested text (`nest: false`). */
const VALUES = /\{\{(.+?)\}\}/g;

/** How deep nested texts may go: beyond, a loop between texts (a, b, c, a) is cut, never followed. */
const MAX_DEPTH = 5;

/** The depth of a nested text, carried by the options of its call: a symbol, never read as a value. */
const DEPTH = Symbol('nesting depth');

type Options = Record<string | symbol, unknown>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Whether a call gives its values in `replace`, as i18next reads it: any value but a text or nothing. */
const replacing = (options: Options): boolean => Boolean(options.replace) && typeof options.replace !== 'string';

/**
 * The options of a call without its own interpolation: its skipOnVariables false would make i18next read a value written
 * again. The key is taken out, never set to undefined (a mark {{interpolation}} without a value then stays, as i18next
 * writes it); a call without it is given as it is, not copied.
 */
function withoutInterpolation(options: Options): Options {
  if (!('interpolation' in options)) return options;
  const asked = { ...options };
  delete asked.interpolation;
  return asked;
}

/**
 * The format module that interpolates the templates of an instance of i18next in one pass. i18next 26 writes each value
 * over the first occurrence of its mark in the whole text, so that a value carrying the mark of a variable that comes
 * after its own is written in the place of that one (`{{name}} by {{who}}`, the name `Step {{who}}`: "Step Zoe by
 * {{who}}"). Here the template is read once, from left to right: each mark is replaced by what i18next writes for that
 * mark alone (the value or `replace`, the default variables, a value absent, undefined, null, a number, an object, as
 * before), and the text written is never read again. A nested text, `$t(key)`, is resolved in the template only, never
 * in a value, and never in a loop. The plural form, a missing key and `returnNull` are settled by i18next before.
 * It supposes the settings of the product instance: the marks `{{ }}`, `-` and `$t( )`, `escapeValue` false (the
 * unescaped form read as the plain one) and `skipOnVariables` true (i18next does not read again the value it writes for
 * one mark); a call's own `interpolation` is not read.
 */
export class OnePass implements I18nFormatModule {
  static readonly type = 'i18nFormat';
  readonly type = 'i18nFormat';
  /** i18next keeps handling a group of texts asked as one (returnObjects, else its message). */
  readonly handleAsObject = true;
  private instance: i18n | null = null;

  init(instance: i18n): void {
    this.instance = instance;
  }

  parse(res: unknown, options: Options, lng: string, _ns: string, key: string): unknown {
    const instance = this.instance;
    if (typeof res !== 'string' || options.skipInterpolation === true || instance === null) return res;
    const { interpolator } = instance.services;
    // The values of a call that passes `replace` are those of `replace` over the default variables, as i18next reads them;
    // else those of the call, which i18next gives already over the default variables.
    const data = replacing(options) ? { ...instance.options.interpolation?.defaultVariables, ...(isRecord(options.replace) ? options.replace : {}) } : options;
    const depth = typeof options[DEPTH] === 'number' ? options[DEPTH] : 0;
    const asked = withoutInterpolation(options);
    // A function, never a string, writes each mark: `$&` or `$'` in a value is written as typed.
    return res.replace(options.nest === false ? VALUES : MARKS, (mark: string, value: string | undefined, nested: string | undefined) => {
      // The interface escapes no value (escapeValue false, React escapes): the unescaped form reads as the plain one.
      if (value !== undefined) return interpolator.interpolate(`{{${value.startsWith('-') ? value.slice(1) : value}}}`, data, lng, asked);
      return this.nested(instance, { mark, inner: nested ?? '', options, lng, key, depth });
    });
  }

  /**
   * A nested text of the template, `$t(key)`, in the language of the call, with the values i18next gives it: those of
   * `replace`, else those of the call, without its default value; its own template is written in one pass too, and what
   * it gives is never read again. A text that nests itself, or nests deeper than MAX_DEPTH, gives nothing in its place.
   * A mark with a comma, `$t(key, {...})` or `$t(key, format)`, is not supported: it is written as it stands, nothing in
   * it resolved nor read again (no text of the product has one, a test keeps it so).
   */
  private nested(instance: i18n, asked: { mark: string; inner: string; options: Options; lng: string; key: string; depth: number }): string {
    const { mark, inner, options, lng, key, depth } = asked;
    const given: Options = { ...(replacing(options) ? (isRecord(options.replace) ? options.replace : {}) : options), lng };
    delete given.defaultValue;
    const translate = (nestedKey: string, more: Options): unknown =>
      depth >= MAX_DEPTH || (nestedKey === key && !options.context) ? null : instance.t(nestedKey, { ...more, [DEPTH]: depth + 1 });
    if (inner.includes(',')) return mark;
    const text = translate(inner.trim(), { ...given, applyPostProcessor: false });
    // A nested group: i18next gives its message (a text, written) in an ordinary call, an object when the call asks
    // returnObjects, which writes nothing here: a sentence holds texts only.
    return typeof text === 'string' ? text : '';
  }
}
