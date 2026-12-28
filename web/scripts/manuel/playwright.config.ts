// playwright.config.ts
// The captures of the user manual: the real host in desktop mode, under a fictitious account, the sample project and a small project of purchases, in French, at one and a half times the density of the screen.

import { join, resolve } from 'node:path';
import { defineConfig } from '@playwright/test';
import base from '../../playwright.config.ts';
import { MODE } from '../../e2e/support/run.ts';
import { TEXTS } from './texts.ts';

/** The fictitious user of the captures: a workshop, neither a first name, nor a real login, nor the name of a machine on a capture. */
const DEMO_ACCOUNT = 'POSTE\\atelier';

const web = resolve(import.meta.dirname, '..', '..');
/** The browser reads and writes numbers as the language of the captures does: a number field shows 7.5 in English and in Japanese, 7,5 in French. A number field follows the language the browser itself was started in, not the one of the page: hence the argument of its launch too. */
const LOCALE = TEXTS.browser_locale;
const server = base.webServer;
if (server === undefined || Array.isArray(server)) throw new Error('The journeys start one host.');
if (MODE !== 'desktop') throw new Error('The captures of the manual show the desktop mode only (E2E_MODE unset).');
if (!process.env.MANUEL_CAPTURES) throw new Error('MANUEL_CAPTURES names the folder of the captures, outside the repository.');

export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: 'captures.ts',
  outputDir: join(web, 'test-results', 'manuel'),
  timeout: 15 * 60_000,
  globalSetup: join(web, 'e2e', 'support', 'global-setup.ts'),
  projects: (base.projects ?? []).map((project) => ({ ...project, use: { ...project.use, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, launchOptions: { ...project.use?.launchOptions, args: [...(project.use?.launchOptions?.args ?? []), `--lang=${LOCALE}`] } } })),
  // The hours and the days shown (a milestone, a photo, a shared file) are those of UTC, never of the time zone of the machine; no failure leaves a screenshot of the page elsewhere than in MANUEL_FAILURES.
  use: { ...base.use, locale: LOCALE, timezoneId: 'UTC', actionTimeout: 10_000, trace: 'off', screenshot: 'off' },
  webServer: { ...server, cwd: web, env: { ...server.env, E2E_ACCOUNT: DEMO_ACCOUNT } },
});
