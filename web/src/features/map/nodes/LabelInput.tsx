// LabelInput.tsx
// The name of a step or a lane typed in place: Enter validates, Shift+Enter goes to the line, Escape gives up, leaving validates; a text left empty or as it was writes nothing; begun by a character typed, the caret after it (B-2.5-28 to B-2.5-32, AR-151, decision 135, point 8); held ready in the step chosen alone under the setting « Conversion input », and the offer of that setting (decision 135, points 4, 5 and 9).

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useEditor } from '../state/EditorContext.tsx';
import { offerOnce, readyHelp, savedName } from './readyField.ts';
import { useReadyLabel, useReadyText } from './useReadyField.ts';

export interface LabelInputProps {
  readonly initial: string;
  /** The name of the field for assistive technologies (« Renommer »). */
  readonly label: string;
  readonly max: number;
  readonly testId: string;
  /** The text was begun by a character typed on the step: the caret goes after it instead of choosing the whole text (AR-151). */
  readonly begun?: boolean;
  /** Shown in the empty field: the name of origin of a translation to type (ADR 083). */
  readonly placeholder?: string | undefined;
  readonly onDone: (text: string) => void;
  readonly onCancel: () => void;
  /** Told whether the field is held ready, nothing typed in it, each time this changes, and false when the field goes. */
  readonly onReady?: ((ready: boolean) => void) | undefined;
}

/**
 * The field held ready, in its step: out of sight and out of the reach of the pointer, without the class that forbids the
 * drag, so that the step is still dragged and no caret shows (decision 135, points 5 and 7).
 */
const READY_STYLE: CSSProperties = { position: 'absolute', left: 0, top: 0, width: 1, height: 1, minHeight: 0, padding: 0, border: 0, opacity: 0, pointerEvents: 'none', resize: 'none', overflow: 'hidden' };

/** The name the step shows while its field is held ready lets the pointer through to the step. */
const READY_LABEL_STYLE: CSSProperties = { pointerEvents: 'none' };

export function LabelInput({ initial, label, max, testId, begun = false, placeholder, onDone, onCancel, onReady }: LabelInputProps) {
  const editor = useEditor();
  // Begun from nothing, the field is held ready until a text is typed; then it is the field of always (decision 135, point 5).
  const { text, ready, chooseAll, composition } = useReadyText(initial, begun);
  const shown = useReadyLabel(ready);
  const field = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  // Where the caret starts, fixed at the mount: a new label from the host while typing does not move it.
  const [caret] = useState(() => (begun ? initial.length : null));
  useEffect(() => {
    const input = field.current;
    input?.focus();
    if (caret === null) input?.select();
    else input?.setSelectionRange(caret, caret);
  }, [caret]);
  useEffect(() => {
    if (chooseAll) field.current?.select();
  }, [chooseAll]);
  useEffect(() => {
    onReady?.(ready);
    return () => onReady?.(false);
  }, [onReady, ready]);
  const finish = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    const typed = text.trim();
    // Left empty or as it was, the text writes nothing, in the language of origin as in a translation (decision 135, point 8).
    if (keep && typed !== '' && typed !== savedName(editor, begun, initial).trim()) onDone(typed);
    else onCancel();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Held ready, the field stands for the step: what it leaves goes to the map, and React Flow still hears Shift, which
    // adds a step to the choice by a click.
    if (ready) {
      if (event.key === 'F2') {
        event.preventDefault();
        editor.store.setState({ editingSeed: null });
      }
      return;
    }
    // The keys of the field are its own: neither the canvas nor React Flow sees them.
    event.stopPropagation();
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      finish(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      finish(false);
    }
  };
  return (
    <>
      {shown !== null && <span className={shown.className} lang={shown.lang} title={shown.title} style={READY_LABEL_STYLE} data-testid="step-label">{shown.text}</span>}
      <textarea ref={field} className={ready ? undefined : 'label-input nodrag nopan nowheel'} style={ready ? READY_STYLE : undefined} value={text} maxLength={max} rows={2}
        aria-label={ready ? (shown?.text ?? label) : label} aria-description={ready ? readyHelp() : undefined} data-testid={testId} data-ready={ready ? 'true' : undefined}
        placeholder={placeholder} onChange={composition.onChange} onCompositionEnd={composition.onCompositionEnd} onKeyDown={onKeyDown}
        onPaste={(event) => {
          // Held ready, the field stands for its step: no text of the system enters its name, Ctrl+V is the map's (decision 135, point 10).
          if (ready) event.preventDefault();
        }}
        onCompositionStart={() => {
          composition.onCompositionStart();
          // The sign of the offer: the name opened by a letter, nothing else typed, and a composition begins (decision 135, point 4).
          if (begun && initial !== '' && text === initial) offerOnce(editor);
        }}
        onBlur={() => {
          finish(true);
        }} />
    </>
  );
}
