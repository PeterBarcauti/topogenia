// release-diff.test.mjs
// Tests of the comparison of a package audited with the one published (3.6, lot 13, independent review of the zone 3, m-Z3-5): on stand-ins, the month of the release in the foot of a help page put back in the language of the page, as the day in the bundle is; any other change of a page, or a month that is not the one of its package, refused; run by node --test from the root of the sources.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('release-diff.mjs', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'release-diff-'));
after(() => rmSync(work, { recursive: true, force: true }));

/** A help page as the manual writes it: its language, a text, its foot with the month of the release. */
const page = (language, month, text = 'Workshop of November 2026') =>
  `<!DOCTYPE html>\n<html lang="${language}">\n<p>${text}</p>\n<footer class="foot"><span>Product 3.6.0 \u00B7 Help \u00B7 ${month}</span><span>Fictitious.</span></footer>\n</html>\n`;

/** A package of the pages given, by the folder of their language (the default one at the root), and a bundle that carries the day. */
function packageOf(name, day, pages) {
  const folder = join(work, name);
  const files = { 'wwwroot/assets/index.js': `const day="${day}";`, ...Object.fromEntries(Object.entries(pages).map(([key, text]) => [`wwwroot/aide/${key}index.html`, text])) };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  return folder;
}

let run = 0;
function compare(audited, published, days = ['2026-11-26', '2026-12-01']) {
  run += 1;
  const folders = [packageOf(`${run}-audited`, days[0], audited), packageOf(`${run}-published`, days[1], published)];
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, ...folders, ...days], { encoding: 'utf8' });
  return { status, stdout, stderr };
}

describe('the month of the release in the help pages', () => {
  it('is put back in the language of each page, its first letter kept, and nowhere but in the foot', () => {
    const { status, stdout, stderr } = compare(
      { '': page('fr', 'Novembre 2026'), 'en/': page('en', 'November 2026'), 'ja/': page('ja', '2026\u5E7411\u6708') },
      { '': page('fr', 'D\u00E9cembre 2026'), 'en/': page('en', 'December 2026'), 'ja/': page('ja', '2026\u5E7412\u6708') });
    assert.equal(stderr, '');
    assert.equal(status, 0);
    assert.match(stdout, /4 the same once the day and the names put back/);
  });

  it('changes nothing when both days are of the same month', () => {
    const same = { 'en/': page('en', 'December 2026') };
    assert.equal(compare(same, same, ['2026-12-20', '2026-12-29']).status, 0);
  });

  it('hides no other change: a text of the page, a month that is not the one of the publication', () => {
    const audited = { 'en/': page('en', 'November 2026') };
    for (const published of [page('en', 'December 2026', 'Workshop of December 2026'), page('en', 'January 2027')]) {
      const { status, stderr } = compare(audited, { 'en/': published });
      assert.equal(status, 1, published);
      assert.match(stderr, /wwwroot\/aide\/en\/index\.html: differs by more than the month of the release/);
    }
  });
});
