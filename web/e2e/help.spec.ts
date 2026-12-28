// help.spec.ts
// Journeys of the help: the menu « Aide » of the header opens it in a new tab (its entry « Aide en ligne »), served by the host under its policy (no inline script nor style); its summary leads to a chapter and marks it, its search finds a section without its accents and goes to it, a capture is enlarged and drawn; F1 opens it too. An interface in English opens the help in English, whose link leads to the same section in French. The keys an input method takes while it converts are let through by the help, for each family of systems.

import type { CDPSession } from '@playwright/test';
import { cancel, compose, confirm, FAMILIES, fullWidth, statesOf, WINDOWS_FAMILIES, type Family } from './support/ime.ts';
import { chooseInterfaceLanguage, expect, test } from './support/journey.ts';

declare global {
  interface Window {
    violations: string[];
  }
}

/**
 * The trace of a failure keeps the copies of the pages, without the film: with both over these long pages, the tool of the
 * tests (Playwright 1.64.1) often did not close the browser once everything was checked, and the journey ran out of time.
 */
test.use({ trace: { mode: 'retain-on-failure', screenshots: false, snapshots: true } });

test('the help: opened from the Help menu of the header in a new tab under the policy of the host, its summary, its search, a capture enlarged; F1 opens it too', async ({ page, context }) => {
  await context.addInitScript(() => {
    window.violations = [];
    document.addEventListener('securitypolicyviolation', (event) => window.violations.push(`${event.violatedDirective} ${event.blockedURI}`));
  });
  await page.goto('/');
  await expect(page.getByTestId('header-help')).toHaveText('Aide');
  const opened = context.waitForEvent('page');
  await page.getByTestId('header-help').click();
  await page.getByTestId('help-menu-online').click();
  const help = await opened;
  await help.waitForLoadState();
  // The title names the product and its version: « Aide de <produit> 3.1.0 ».
  await expect(help).toHaveTitle(/^Aide de \S+ \d+\.\d+\.\d+$/);
  await expect(help.getByRole('heading', { level: 1 })).toContainText('Vos processus');
  await expect(help.locator('#sidebar .toc-chapter')).toHaveCount(18);

  // The summary leads to a chapter and marks it as the one read.
  await help.locator('#sidebar .toc-chapter > a', { hasText: 'Raccourcis clavier' }).click();
  await expect(help.locator('.toc-chapter.is-current')).toContainText('Raccourcis clavier');
  const shortcut = help.locator('.chapter', { has: help.getByRole('heading', { level: 2, name: 'Raccourcis clavier' }) }).getByRole('row', { name: 'Aide en ligne' });
  await expect(shortcut).toBeVisible();
  await expect(shortcut.locator('kbd')).toHaveText('F1');

  // The search finds a section by its words, without their accents, and goes to it.
  await help.locator('#search').fill('etat cible');
  await expect(help.locator('.result').first()).toContainText('état cible');
  await help.locator('#search').press('Enter');
  await expect(help).toHaveURL(/#s9-6$/);

  // A capture enlarged in its dialog, its image drawn, closed by Escape.
  await help.locator('#s9-6 ~ .shot .zoom').first().click();
  await expect(help.locator('#lightbox')).toBeVisible();
  await expect.poll(() => help.locator('#lightbox-img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await help.keyboard.press('Escape');
  await expect(help.locator('#lightbox')).toBeHidden();
  expect(await help.evaluate(() => window.violations)).toEqual([]);

  // F1 in the application opens the help as well.
  await page.bringToFront();
  const again = context.waitForEvent('page');
  await page.keyboard.press('F1');
  expect((await again).url()).toMatch(/\/aide\/index\.html$/);
  expect(await page.evaluate(() => window.violations)).toEqual([]);
});

test('the help in English: opened from the Help menu of an interface in English, its search, its link to the same section in French; F1 opens it too', async ({ page, context }) => {
  await context.addInitScript(() => {
    window.violations = [];
    document.addEventListener('securitypolicyviolation', (event) => window.violations.push(`${event.violatedDirective} ${event.blockedURI}`));
  });
  await page.goto('/');
  await chooseInterfaceLanguage(page, 'en');
  await expect(page.getByTestId('header-help')).toHaveText('Help');
  const opened = context.waitForEvent('page');
  await page.getByTestId('header-help').click();
  await page.getByTestId('help-menu-online').click();
  const help = await opened;
  await help.waitForLoadState();
  await expect(help).toHaveURL(/\/aide\/en\/index\.html$/);
  // The title names the product and its version: « <product> 3.1.0 help ».
  await expect(help).toHaveTitle(/^\S+ \d+\.\d+\.\d+ help$/);
  await expect(help.locator('html')).toHaveAttribute('lang', 'en');
  await expect(help.locator('#sidebar .toc-chapter')).toHaveCount(18);

  // The search finds the target state, at the place it has in French, and its capture is drawn.
  await help.locator('#search').fill('target state');
  await expect(help.locator('.result').first()).toContainText(/target state/i);
  await help.locator('#search').press('Enter');
  await expect(help).toHaveURL(/#s9-6$/);
  await expect.poll(() => help.locator('#s9-6 ~ .shot img').first().evaluate(async (image: HTMLImageElement) => {
    image.loading = 'eager';
    await image.decode().catch(() => undefined);
    return image.naturalWidth;
  })).toBeGreaterThan(0);

  // The link of the top bar reads the same section in French.
  await help.locator('.lang-switch[hreflang="fr"]').click();
  await expect(help).toHaveURL(/\/aide\/index\.html#s9-6$/);
  await expect(help.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(help.locator('#s9-6')).toContainText('état cible');
  expect(await help.evaluate(() => window.violations)).toEqual([]);

  // F1 in the application opens the help in English as well.
  await page.bringToFront();
  const again = context.waitForEvent('page');
  await page.keyboard.press('F1');
  expect((await again).url()).toMatch(/\/aide\/en\/index\.html$/);
  expect(await page.evaluate(() => window.violations)).toEqual([]);
});

test('the help in Japanese: opened from the Help menu of an interface in Japanese, a search typed, a search typed by conversion, each of its two links to the same section in the other languages; F1 opens it too', async ({ page, context }) => {
  await context.addInitScript(() => {
    window.violations = [];
    document.addEventListener('securitypolicyviolation', (event) => window.violations.push(`${event.violatedDirective} ${event.blockedURI}`));
  });
  await page.goto('/');
  await chooseInterfaceLanguage(page, 'ja');
  await expect(page.getByTestId('header-help')).toHaveText('ヘルプ');
  const opened = context.waitForEvent('page');
  await page.getByTestId('header-help').click();
  // The entry names no other language: the help it opens is in Japanese.
  await expect(page.getByTestId('help-menu-online')).toHaveText(/^オンラインヘルプ/);
  await expect(page.getByTestId('help-menu-online')).not.toContainText('英語');
  await page.getByTestId('help-menu-online').click();
  const help = await opened;
  await help.waitForLoadState();
  await expect(help).toHaveURL(/\/aide\/ja\/index\.html$/);
  // The title names the product and its version: « <product> 3.6.0 ヘルプ ».
  await expect(help).toHaveTitle(/^\S+ \d+\.\d+\.\d+ ヘルプ$/);
  await expect(help.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(help.locator('#sidebar .toc-chapter')).toHaveCount(18);

  // The search finds the target state by its Japanese name, at the place it has in French.
  await help.locator('#search').fill('目標状態');
  await expect(help.locator('.result').first()).toContainText('目標状態');
  await help.locator('#search').press('Enter');
  await expect(help).toHaveURL(/#s9-6$/);
  await expect(help.locator('#s9-6')).toContainText('目標状態');

  // Each link of the top bar reads the same section in its language.
  for (const [language, address, words] of [['fr', /\/aide\/index\.html#s9-6$/, 'état cible'], ['en', /\/aide\/en\/index\.html#s9-6$/, /target state/i]] as const) {
    await help.locator(`.lang-switch[hreflang="${language}"]`).click();
    await expect(help).toHaveURL(address);
    await expect(help.locator('html')).toHaveAttribute('lang', language);
    await expect(help.locator('#s9-6')).toContainText(words);
    await help.locator('.lang-switch[hreflang="ja"]').click();
    await expect(help).toHaveURL(/\/aide\/ja\/index\.html#s9-6$/);
  }

  // The same search typed by conversion, as a Japanese keyboard sends it: the results come once the word is confirmed.
  const cdp = await context.newCDPSession(help);
  await help.locator('#search').fill('');
  await help.locator('#search').focus();
  await compose(cdp, 'windows', statesOf([['m', 'も'], ['k', 'く'], ['hy', 'ひょ'], ['', 'う']]), '目標');
  await confirm(cdp, 'windows', '目標');
  await expect(help.locator('#search')).toHaveValue('目標');
  await expect(help.locator('.result', { hasText: '目標状態' }).first()).toBeVisible();
  expect(await help.evaluate(() => window.violations)).toEqual([]);

  // F1 in the application opens the help in Japanese as well.
  await page.bringToFront();
  const again = context.waitForEvent('page');
  await page.keyboard.press('F1');
  expect((await again).url()).toMatch(/\/aide\/ja\/index\.html$/);
  expect(await page.evaluate(() => window.violations)).toEqual([]);
});

/** A key the input method holds that `support/ime.ts` does not play (Ctrl+K, an arrow that chooses a candidate), as its family sends it: « Process » on Windows, its name elsewhere, the code 229. */
async function held(cdp: CDPSession, family: Family, key: string, code: string, virtual: number, modifiers = 0): Promise<void> {
  const name = WINDOWS_FAMILIES.includes(family) ? 'Process' : key;
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: name, code, modifiers, windowsVirtualKeyCode: 229, nativeVirtualKeyCode: 229 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual });
}

const CTRL = 2;

for (const family of FAMILIES) {
  test(`the help lets the keys of a conversion through: Enter and Escape leave the page, the field and the summary as they are, Ctrl+K keeps the text being converted, Space and an arrow keep the section aimed at (${family})`, async ({ page }) => {
    // A small screen: the summary is a panel, opened by its button and closed by Escape. No smooth scroll: the page reaches
    // a section at once.
    await page.setViewportSize({ width: 900, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/aide/index.html');
    // The section aimed at is a subtitle: the summary never marks it as the one read, but the section above it, so only a
    // key can make the page forget it, and the language link would then open that section.
    const aimed = await page.locator('main h3[id]:not(:has(.num))').first().getAttribute('id') ?? '';
    await page.evaluate((id) => { location.hash = id; }, aimed);
    const hash = () => page.evaluate(() => location.hash);
    await expect.poll(hash).toBe(`#${aimed}`);
    await expect(page.locator('#sidebar [aria-current="location"]')).toHaveCount(1);
    await page.locator('#nav-toggle').click();
    await expect(page.locator('html')).toHaveClass(/(^| )nav-open( |$)/);
    const search = page.locator('#search');
    const cdp = await page.context().newCDPSession(page);
    const letters = Array.from({ length: 5 }, (_, index) => fullWidth('cible'.slice(0, index + 1)));

    // Words in the field, then a word under conversion, its letters in full width as with the input method on: the
    // results are shown and the first one is chosen, that a key let through to the help would open.
    await search.fill('etat ');
    await compose(cdp, family, letters);
    await expect(page.locator('.result[aria-selected="true"]')).toBeVisible();

    // Enter confirms the conversion: the page stays where it is, the field keeps its text, the summary stays open.
    await confirm(cdp, family, fullWidth('cible'));
    await expect(search).toHaveValue(`etat ${fullWidth('cible')}`);
    expect(await hash()).toBe(`#${aimed}`);
    await expect(page.locator('#results')).toBeVisible();
    await expect(page.locator('html')).toHaveClass(/(^| )nav-open( |$)/);

    // Ctrl+K taken by a conversion selects nothing: the text being converted stays as it is.
    await compose(cdp, family, [fullWidth('s')]);
    await held(cdp, family, 'k', 'KeyK', 75, CTRL);
    expect(await search.evaluate((field: HTMLInputElement) => [field.selectionStart === field.selectionEnd, field.selectionEnd === field.value.length])).toEqual([true, true]);

    // Escape gives the conversion up: the help leaves the field focused and the summary open. The field keeps what was
    // confirmed; on a key named Escape, Chromium itself empties a search field, with no script in the page (the families
    // that name the key; Windows names it « Process »), so the text is checked where the browser leaves it.
    await cancel(cdp, family);
    await expect(search).toBeFocused();
    await expect(page.locator('html')).toHaveClass(/(^| )nav-open( |$)/);
    expect(await hash()).toBe(`#${aimed}`);
    if (WINDOWS_FAMILIES.includes(family)) await expect(search).toHaveValue(`etat ${fullWidth('cible')}`);

    // The Space that converts and the arrow that chooses a candidate keep the section aimed at: the language link opens it.
    await compose(cdp, family, statesOf([['k', 'か'], ['k', 'く'], ['n', 'に'], ['n', 'ん']]), '確認');
    await held(cdp, family, 'ArrowDown', 'ArrowDown', 40);
    await confirm(cdp, family, '確認');
    await page.locator('.lang-switch').first().click();
    await expect(page).toHaveURL(new RegExp(`/aide/en/index\\.html#${aimed}$`));
  });
}
