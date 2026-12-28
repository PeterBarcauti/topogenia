// VideoNemoChoice.tsx
// The choice of the voice of the presentation video when the optional pack VOICEVOX Nemo is there (3.6, lot 12, A3): the voice of the presentation or a voice of the pack; a voice of the pack chosen, a short reminder of its terms of use, their detail unfolded on demand.

import { useTranslation } from 'react-i18next';
import { Field } from '../../../shared/ui/Field.tsx';
import type { VideoVoiceOffer } from './nemoVoices.ts';

export interface VideoNemoChoiceProps {
  /** The voice of the presentation, null when it is no voice the host reads with; its label as the box says it. */
  readonly presentation: string | null;
  readonly presentationLabel: string;
  readonly voices: readonly VideoVoiceOffer[];
  readonly chosen: string;
  /** Whether the voice chosen is one of the pack: its reminder is shown. */
  readonly credited: boolean;
  readonly running: boolean;
  readonly onChosen: (name: string) => void;
}

export function VideoNemoChoice({ presentation, presentationLabel, voices, chosen, credited, running, onChosen }: VideoNemoChoiceProps) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t('presenter.voice.label')} testId="export-video-voice-choice">
        {(control) => (
          <select {...control} value={chosen} disabled={running} onChange={(event) => { onChosen(event.target.value); }}>
            {presentation !== null && <option value={presentation}>{presentationLabel}</option>}
            {voices.map((voice) => <option key={voice.name} value={voice.name}>{voice.name}</option>)}
          </select>
        )}
      </Field>
      {credited && (
        <details className="field-hint" data-testid="export-video-voice-terms">
          <summary>{t('nemo.reminder')}</summary>
          <p>{t('nemo.terms')}</p>
        </details>
      )}
    </>
  );
}
