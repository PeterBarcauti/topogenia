// request.ts
// The one exchange with the API: credentials of the browser, anti-CSRF header on writes, If-Match from a version, language, the closed lists of headers sent and read (D3), errors normalised (annex B 0).

import { ApiError, INVALID_REPLY, NETWORK_ERROR, refusalOf } from './errors.ts';
import type { Exchange } from './exchange.ts';
import { EXCHANGES } from './generated/exchanges.ts';

export type Method = 'get' | 'put' | 'post' | 'patch' | 'delete';

/** A value of the path or of the query; a query value that is null or undefined is left out. */
export type QueryValue = string | number | boolean | null | undefined;

/**
 * The headers a call may send besides those the client sets itself (D3): a closed list, each by its option, its value
 * encoded by the client. No caller names a header: `If-Match`, the content type, the language and the anti-CSRF header
 * stay the client's.
 */
export interface SentHeaders {
  /** The name of a file sent (`X-File-Name`), percent-encoded from its UTF-8 bytes; left out when it is no well-formed text. */
  readonly fileName?: string | undefined;
}

/** What a call gives besides its method and route: values of the path and the query, body, version, headers, cancellation. */
export interface RequestParts {
  readonly path?: Readonly<Record<string, string | number>>;
  readonly query?: Readonly<Record<string, QueryValue>>;
  readonly body?: unknown;
  readonly version?: number;
  readonly headers?: SentHeaders;
  readonly signal?: AbortSignal;
  /** Sent even once the page is left (`pagehide`, ADR 115). */
  readonly keepalive?: boolean;
}

/** A text percent-encoded from its UTF-8 bytes, or null for a text that has none (a lone surrogate). */
function percentEncoded(text: string): string | null {
  try {
    return encodeURIComponent(text);
  } catch {
    return null;
  }
}

/** Each header of {@link SentHeaders}: its name in the contract and its encoding. The only headers a caller can send. */
const SENT = {
  fileName: { name: 'X-File-Name', encode: percentEncoded },
} as const satisfies { readonly [K in keyof SentHeaders]-?: { readonly name: string; readonly encode: (value: string) => string | null } };

/** The name in the contract of a header of {@link SentHeaders} (`X-File-Name` for `fileName`). */
export type SentHeaderName<K extends keyof SentHeaders> = (typeof SENT)[K]['name'];

const isSentOption = (option: string): option is keyof SentHeaders => Object.hasOwn(SENT, option);

/** The names and encoded values of the headers a call sends; an option outside the list, or a value that is no text, is refused before any request. */
function sentHeadersOf(headers: SentHeaders | undefined): [string, string][] {
  const sent: [string, string][] = [];
  for (const [option, value] of Object.entries(headers ?? {}) as [string, unknown][]) {
    if (!isSentOption(option) || (value !== undefined && typeof value !== 'string'))
      throw new Error(`The header ${option} is not one a call sends.`);
    if (value === undefined) continue;
    const encoded = SENT[option].encode(value);
    if (encoded !== null) sent.push([SENT[option].name, encoded]);
  }
  return sent;
}

/** What a copy or a package leaves behind, by kind, zeros among them, as the host counts it (`attachments`, `stale_marks`, `notes`...). */
type LeftOut = Readonly<Record<string, number>>;

/** The headers read from a file reply, or from the reply of a copy (D3): a closed list, each checked. */
export interface ReplyHeaders {
  /** The content hash of an exported package (`X-Package-Content-Sha256`): 64 lowercase hexadecimal digits; absent when the reply names none. */
  readonly contentSha256?: string;
  /** The version of the format of an exported package (`X-Package-Format-Version`): `2.6`, or an earlier one for a package a former version opens. */
  readonly formatVersion?: string;
  /** What an exported package leaves out, its format not carrying it (`X-Package-Left-Out`). */
  readonly packageLeftOut?: LeftOut;
  /** What a `.pmap` copy or a duplication leaves behind (`X-Pmap-Left-Out`): for the copy of one map and for a duplication, no route counts it before. */
  readonly pmapLeftOut?: LeftOut;
}

/** A file reply: its content, as {@link send} gives it, and the headers of the list it carries. */
export interface FileReply<Content = unknown> {
  readonly content: Content;
  readonly headers: ReplyHeaders;
}

/** The counts of a header of what is left behind: `attachments=1, notes=0`. */
const leftOutOf = (value: string): LeftOut =>
  Object.fromEntries(value.split(', ').map((pair) => [pair.slice(0, pair.indexOf('=')), Number(pair.slice(pair.indexOf('=') + 1))]));

const COUNTS = /^[a-z_]+=\d{1,9}(, [a-z_]+=\d{1,9})*$/;

/** Each header of {@link ReplyHeaders}: its name in the contract, the form its value must have, and what it says. */
const READ: { readonly [K in keyof ReplyHeaders]-?: { readonly name: string; readonly form: RegExp; readonly read: (value: string) => NonNullable<ReplyHeaders[K]> } } = {
  contentSha256: { name: 'X-Package-Content-Sha256', form: /^[0-9a-f]{64}$/, read: String },
  formatVersion: { name: 'X-Package-Format-Version', form: /^\d+\.\d+$/, read: String },
  packageLeftOut: { name: 'X-Package-Left-Out', form: COUNTS, read: leftOutOf },
  pmapLeftOut: { name: 'X-Pmap-Left-Out', form: COUNTS, read: leftOutOf },
};

/** The headers of the list a reply carries; a value that has not its form makes the reply invalid, never an empty value. */
function replyHeadersOf(headers: Headers): ReplyHeaders {
  const found: Record<string, string | LeftOut> = {};
  for (const [option, { name, form, read }] of Object.entries(READ)) {
    const value = headers.get(name);
    if (value === null) continue;
    if (!form.test(value)) throw new ApiError(0, INVALID_REPLY, '');
    found[option] = read(value);
  }
  return found;
}

/** The header of the anti-CSRF protection that every write carries (AR-13; 1.x `X-Ariane: 1`). */
export const ANTI_CSRF_HEADER = ['X-Requested-With', 'XMLHttpRequest'] as const;

let requestLanguage: string | null = null;

/** The language sent to the API (`Accept-Language`) so that its messages are in the language of the interface (B-0-17). */
export function setRequestLanguage(language: string | null): void {
  requestLanguage = language;
}

/** The address of a route of the contract (`/api/steps/{id}`) with the values of its path and of its query. */
export function urlOf(route: string, parts: RequestParts = {}): string {
  const path = route.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = parts.path?.[name];
    if (value === undefined) throw new Error(`The value of {${name}} is missing for ${route}.`);
    return encodeURIComponent(String(value));
  });
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(parts.query ?? {}))
    if (value !== null && value !== undefined) query.set(name, String(value));
  const search = query.toString();
  return search === '' ? path : `${path}?${search}`;
}

function headersOf(method: Method, exchange: Exchange, parts: RequestParts): Headers {
  const headers = new Headers(sentHeadersOf(parts.headers));
  // The headers of the client are set last: none of the list bears their names, and none could replace them.
  headers.set('Accept', exchange.accept ?? 'application/json');
  if (method !== 'get') headers.set(...ANTI_CSRF_HEADER);
  if (parts.body !== undefined) headers.set('Content-Type', exchange.body === 'binary' ? 'application/octet-stream' : 'application/json');
  if (parts.version !== undefined) headers.set('If-Match', `"${parts.version}"`);
  if (requestLanguage !== null) headers.set('Accept-Language', requestLanguage);
  return headers;
}

function bodyOf(exchange: Exchange, body: unknown): BodyInit | undefined {
  if (body === undefined) return undefined;
  return exchange.body === 'binary' ? (body as BodyInit) : JSON.stringify(body);
}

const isAbort = (error: unknown, signal: AbortSignal | undefined): boolean =>
  signal?.aborted === true || (error instanceof DOMException && error.name === 'AbortError');

/** The success read as the contract announces it: text, file, or JSON (nothing for an empty body). */
async function replyOf(response: Response, exchange: Exchange): Promise<unknown> {
  if (exchange.reply === 'blob') return response.blob();
  const text = await response.text();
  if (exchange.reply === 'text') return text;
  if (text === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // A body that is not JSON comes from elsewhere than the API (page of IIS, proxy, application stopped).
    throw new ApiError(0, INVALID_REPLY, '');
  }
}

/**
 * Sends a POST of the contract whose reply is a stream of JSON lines (`application/x-ndjson`: the exchanges of the assistant,
 * spec 3.0 section 5) and gives each line read to `onLine`, as it comes, until the stream ends. A refusal before the stream
 * (its status) and a failure of the network are thrown as an {@link ApiError}, a cancellation as it is; a line that is not
 * JSON ends the stream as an invalid reply.
 */
export async function sendStream(route: string, parts: RequestParts, onLine: (line: unknown) => void): Promise<void> {
  const headers = headersOf('post', { accept: 'application/x-ndjson' }, parts);
  let response: Response;
  try {
    response = await fetch(urlOf(route, parts), {
      method: 'POST', headers, body: bodyOf({}, parts.body), credentials: 'same-origin', signal: parts.signal ?? null,
    });
  } catch (error) {
    if (isAbort(error, parts.signal)) throw error;
    throw new ApiError(0, NETWORK_ERROR, '');
  }
  if (!response.ok) throw refusalOf(response.status, await response.text());
  if (response.body === null) throw new ApiError(0, INVALID_REPLY, '');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  const take = (text: string) => {
    if (text.trim() === '') return;
    let line: unknown;
    try {
      line = JSON.parse(text) as unknown;
    } catch {
      throw new ApiError(0, INVALID_REPLY, '');
    }
    onLine(line);
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += value;
      let end = pending.indexOf('\n');
      while (end >= 0) {
        take(pending.slice(0, end));
        pending = pending.slice(end + 1);
        end = pending.indexOf('\n');
      }
    }
    take(pending);
  } catch (error) {
    if (isAbort(error, parts.signal)) throw error;
    throw error instanceof ApiError ? error : new ApiError(0, NETWORK_ERROR, '');
  }
}

/** The success of a call of the contract, with what the contract says it exchanges; every refusal and failure thrown as by {@link send}. */
async function answered(method: Method, route: string, parts: RequestParts): Promise<readonly [Response, Exchange]> {
  const exchange = EXCHANGES[`${method.toUpperCase()} ${route}`] ?? {};
  const url = urlOf(route, parts);
  const init: RequestInit = {
    method: method.toUpperCase(),
    headers: headersOf(method, exchange, parts),
    body: bodyOf(exchange, parts.body),
    credentials: 'same-origin',
    signal: parts.signal ?? null,
    keepalive: parts.keepalive === true,
  };
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (isAbort(error, parts.signal)) throw error;
    throw new ApiError(0, NETWORK_ERROR, '');
  }
  if (!response.ok) throw refusalOf(response.status, await response.text());
  if (method !== 'get') for (const listener of [...written]) listener(route);
  return [response, exchange];
}

/** What hears the writes that succeeded: the route of each, as the contract writes it. */
const written = new Set<(route: string) => void>();

/**
 * Hears every call of the contract that succeeded with another method than GET, by its route as the contract writes it
 * (`/api/projects/{id}/rules`): the shared file reads « modified » again after a write of the project made outside its
 * maps (audit I-04). Gives the end of it.
 */
export function onWritten(listener: (route: string) => void): () => void {
  written.add(listener);
  return () => {
    written.delete(listener);
  };
}

/**
 * Sends a call of the contract (`method`, `route` as the contract writes it) and gives its reply. The browser carries
 * the authentication (`same-origin`: Windows in server mode, the session cookie in desktop mode, B-0-14). A refusal,
 * a failure of the network or a success that is not JSON is thrown as an {@link ApiError}; a cancellation is thrown
 * as it is.
 */
export async function send(method: Method, route: string, parts: RequestParts = {}): Promise<unknown> {
  const [response, exchange] = await answered(method, route, parts);
  return replyOf(response, exchange);
}

/**
 * Sends a call of the contract as {@link send} does, with the same guards and the same refusals, and gives its reply with
 * the headers of {@link ReplyHeaders} it carries (D3). A header of the list whose value has not its form is thrown as an
 * invalid reply; one the reply does not carry is absent.
 */
export async function sendForFile(method: Method, route: string, parts: RequestParts = {}): Promise<FileReply> {
  const [response, exchange] = await answered(method, route, parts);
  const headers = replyHeadersOf(response.headers);
  return { content: await replyOf(response, exchange), headers };
}
