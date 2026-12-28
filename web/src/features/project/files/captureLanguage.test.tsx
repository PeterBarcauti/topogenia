// captureLanguage.test.tsx
// The language an answer of a whiteboard capture gives its project (3.6, lot 13, finding N-07): one the configuration does not have is refused at the preview, with the place and the codes the host would say, never after « Créer le projet ».

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProfileProvider } from '../../../app/profile/ProfileProvider.tsx';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { copyOf, PROCESS } from '../../../test/captureAnswers.ts';
import { fakeApi } from '../../../test/fakeApi.ts';
import { fakeSource, profileOf } from '../../../test/profiles.ts';
import { CaptureDialog } from './CaptureDialog.tsx';
import { readCapture } from './captureResponse.ts';

const CONFIGURED = ['fr', 'en', 'zh-Hans'];
const answerIn = (language: string): string => {
  const answer = copyOf(PROCESS);
  answer.project.language = language;
  return JSON.stringify(answer);
};
const REFUSED = [{ kind: 'choice', path: 'project.language', values: { allowed: CONFIGURED } }];

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the language of an answer, read as the host reads it: the exact code of a configured language', () => {
  it.each(['fr-FR', 'ko', 'FR', 'fr ', 'zh'])('« %s » is refused at its place, with the codes the configuration has', (language) => {
    const reading = readCapture(answerIn(language), CONFIGURED);
    expect([reading.json, reading.summary, reading.faults]).toEqual([null, null, REFUSED]);
  });

  it.each(['fr', 'en', 'zh-Hans'])('« %s » is taken', (language) => {
    expect(readCapture(answerIn(language), CONFIGURED).faults).toEqual([]);
  });

  it('nothing is refused while the configuration is not known: the host judges then', () => {
    expect(readCapture(answerIn('fr-FR')).faults).toEqual([]);
  });
});

describe('the dialog of the capture', () => {
  const shown = async () => {
    fakeApi({ 'POST /api/projects/code-proposal': { json: { code: 'PRET' } } });
    const { source } = fakeSource([profileOf({ languages: CONFIGURED })]);
    render(<KeyboardProvider><ProfileProvider source={source}><CaptureDialog onClose={vi.fn()} /></ProfileProvider></KeyboardProvider>);
    await waitFor(() => { expect(source.read).toHaveBeenCalledTimes(1); });
    await Promise.resolve();
  };
  const paste = (language: string) => { fireEvent.change(screen.getByTestId('capture-answer'), { target: { value: answerIn(language) } }); };

  it('no preview for « fr-FR », its place and the languages possible said, « Créer le projet » held; the answer put right is shown', async () => {
    await shown();
    paste('fr-FR');
    expect(screen.queryByTestId('capture-preview')).toBeNull();
    expect(screen.getByTestId('capture-error')).toHaveTextContent('project.language valeur non admise ; valeurs possibles : fr, en, zh-Hans');
    expect(screen.getByTestId('capture-create')).toBeDisabled();
    paste('fr');
    expect([screen.queryByTestId('capture-error'), screen.queryByTestId('capture-preview') !== null]).toEqual([null, true]);
    await waitFor(() => { expect(screen.getByTestId('capture-create')).toBeEnabled(); });
  });
});
