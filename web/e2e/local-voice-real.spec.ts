// local-voice-real.spec.ts
// Journey of the local voice with the real engines (3.6, lot 12), played only when LOCAL_VOICE_FILES names a folder laid out as the product ships it (`engines`, `packs/<language>`): a Japanese map presented with the voice on, the sentence made by the host and played by the page, under the content security policy of the product.

import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, openMap, test } from './support/journey.ts';
import { MODE, RUN_FOLDER } from './support/run.ts';

const FILES = process.env.LOCAL_VOICE_FILES ?? '';
/** A Japanese map of the gallery of the site: its sentences are read by the Japanese voice. */
const MAP = process.env.LOCAL_VOICE_MAP ?? '';
/** Where the starter of the journeys runs from: the engines are looked for under its own folder, as under the folder of the product. */
const STARTER = join(import.meta.dirname, '..', '..', 'tests', 'Topogenia.EndToEnd.Host', 'bin', 'Debug');

test.skip(MODE !== 'desktop' || !existsSync(join(FILES, 'engines')) || !existsSync(MAP), 'the real engines and a Japanese map are named by LOCAL_VOICE_FILES and LOCAL_VOICE_MAP');

test.beforeAll(() => {
  for (const framework of readdirSync(STARTER)) cpSync(join(FILES, 'engines'), join(STARTER, framework, 'voice', 'engines'), { recursive: true });
  // The pack as a person drops it: in the folder of the data of the account.
  cpSync(join(FILES, 'packs'), join(RUN_FOLDER, 'voices'), { recursive: true });
});

test('a Japanese map presented with the voice on: the host makes the sentence and the page plays it', async ({ page, api }) => {
  test.setTimeout(120_000);
  const seen: string[] = [];
  page.on('console', (message) => seen.push(`console ${message.type()}: ${message.text()}`));
  page.on('pageerror', (error) => seen.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.url().includes('/speech')) seen.push(`${response.request().method()} ${new URL(response.url()).pathname} ${String(response.status())}`);
  });
  await page.addInitScript(() => {
    localStorage.setItem('app.presenterVoice', '1');
    localStorage.setItem('app.presenterVoiceAsked', '1');
    const played = { started: 0, ended: 0 };
    (window as unknown as { played: typeof played }).played = played;
    const start = Object.getOwnPropertyDescriptor(AudioBufferSourceNode.prototype, 'start')?.value as (this: AudioBufferSourceNode, ...rest: (number | undefined)[]) => void;
    AudioBufferSourceNode.prototype.start = function (...rest) {
      played.started += 1;
      this.addEventListener('ended', () => {
        played.ended += 1;
      });
      start.apply(this, rest);
    };
  });
  const opened = await api.send<{ id: string }>('POST', '/api/projects/import-pmap', { content: readFileSync(MAP, 'utf8'), code: 'VOIX', name: null });
  const mapId = (await api.get<{ root_map_id: string }>(`/api/projects/${opened.id}`)).root_map_id;
  await openMap(page, mapId);
  const voices = await page.evaluate(async () => (await fetch('/api/speech/voices', { credentials: 'same-origin' })).text());
  seen.push(`voices ${voices}`);
  await page.getByTestId('ribbon-present').click();
  await expect(page.getByTestId('presenter')).toBeVisible();
  await page.keyboard.press('Space');
  const played = () => page.evaluate(() => (window as unknown as { played: { started: number; ended: number } }).played);
  await expect.poll(async () => (await played()).started, { timeout: 60_000, message: seen.join('\n') }).toBeGreaterThan(0);
  console.log(seen.join('\n'));
  expect(seen.filter((line) => line.startsWith('POST') && line.endsWith(' 200')).length).toBeGreaterThan(0);
});
