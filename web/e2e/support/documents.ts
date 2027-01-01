// documents.ts
// What the journeys of the documents of the steps share (3.7, lot A): a map laid out by the host with its steps by their code, a document produced and received, the images of a map and their bytes read from the host, the screenshots kept beside the report of the journeys, and a page that tells what it logs and what it writes.

import { mkdirSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import type { Api, MapRead } from './api.ts';
import type { ImageRead } from './pictures.ts';

/** A step to lay out: its label, and its type when it is no task. */
export type StepSpec = string | readonly [label: string, type: string];

export interface Laid {
  readonly projectId: string;
  readonly code: string;
  readonly mapId: string;
  readonly lane: string;
  /** The identifiers of the steps, in their order: the first is `CODE-E001`. */
  readonly steps: readonly string[];
  readonly read: () => Promise<MapRead>;
  readonly images: () => Promise<ImageRead[]>;
}

/** A project with one map: its steps in the first lane, one per column, and a second lane left empty (a place to click on nothing). */
export async function layOut(api: Api, code: string, name: string, specs: readonly StepSpec[], language = 'fr', classification: string | null = null): Promise<Laid> {
  const { id: projectId, mapId } = await api.project(code, name, language, classification);
  const lane = (await api.map(mapId)).lanes[0]?.id ?? '';
  await api.lane(mapId, language === 'ja' ? '支援' : 'Support');
  const steps: string[] = [];
  for (const [column, spec] of specs.entries()) steps.push(await api.step(mapId, lane, column, typeof spec === 'string' ? spec : spec[0], typeof spec === 'string' ? 'task' : spec[1]));
  const read = () => api.map(mapId);
  return { projectId, code, mapId, lane, steps, read, images: async () => imagesOf(await read()) };
}

/** The images of a map with the fields the 3.7 adds to them. */
export const imagesOf = (map: MapRead): ImageRead[] => map.attachments ?? [];

/** A document produced by a step; its identifier. */
export async function output(api: Api, stepId: string, name: string): Promise<string> {
  const made = await api.send<{ outputs: { document: { id: string; name: string } }[] }>('POST', `/api/steps/${stepId}/documents`, {
    direction: 'output', name, location: null, wait_hours: null, share_confirmed: null,
  });
  return made.outputs.find((item) => item.document.name === name)?.document.id ?? '';
}

/** A document received by a step said used by it. */
export async function receive(api: Api, stepId: string, documentId: string): Promise<void> {
  await api.send('PUT', `/api/steps/${stepId}/uses/${documentId}`, { wait_hours: null, percent_complete_accurate: null, pain_point: null, lost_hours_per_month: null }, 0);
}

/** The bytes the host serves at an address, read with the identity of the page; its status and its type. */
export async function bytesAt(page: Page, address: string): Promise<{ status: number; type: string; bytes: Buffer }> {
  const read = await page.evaluate(async (path) => {
    const response = await fetch(path, { credentials: 'same-origin' });
    const bytes = new Uint8Array(await response.arrayBuffer());
    let text = '';
    for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
    return { status: response.status, type: response.headers.get('Content-Type') ?? '', base64: btoa(text) };
  }, address);
  return { status: read.status, type: read.type, bytes: Buffer.from(read.base64, 'base64') };
}

/** The format the first bytes of a picture say. */
export function formatOf(bytes: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (bytes[0] === 0xFF && bytes[1] === 0xD8) return 'jpeg';
  if (bytes.subarray(1, 4).toString('latin1') === 'PNG') return 'png';
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

/** What a picture carries beside its pixels that names a text, a date, a place or a device, by the marks of the three formats. */
export const carriedMarks = (bytes: Buffer): string[] => ['tEXt', 'iTXt', 'zTXt', 'eXIf', 'Exif', 'EXIF', 'XMP ', 'http://ns.adobe.com'].filter((mark) => bytes.includes(Buffer.from(mark, 'latin1')));

/**
 * A screenshot of the journey, kept with its results, and beside the report of the journeys when `E2E_CAPTURES` names a
 * folder. In server mode the header shows the account of the machine: the page is cut under it.
 */
export async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const header = process.env.E2E_MODE === 'server' ? 56 : 0;
  const size = page.viewportSize() ?? { width: 1366, height: 768 };
  const clip = { x: 0, y: header, width: size.width, height: size.height - header };
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), clip });
  const folder = process.env.E2E_CAPTURES;
  if (folder === undefined || folder === '') return;
  mkdirSync(folder, { recursive: true });
  await page.screenshot({ path: joinPath(folder, `${name}.png`), clip });
}

/**
 * What a page did wrong while a journey ran: its errors, the faults it wrote to its console, and each request the host
 * refused, as « METHOD path status » (the console says a refusal without its address: the request says it).
 */
export function watch(page: Page): { readonly faults: string[] } {
  const faults: string[] = [];
  page.on('pageerror', (error) => faults.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) faults.push(`console: ${message.text()}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) faults.push(`${response.request().method()} ${new URL(response.url()).pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '{id}')} ${String(response.status())}`);
  });
  return { faults };
}

/** The requests of a page that write, each as « METHOD path », from the moment it is called. */
export function writesOf(page: Page): string[] {
  const writes: string[] = [];
  page.on('request', (request) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  return writes;
}
