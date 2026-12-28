// scriptList.test.ts
// The sentences of a presentation that hold a list of documents (task 2.22): a space between a list that ends with a sign of half width and the kana or the ideograph after it, none after a sign of full width, the cases of the contract one by one; French, English and Chinese as they were, to the byte.

import { i18next, loadLanguage, type Translate } from '../../../../shared/i18n/i18n.ts';
import { withList } from './script.ts';

const translate = (language: string): Translate => (key, options) => i18next.getFixedT(language)(key, options);
const RECEIVES = 'presenter.say.inputs';
const PRODUCES = 'presenter.say.outputs';

beforeAll(async () => {
  for (const language of ['en', 'ja', 'zh']) await loadLanguage(language);
});

describe('a list of documents in a sentence of a writing without spaces between its words (task 2.22)', () => {
  it('says each case of the contract as written, from the language file', () => {
    const t = translate('ja');
    const cases: readonly [string, string, string][] = [
      [RECEIVES, 'Excel シート（休暇管理）', 'Excel シート（休暇管理）を受領します。'],
      [RECEIVES, '発注書', '発注書を受領します。'],
      [RECEIVES, 'PDF', 'PDF を受領します。'],
      [PRODUCES, 'Excel シート（休暇管理）、PDF', 'Excel シート（休暇管理）、PDF を作成します。'],
      [RECEIVES, 'Purchase order', 'Purchase order を受領します。'],
      [RECEIVES, 'ISO 9001', 'ISO 9001 を受領します。'],
      [RECEIVES, 'PDF、Word 文書、Excel シート、ほか 2 件', 'PDF、Word 文書、Excel シート、ほか 2 件を受領します。'],
      [RECEIVES, '報告書 (最終)', '報告書 (最終) を受領します。'],
      [RECEIVES, 'v2.0', 'v2.0 を受領します。'],
      [RECEIVES, 'No.', 'No. を受領します。'],
      [PRODUCES, 'v2.', 'v2. を作成します。'],
      [RECEIVES, '様式Ａ', '様式Ａを受領します。'],
      [PRODUCES, '案内２', '案内２を作成します。'],
      [RECEIVES, 'Guide (v2)', 'Guide (v2) を受領します。'],
      [PRODUCES, '利用申込書、Guide (v2)', '利用申込書、Guide (v2) を作成します。'],
      [RECEIVES, '手引き "A"', '手引き "A" を受領します。'],
      [RECEIVES, 'コピー', 'コピーを受領します。'],
    ];
    expect(cases.map(([key, list]) => withList(key, list, t))).toEqual(cases.map(([, , said]) => said));
  });

  it('says the list Intl writes for two documents in Japanese, the ideographic comma between them', () => {
    const list = new Intl.ListFormat('ja', { style: 'long', type: 'conjunction' }).format(['Excel シート（休暇管理）', 'PDF']);
    expect(withList(PRODUCES, list, translate('ja'))).toBe('Excel シート（休暇管理）、PDF を作成します。');
  });

  it('never doubles a space a sentence writes already, nor adds one before a sign of punctuation', () => {
    const sentence = (template: string): Translate => (_key, options) => template.replace('{{list}}', String(options?.list));
    expect(withList(RECEIVES, 'PDF', sentence('{{list}} を受領します。'))).toBe('PDF を受領します。');
    expect(withList(RECEIVES, 'PDF', sentence('受領：{{list}}。'))).toBe('受領：PDF。');
    expect(withList(RECEIVES, 'PDF', sentence('受領します'))).toBe('受領します');
  });

  it('leaves French, English and Chinese as they were, to the byte', () => {
    const lists = ['Excel シート（休暇管理）', '発注書', 'PDF', 'Purchase order', 'ISO 9001', '報告書 (最終)', 'v2.0', '様式Ａ', 'Guide (v2)', 'Devis, un PDF : Facture'];
    for (const language of ['fr', 'en', 'zh']) {
      const t = translate(language);
      for (const key of [RECEIVES, PRODUCES]) expect(lists.map((list) => withList(key, list, t))).toEqual(lists.map((list) => t(key, { list })));
    }
  });
});
