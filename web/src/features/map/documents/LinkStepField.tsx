// LinkStepField.tsx
// The short field where the step of an image is named by its code or its number (3.7, lot A, decision D4): the step read as it is typed and said under the field, or why none; Enter or its button links, Escape or a click elsewhere gives up; the steps of the map offered as a list, for who does not type. A dialog of its own: while it is open its keys are its own, none reaches the map behind it.

import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { useKeyLayer } from '../../../shared/keyboard/KeyboardContext.tsx';
import { Button } from '../../../shared/ui/Button.tsx';
import { stepLabel } from '../model/mapLayout.ts';
import { hasContent } from '../model/stepFacts.ts';
import { useMapLanguage } from '../state/EditorContext.tsx';
import type { StepIntent } from './associateImage.ts';
import { stepNamed } from './linkModel.ts';

/** The width of the field with its padding, to keep it in the window. */
const FIELD_WIDTH = 290;

/** The name of the field by what the step is for. */
const titleOf = (intent: StepIntent): string => `documents.link.titles.${'move' in intent ? 'move' : 'also' in intent ? 'also' : 'files' in intent ? 'files' : 'choose'}`;

interface StepFieldProps {
  readonly map: Schema<'MapView'>;
  readonly intent: StepIntent;
  /** Where the gesture was made; null opens the field in the middle of the window, above the strip. */
  readonly at: { readonly x: number; readonly y: number } | null;
  /** The steps not offered: those that already show the image the field is for. */
  readonly taken: readonly string[];
  readonly onStep: (stepId: string) => void;
  readonly onClose: () => void;
}

export function LinkStepField({ map, intent, at, taken, onStep, onClose }: StepFieldProps) {
  const { t } = useTranslation();
  const language = useMapLanguage();
  const [typed, setTyped] = useState('');
  const field = useRef<HTMLInputElement>(null);
  // What held the focus when the field was asked for, noted before the field takes it: the button or the thumbnail the gesture was made on.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null));
  const list = useId();
  const hint = useId();
  // Opened by the person's own gesture: the field takes the focus at once, from the button or the thumbnail that held it.
  useEffect(() => {
    field.current?.focus();
  }, []);
  /** Escape: the field leaves and the focus goes back where the gesture was made, when that is still on the page. */
  const giveUp = () => {
    const back = opener;
    onClose();
    if (back?.isConnected === true) back.focus();
  };
  // A modal layer of the keyboard: out of its field, on its button, Escape closes it and every other key stays here (the map would delete, hide or paste behind it).
  useKeyLayer('modal', (event, chord) => {
    if (event.type !== 'keydown' || chord !== 'Escape') return false;
    giveUp();
    return true;
  });
  const named = stepNamed(map, typed, taken);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (named?.refusal !== undefined || named === null) return;
    onClose();
    onStep(named.step.id);
  };
  const place = at ?? { x: (window.innerWidth - FIELD_WIDTH) / 2, y: window.innerHeight - 260 };
  const said = named === null ? '' : named.refusal === undefined ? `${named.step.code} ${stepLabel(named.step, language)}` : t(`documents.link.${named.refusal}`);
  return (
    <form className="floating-field link-step-field" role="dialog" aria-label={t(titleOf(intent))} data-testid="link-step"
      style={{ left: Math.max(8, Math.min(place.x, window.innerWidth - FIELD_WIDTH - 8)), top: Math.max(8, Math.min(place.y, window.innerHeight - 120)) }} onSubmit={submit}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onClose();
      }}
      // In the field itself the key is the field's own, which the keyboard manager leaves to it.
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        giveUp();
      }}>
      <label>
        <span>{t(titleOf(intent))}</span>
        <span className="link-step-row">
          <input ref={field} value={typed} list={list} autoComplete="off" maxLength={80} placeholder={t('documents.link.step_hint')} aria-label={t('documents.link.step')} aria-describedby={hint}
            aria-invalid={named?.refusal !== undefined} data-testid="link-step-input"
            onChange={(event) => { setTyped(event.target.value); }} />
          <Button testId="link-step-confirm" variant="primary" type="submit" disabled={named === null || named.refusal !== undefined}>{t('documents.link.confirm')}</Button>
        </span>
      </label>
      <datalist id={list}>
        {map.steps.filter((step) => hasContent(step.type) && !taken.includes(step.id)).map((step) => <option key={step.id} value={`${step.code} ${stepLabel(step, language)}`} />)}
      </datalist>
      <p id={hint} className={named?.refusal === undefined ? 'link-step-hint' : 'link-step-hint is-refused'} role="status" data-testid="link-step-hint">{said}</p>
    </form>
  );
}
