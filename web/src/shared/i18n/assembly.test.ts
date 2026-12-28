// assembly.test.ts
// The punctuation that joins translated texts, by the language of the texts (task 2.22): each function in French, English, Japanese and Chinese (the English form until its own), the French as the 3.5 wrote it, the six keys in each of these languages, none of them blank, a text typed by a person kept as typed, a member left open refused in a writing without spaces between sentences.

import { aside, clauses, factSeparator, facts, labelled, listed, sentences } from './assembly.ts';
import { i18next, loadLanguage, type Translate } from './i18n.ts';

const translate = (language: string): Translate => (key, options) => i18next.getFixedT(language)(key, options);
const french = translate('fr');
const english = translate('en');
const japanese = translate('ja');
const chinese = translate('zh');

beforeAll(async () => {
  for (const language of ['en', 'ja', 'zh']) await loadLanguage(language);
});

describe('an enumeration without a conjunction (listed)', () => {
  it('joins by a comma and a space in French and English, by the ideographic comma alone in Japanese', () => {
    expect([french, english, japanese, chinese].map((t) => listed(['Libellé', 'Couloir'], t))).toEqual(['Libellé, Couloir', 'Libellé, Couloir', 'Libellé、Couloir', 'Libellé, Couloir']);
    expect(listed(['ラベル', '自動化'], japanese)).toBe('ラベル、自動化');
  });

  it('filters nothing: an empty first item leaves the separator alone, one item or none gives itself or nothing', () => {
    expect([listed(['', 'mieux'], french), listed(['', 'better'], english), listed(['', '改善'], japanese)]).toEqual([', mieux', ', better', '、改善']);
    expect([listed(['Seul'], french), listed([], japanese)]).toEqual(['Seul', '']);
  });
});

describe('members of a sentence (clauses)', () => {
  it('joins by « ; » in French, « ; » without a space before in English, the full-width semicolon alone in Japanese', () => {
    expect([french, english, japanese, chinese].map((t) => clauses(['A : 1', 'B : 2'], t))).toEqual(['A : 1 ; B : 2', 'A : 1; B : 2', 'A : 1；B : 2', 'A : 1; B : 2']);
    // The members joined already hold the ideographic comma: the second level stays apart from the first.
    expect(clauses(['申請書（紙、待ち 4 時間）', '台帳'], japanese)).toBe('申請書（紙、待ち 4 時間）；台帳');
  });
});

describe('whole sentences one after the other (sentences)', () => {
  it('joins by a space in French and English, by nothing in Japanese', () => {
    expect(sentences(['Référentiel chargé.', 'Ajoutées : 2'], french)).toBe('Référentiel chargé. Ajoutées : 2');
    expect(sentences(['Rule set loaded.', 'Added: 2'], english)).toBe('Rule set loaded. Added: 2');
    expect(sentences(['ルール集を読み込みました。', '追加：2'], japanese)).toBe('ルール集を読み込みました。追加：2');
    expect(sentences(['规则集已加载。', '新增：2'], chinese)).toBe('规则集已加载。 新增：2');
    expect(sentences(['Un.', 'Deux.', 'Trois.'], french)).toBe('Un. Deux. Trois.');
  });

  it('keeps a text typed by a person as typed, its braces and its references included', () => {
    expect(sentences(['{{text}}.', '$t(app.name) {{next}}'], french)).toBe('{{text}}. $t(app.name) {{next}}');
    expect(sentences(['{{next}}。', '{{text}}'], japanese)).toBe('{{next}}。{{text}}');
  });

  it('refuses, in a writing without spaces between sentences, a member followed by another that does not close its sentence', () => {
    expect(() => sentences(['ルール集を読み込みました', '追加：2'], japanese)).toThrow(/ルール集を読み込みました/);
    // Closed by a full stop or a question mark of either width, a closing quotation after it; the last member is free.
    expect(sentences(['保存しますか？', '「保存しました。」', '閉じる'], japanese)).toBe('保存しますか？「保存しました。」閉じる');
    // A writing with spaces between sentences reads a member left open with its space: nothing is refused.
    expect(sentences(['Sans point', 'Phrase.'], french)).toBe('Sans point Phrase.');
  });
});

describe('a precision between parentheses (aside)', () => {
  it('writes half-width parentheses after a space in French and English, full-width ones without a space in Japanese', () => {
    expect([french, english, japanese, chinese].map((t) => aside('Devis', 'produit', t))).toEqual(['Devis (produit)', 'Devis (produit)', 'Devis（produit）', 'Devis (produit)']);
    expect(aside('申請書', listed(['受領', '待ち 4 時間'], japanese), japanese)).toBe('申請書（受領、待ち 4 時間）');
  });

  it('keeps a backslash typed by a person as typed (r2)', () => {
    expect([aside('a\\b', 'c\\d', french), aside('a\\b', 'c\\d', japanese)]).toEqual(['a\\b (c\\d)', 'a\\b（c\\d）']);
    expect([sentences(['a\\b.', 'c\\d'], french), sentences(['a\\b。', 'c\\d'], japanese)]).toEqual(['a\\b. c\\d', 'a\\b。c\\d']);
  });

  it('keeps a text typed by a person as typed, its braces and its references included', () => {
    expect(aside('$t(app.name)', '{{note}}', french)).toBe('$t(app.name) ({{note}})');
    expect(aside('{{main}}', '$t(app.name)', japanese)).toBe('{{main}}（$t(app.name)）');
    // i18next puts a value in place of the first occurrence of the next name: a first text that holds that name stays as typed all the same.
    expect([aside('{{note}}', 'produit', french), aside('{{note}} {{main}}', '受領', japanese)]).toEqual(['{{note}} (produit)', '{{note}} {{main}}（受領）']);
  });
});

describe('a precision in Latin letters, a shortcut included (reprise b)', () => {
  it('takes the one form of its language whatever its writing: full-width parentheses without a space in Japanese, the keys as written', () => {
    expect([aside('元に戻す', 'Ctrl+Z', japanese), aside('期間', 'min', japanese), aside('サイズ', 'MB', japanese)]).toEqual(['元に戻す（Ctrl+Z）', '期間（min）', 'サイズ（MB）']);
    expect([aside('Annuler', 'Ctrl+Z', french), aside('Undo', 'Ctrl+Z', english), aside('撤销', 'Ctrl+Z', chinese)]).toEqual(['Annuler (Ctrl+Z)', 'Undo (Ctrl+Z)', '撤销 (Ctrl+Z)']);
  });
});

describe('a label and its value (labelled, reprise b)', () => {
  it('writes « : » after a space in French, after the label alone in English and Chinese, the full-width colon alone in Japanese', () => {
    expect([french, english, japanese, chinese].map((t) => labelled('Chapitres', 'Étape 7', t))).toEqual(['Chapitres : Étape 7', 'Chapitres: Étape 7', 'Chapitres：Étape 7', 'Chapitres: Étape 7']);
    expect(labelled('マップを開く', '購買', japanese)).toBe('マップを開く：購買');
  });

  it('keeps a text typed by a person as typed, the name of the second text included', () => {
    expect([labelled('{{value}}', 'Achats', french), labelled('$t(app.name)', '{{label}}', japanese)]).toEqual(['{{value}} : Achats', '$t(app.name)：{{label}}']);
    expect([labelled('Genre $&', 'coût $&', french), labelled('種類 $1', '費用 $&', japanese)]).toEqual(['Genre $& : coût $&', '種類 $1：費用 $&']);
  });
});

describe('facts side by side (facts and factSeparator, reprise c)', () => {
  it('joins by a middle dot between spaces in French, English and Chinese, by the Japanese middle dot alone in Japanese', () => {
    expect([french, english, japanese, chinese].map((t) => facts(['VIS-E003', 'Conforme ?'], t))).toEqual(['VIS-E003 · Conforme ?', 'VIS-E003 · Conforme ?', 'VIS-E003・Conforme ?', 'VIS-E003 · Conforme ?']);
    expect([french, english, japanese, chinese].map((t) => factSeparator(t))).toEqual([' · ', ' · ', '・', ' · ']);
    expect(facts(['頻度：毎日', '30 分', 'リードタイム 2 日'], japanese)).toBe('頻度：毎日・30 分・リードタイム 2 日');
  });

  it('filters nothing and keeps each fact as given: an empty last fact leaves the separator alone, one fact or none gives itself or nothing', () => {
    expect([facts(['heures ouvrées', ''], french), facts(['就業時間', ''], japanese)]).toEqual(['heures ouvrées · ', '就業時間・']);
    expect([facts(['Calc'], japanese), facts([], japanese), facts(['{{value}}', '$&'], french)]).toEqual(['Calc', '', '{{value}} · $&']);
  });
});

describe('the mixed cases in Japanese: a Latin member, a closing bracket of either width, two levels', () => {
  it('writes no space around the full-width signs, whatever the member they touch', () => {
    expect([listed(['Excel', '蔵書台帳'], japanese), listed(['Word', 'Excel', '蔵書台帳'], japanese), aside('利用案内', 'PDF', japanese), aside('Excel', '作成', japanese)])
      .toEqual(['Excel、蔵書台帳', 'Word、Excel、蔵書台帳', '利用案内（PDF）', 'Excel（作成）']);
    expect([listed(['TOSHO-E002（そのまま使える割合 90%）', '別のマップのステップ'], japanese), clauses(['PRET-009（未定義のルール）', 'PRET-001 図書貸出の期間'], japanese),
      listed(['案内状 (A4)', '名簿'], japanese)])
      .toEqual(['TOSHO-E002（そのまま使える割合 90%）、別のマップのステップ', 'PRET-009（未定義のルール）；PRET-001 図書貸出の期間', '案内状 (A4)、名簿']);
  });

  it('nests a precision in a list, a list in a precision, both in members: the semicolon above the comma', () => {
    expect(listed([aside('休暇申請書', '受領', japanese), aside('承認通知', '作成', japanese)], japanese)).toBe('休暇申請書（受領）、承認通知（作成）');
    expect(aside('利用申込書', listed(['TOSHO-E001 から', '2 時間の待ち', 'そのまま使える割合 85%'], japanese), japanese)).toBe('利用申込書（TOSHO-E001 から、2 時間の待ち、そのまま使える割合 85%）');
    expect(clauses([aside('休暇申請書', listed(['紙', '4 時間の待ち'], japanese), japanese), aside('出勤簿', listed(['KYUKA-E001 から', '2 時間の待ち'], japanese), japanese)], japanese))
      .toBe('休暇申請書（紙、4 時間の待ち）；出勤簿（KYUKA-E001 から、2 時間の待ち）');
  });

  it('adds nothing to a single member or to none', () => {
    expect([listed(['ラベル'], japanese), clauses(['実行者：図書係'], japanese), sentences(['この削除は元に戻せません。'], japanese)]).toEqual(['ラベル', '実行者：図書係', 'この削除は元に戻せません。']);
    expect([listed([], japanese), clauses([], japanese), sentences([], japanese)]).toEqual(['', '', '']);
  });
});

describe('the notice of a rule set loaded with its counts, a key of its own (rules.loaded_counts)', () => {
  it('writes the counts after the sentence: French and English as the 3.5, Japanese without a space', () => {
    const notice = (t: Translate) => t('rules.loaded_counts', {
      loaded: t('rules.loaded'), counts: listed([t('rules.added', { count: 2 }), t('rules.modified', { count: 1 }), t('rules.removed', { count: 0 })], t),
    });
    expect([notice(french), notice(english), notice(japanese)]).toEqual([
      'Référentiel chargé. Ajoutées : 2, Modifiées : 1, Supprimées : 0', 'Rule set loaded. Added: 2, Modified: 1, Deleted: 0', 'ルール集を読み込みました。追加：2、変更：1、削除：0',
    ]);
    expect(notice(chinese)).toBe(`${chinese('rules.loaded')} ${listed([chinese('rules.added', { count: 2 }), chinese('rules.modified', { count: 1 }), chinese('rules.removed', { count: 0 })], chinese)}`);
  });
});

describe('the six keys of the punctuation, in each language written by the task (ui:assembly.*)', () => {
  it('give the forms of the framing, French as the 3.5 wrote it, Chinese the English form until its own', () => {
    const forms = (t: Translate) => [t('assembly.list'), t('assembly.clauses'), t('assembly.sentences', { text: 'a', next: 'b' }), t('assembly.aside', { main: 'a', note: 'b' }), t('assembly.facts'),
      t('assembly.labelled', { label: 'a', value: 'b' })];
    expect(forms(french)).toEqual([', ', ' ; ', 'a b', 'a (b)', ' · ', 'a : b']);
    expect(forms(english)).toEqual([', ', '; ', 'a b', 'a (b)', ' · ', 'a: b']);
    // The sentences of a writing without spaces follow each other by nothing, yet the key is not blank: a language file holds no blank text (ADR 134).
    expect(forms(japanese)).toEqual(['、', '；', 'ab', 'a（b）', '・', 'a：b']);
    expect([french, english, japanese, chinese].map((t) => t('assembly.sentences').trim() === '')).toEqual([false, false, false, false]);
    expect(forms(chinese)).toEqual(forms(english));
  });
});
