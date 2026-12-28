// capturePrompt.ts
// The whiteboard capture prompt, version 6, as the product copies it: the text of PROMPT_capture_tableau_v6.md without its two lines of header, and the JSON schema of the answer the prompt carries, which the reading of an answer follows (task 13.30).

import source from './PROMPT_capture_tableau_v6.md?raw';

/** The prompt given to the AI with the photo: the file from its title on, its two comment lines of header left out; its ends of line are those of the repository, whatever a checkout made of them. */
export const CAPTURE_PROMPT: string = source.replace(/\r\n/g, '\n').replace(/^(?:<!--[^\n]*-->\n)+\s*/, '');

/** The version of .pmap the prompt asks for. */
export const CAPTURE_VERSION = '1.7';

/** A JSON schema, read as the prompt writes it. */
export type Shape = Readonly<Record<string, unknown>>;

let schema: Shape | null = null;

/**
 * The schema of the answer: the last block of JSON of the prompt, read once. The reading of an answer has no list of
 * fields of its own, so that it never refuses what the prompt asks nor accepts what the prompt forbids.
 */
export function captureSchema(): Shape {
  if (schema === null) {
    const open = CAPTURE_PROMPT.lastIndexOf('```json\n');
    const close = CAPTURE_PROMPT.lastIndexOf('```');
    schema = JSON.parse(CAPTURE_PROMPT.slice(open + '```json\n'.length, close)) as Shape;
  }
  return schema;
}

/**
 * The value of the field `format` the prompt asks for: the constant its schema writes, read there and spelled nowhere
 * in the interface, as the name of the product it is made of.
 */
export function captureFormat(): string {
  const format = (captureSchema().properties as { readonly format?: { readonly const?: unknown } } | undefined)?.format?.const;
  return typeof format === 'string' ? format : '';
}
