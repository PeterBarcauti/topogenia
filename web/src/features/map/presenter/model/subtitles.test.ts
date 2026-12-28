// subtitles.test.ts
// A sentence cut into subtitles of two lines (ADR 097, ADR 099): at a space or after a punctuation for the alphabets, after a full-width punctuation for the scripts written without spaces, by the columns a character takes, never inside a character, where the one rule of the lines lets a line break (decision 147); the time a sentence stays follows its width.

import { chunksOf, widthOf } from './subtitles.ts';
import { lineMs } from './timing.ts';

describe('a sentence cut into subtitles (Netflix: 42 characters a line, two lines)', () => {
  it('keeps a sentence of two lines whole', () => {
    expect(chunksOf('x'.repeat(84))).toEqual(['x'.repeat(84)]);
  });

  it('cuts a longer one at a space, after a punctuation when there is one near the end of the piece', () => {
    const sentence = 'Irritant : le bon de commande arrive par courriel, il est ressaisi à la main dans le progiciel puis imprimé pour la signature du chef.';
    const pieces = chunksOf(sentence);
    expect(pieces.length).toBe(2);
    expect(pieces.every((piece) => piece.length <= 84)).toBe(true);
    expect(pieces.join(' ')).toBe(sentence);
    expect(pieces[0]?.endsWith(',')).toBe(true);
  });

  it('cuts a word longer than a piece where it must', () => {
    expect(chunksOf('y'.repeat(100))).toEqual(['y'.repeat(84), 'y'.repeat(16)]);
  });

  it('does not cut after the initial of a name or a one-letter abbreviation', () => {
    const sentence = 'Chaque lundi matin, le responsable du service envoie le tableau à M. Martin pour la validation des écarts constatés.';
    const pieces = chunksOf(sentence);
    expect(pieces.join(' ')).toBe(sentence);
    expect(pieces.some((piece) => piece.endsWith(' M.'))).toBe(false);
    // A sentence that ends on its point is still a place to cut.
    expect(chunksOf('La demande part au service des ressources humaines pour un premier contrôle. Elle revient ensuite au responsable.')[0])
      .toBe('La demande part au service des ressources humaines pour un premier contrôle.');
  });
});

describe('a script written without spaces (Japanese, Chinese): two lines of 21 wide characters', () => {
  const japanese = '申請者は休暇申請書に記入し、上長に提出します。上長は内容を確認し、問題がなければ承認して人事部に送ります。人事部は残日数を確認し、休暇台帳に記録して申請者に通知します。';

  it('counts two columns for a wide character, one for a letter', () => {
    expect([widthOf('abc'), widthOf('休暇'), widthOf('a休'), widthOf('𠀋')]).toEqual([3, 4, 3, 2]);
  });

  it('cuts after a full-width punctuation, every piece within two lines, nothing lost', () => {
    const pieces = chunksOf(japanese);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.join('')).toBe(japanese);
    expect(pieces.every((piece) => widthOf(piece) <= 84)).toBe(true);
    expect(pieces.slice(0, -1).every((piece) => /[、。]$/u.test(piece))).toBe(true);
  });

  it('never cuts inside a character written on two code units', () => {
    // A letter first: the columns of the pieces then fall on an odd code unit, where a cut by code units breaks a character.
    const rare = `a${'𠀋'.repeat(60)}`;
    const pieces = chunksOf(rare);
    expect(pieces.join('')).toBe(rare);
    expect(pieces.map((piece) => Array.from(piece).length)).toEqual([42, 19]);
    expect(pieces.every((piece) => Array.from(piece).every((character) => character === '𠀋' || character === 'a'))).toBe(true);
  });

  it('cuts by the one rule of the lines: no piece starts with a sign that cannot start a line, nor splits a Latin code, a number and its sign, a letter and its mark', () => {
    const cases = [
      [`${'あ'.repeat(42)}ッ${'か'.repeat(10)}`, 'あ'.repeat(41)],
      [`${'我'.repeat(42)}，${'们'.repeat(10)}`, '我'.repeat(41)],
      [`${'あ'.repeat(40)}ABCD-123${'か'.repeat(10)}`, 'あ'.repeat(40)],
      [`${'我'.repeat(41)}１００％${'们'.repeat(10)}`, '我'.repeat(41)],
      [`${'あ'.repeat(41)}か\u{3099}${'か'.repeat(10)}`, 'あ'.repeat(41)],
    ] as const;
    for (const [sentence, first] of cases) {
      const pieces = chunksOf(sentence);
      expect([sentence, pieces[0], pieces.join('')]).toEqual([sentence, first, sentence]);
    }
  });

  it('a sentence stays the time its width asks: 42 wide characters as long as 84 letters', () => {
    expect(lineMs('休'.repeat(42))).toBe(lineMs('x'.repeat(84)));
    expect(lineMs('休'.repeat(20))).toBeGreaterThan(lineMs('x'.repeat(20)));
  });
});

describe('the one rule of the lines at the cut of a subtitle (decision 147; audits of 10.5 and 10.6, MIN-4)', () => {
  it('never leaves a sign that cannot start a line at the head of a subtitle, nor one that cannot end it at its end: the three counter-examples of the audit and a small kana, in Japanese and in Chinese', () => {
    const cases = [
      [`${'あ'.repeat(42)}。`, ['あ'.repeat(41), 'あ。']],
      [`${'あ'.repeat(41)}「申請」`, ['あ'.repeat(41), '「申請」']],
      [`${'あ'.repeat(30)}。」${'い'.repeat(20)}`, [`${'あ'.repeat(30)}。」`, 'い'.repeat(20)]],
      [`${'あ'.repeat(41)}しゅ`, ['あ'.repeat(41), 'しゅ']],
      [`${'我'.repeat(42)}。`, ['我'.repeat(41), '我。']],
      [`${'我'.repeat(41)}《申请》`, ['我'.repeat(41), '《申请》']],
      [`${'我'.repeat(30)}。”${'们'.repeat(20)}`, [`${'我'.repeat(30)}。”`, '们'.repeat(20)]],
    ] as const;
    for (const [sentence, pieces] of cases) expect([sentence, chunksOf(sentence)]).toEqual([sentence, pieces]);
  });

  it('keeps its preference for a punctuation where the rule lets a line break after it: the closing signs that follow it go with it, within the columns; else the last place the rule permits', () => {
    const cases = [
      [`${'あ'.repeat(25)}、）${'い'.repeat(25)}`, [`${'あ'.repeat(25)}、）`, 'い'.repeat(25)]],
      [`${'あ'.repeat(25)}！」${'い'.repeat(25)}`, [`${'あ'.repeat(25)}！」`, 'い'.repeat(25)]],
      [`${'我'.repeat(25)}？”${'们'.repeat(25)}`, [`${'我'.repeat(25)}？”`, '们'.repeat(25)]],
      // The full stop and its bracket would pass the columns: the cut steps back to the last place the rule permits.
      [`${'あ'.repeat(41)}。」${'い'.repeat(5)}`, ['あ'.repeat(40), `あ。」${'い'.repeat(5)}`]],
      // A comma inside a number is no place to cut: the rule binds the number.
      [`${'我'.repeat(30)}１，０００${'们'.repeat(20)}`, [`${'我'.repeat(30)}１，０００${'们'.repeat(7)}`, '们'.repeat(13)]],
    ] as const;
    for (const [sentence, pieces] of cases) expect([sentence, chunksOf(sentence)]).toEqual([sentence, pieces]);
  });

  it('cuts a piece the rule cannot break where the rule cuts it by force, a sign kept with the character it may not leave; a word of letters where it must, as before', () => {
    expect(chunksOf(`${'１'.repeat(42)}。`)).toEqual(['１'.repeat(41), '１。']);
    expect(chunksOf(`${'x'.repeat(84)}。`)).toEqual(['x'.repeat(83), 'x。']);
    expect(chunksOf(`${'y'.repeat(80)}-${'y'.repeat(20)}`)).toEqual([`${'y'.repeat(80)}-yyy`, 'y'.repeat(17)]);
  });

  it('the French and English subtitles of today, cut as before to the character: a long text of each language', () => {
    const french = 'Le salarié remplit le formulaire de demande de congé, le fait signer par son responsable, puis le dépose aux ressources humaines avant la fin du mois\u00A0: sans signature, la demande revient au salarié. Le responsable vérifie le solde, consulte le planning de l’équipe et, si deux absences se chevauchent, demande l’avis de M. Martin ou de Mme Dubois\u00A0; il répond en 3,5 jours en moyenne, parfois en 12. Pourquoi tant d’attente\u00A0? Parce que le formulaire est imprimé, scanné, puis ressaisi à la main dans le progiciel (version 3.5), ce qui double le travail ! Les ressources humaines contrôlent ensuite le motif, la durée et le type d’absence, par exemple un congé payé, une récupération ou un congé sans solde, enregistrent la décision dans le registre et envoient un courriel au salarié, avec copie à son responsable. En cas de refus, le motif est écrit en clair, et le salarié peut déposer une nouvelle demande dès le lendemain.';
    const english = 'The employee fills in the leave request form, has it signed by the manager, then hands it to human resources before the end of the month: without a signature, the request goes back to the employee. The manager checks the balance, looks at the team schedule and, when two absences overlap, asks Mr. Smith or Ms. Jones for advice; the answer takes 3.5 days on average, sometimes 12. Why such a wait? Because the form is printed, scanned, then typed again by hand into the software (version 3.5), which doubles the work! Human resources then check the reason, the length and the type of absence, e.g. paid leave, time off in lieu or unpaid leave, record the decision in the register and send an e-mail to the employee, with a copy to the manager. When the request is refused, the reason is written in full, and the employee may file a new request the very next day.';
    expect(chunksOf(french)).toEqual([
      'Le salarié remplit le formulaire de demande de congé,', 'le fait signer par son responsable,', 'puis le dépose aux ressources humaines avant la fin du mois\u00A0: sans signature,',
      'la demande revient au salarié. Le responsable vérifie le solde,', 'consulte le planning de l’équipe et, si deux absences se chevauchent,',
      'demande l’avis de M. Martin ou de Mme Dubois\u00A0; il répond en 3,5 jours en moyenne,', 'parfois en 12. Pourquoi tant d’attente\u00A0? Parce que le formulaire est imprimé,',
      'scanné, puis ressaisi à la main dans le progiciel (version 3.5),', 'ce qui double le travail ! Les ressources humaines contrôlent ensuite le motif,',
      'la durée et le type d’absence, par exemple un congé payé,', 'une récupération ou un congé sans solde,', 'enregistrent la décision dans le registre et envoient un courriel au salarié,',
      'avec copie à son responsable. En cas de refus, le motif est écrit en clair,', 'et le salarié peut déposer une nouvelle demande dès le lendemain.',
    ]);
    expect(chunksOf(english)).toEqual([
      'The employee fills in the leave request form, has it signed by the manager,', 'then hands it to human resources before the end of the month: without a signature,',
      'the request goes back to the employee. The manager checks the balance,', 'looks at the team schedule and, when two absences overlap, asks Mr. Smith or Ms.',
      'Jones for advice; the answer takes 3.5 days on average, sometimes 12.', 'Why such a wait? Because the form is printed, scanned,',
      'then typed again by hand into the software (version 3.5), which doubles the work!', 'Human resources then check the reason, the length and the type of absence, e.g.',
      'paid leave, time off in lieu or unpaid leave,', 'record the decision in the register and send an e-mail to the employee,', 'with a copy to the manager. When the request is refused,',
      'the reason is written in full, and the employee may file a new request the very next', 'day.',
    ]);
  });
});
