// SheetPanel.tsx
// The sheet of a step, docked on the right of the canvas: its head, its form or its reading, its foot, the editable form shown told for the mark of its step; closed by its button, by Escape or by a click on the background; focused when the keyboard opened it (annex B 4, spec 9.5, NF08, ADR 144); read in the language the maps are shown in when it is not its own, its translations corrected there (3.6, lot 13).

import { useEffect, useRef, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { isShownElsewhere } from '../../shared/i18n/shownText.ts';
import { isInputField } from '../../shared/keyboard/keyboard.ts';
import { useKeyLayer } from '../../shared/keyboard/KeyboardContext.tsx';
import { useDock } from '../../shared/ui/dock.ts';
import { fromKeyboard } from '../../shared/ui/inputModality.ts';
import { ReadView } from './read/ReadView.tsx';
import { SheetBody } from './SheetBody.tsx';
import { asRead, SheetContext, type SheetPanelProps } from './SheetContext.tsx';
import { SheetFoot } from './SheetFoot.tsx';
import { SheetHead } from './SheetHead.tsx';
import { useSheetState, type SheetFailure } from './state/useSheetState.ts';
import { TranslatedNotice } from './translation/TranslatedNotice.tsx';
import { TranslationEditor } from './translation/TranslationEditor.tsx';

/** What the panel holds before the sheet: its reading under way, or refused, said until it is read again. */
function Waiting({ failure }: { failure: SheetFailure | null }) {
  const { t } = useTranslation();
  if (failure === null) return <p className="sheet-loading" data-testid="sheet-loading">{t('sheet.loading')}</p>;
  return (
    <div className="sheet-loading">
      <p className="field-error" role="alert">{failure.message}</p>
      <button type="button" className="link-button" data-testid="sheet-retry" onClick={failure.retry}>{t('app.retry')}</button>
    </div>
  );
}

/**
 * Escape closes the panel (B-4-04, B-8.1-34): the layer of the panels of the keyboard manager when the focus is out of a
 * field, the panel itself when it is in one of its fields (the manager leaves the keys of a field to it), the field left before; the form of a
 * document and the dialog « Autre… » take it before. Out of a field, the key goes on to the layer below once the panel
 * is closed: on the map, one Escape also gives up a cut, the link mode and the name typed, as in the 1.x (P6-T10).
 */
export function SheetPanel(props: SheetPanelProps) {
  const { t } = useTranslation();
  const { value, failure, mode, setMode, formShown } = useSheetState(props);
  const panel = useRef<HTMLElement>(null);
  // The editable form: a draft, for who may fill it, out of the view in BPMN 2.0. Shown once at least, it is told after the
  // render, while the panel is mounted, never read only as it closes: a panel turned to the view in BPMN 2.0 has shown it
  // (ADR 144 point 5).
  const editable = value !== null && value.view.is_draft && props.readOnly !== true;
  // Out of its language, the sheet is read: its text is changed in the language it is written in, its translation is
  // corrected here (3.6, lot 13, cadrage 6.3).
  const form = editable && !isShownElsewhere(value.view.language, props.translation?.language);
  useEffect(() => {
    if (form) formShown();
  }, [form, formShown]);
  // Folded to its strip, the panel leaves Escape to the map (spec 3.0 section 15.2).
  const folded = useDock()?.folded === true;
  // Opened from the keyboard (Enter on a step, an entry of its menu), the panel takes the focus; opened by the mouse, it leaves it (1.x), and never takes it from a field.
  useEffect(() => {
    if (fromKeyboard() && !isInputField(document.activeElement)) panel.current?.focus();
  }, []);
  // A caret asked for a pain point of this sheet (F-118) is asked once: forgotten as soon as the sheet is drawn, whether
  // its field took it (the effect of the field runs before this one) or no field was there to take it, in reading or
  // without the use: nothing takes the caret later (R4-10).
  const { painFocus, onPainFocused } = props;
  const drawn = value !== null;
  useEffect(() => {
    if (drawn && (painFocus ?? null) !== null) onPainFocused?.();
  }, [drawn, painFocus, onPainFocused]);
  useKeyLayer('panel', (event, chord) => {
    // The release of the key that closed a dialog above is no second Escape.
    if (event.type !== 'keydown' || chord !== 'Escape') return false;
    props.onClose();
    return false;
  }, !folded);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || !isInputField(event.target)) return;
    event.stopPropagation();
    // The field is left first: one sent when it is left (the use of a document, the tools) would lose what was typed,
    // the panel taken away with the caret still in it leaves no blur (audit 3.2).
    if (event.target instanceof HTMLElement) event.target.blur();
    props.onClose();
  };
  const title = t('sheet.title', { code: props.step.code });
  return (
    <aside ref={panel} className="side-panel sheet-panel" aria-label={title} tabIndex={-1} data-testid="sheet-panel" onKeyDown={onKeyDown}>
      {value === null ? (
        <>
          <SheetHead step={props.step} view={null} save={null} onClose={props.onClose} />
          <Waiting failure={failure} />
        </>
      ) : (
        <SheetContext.Provider value={value}>
          <TranslationEditor>
            <SheetHead step={props.step} view={value.view} save={value.save} onClose={props.onClose} />
            {form ? <SheetBody mode={mode} onMode={setMode} />
              : <SheetContext.Provider value={editable ? asRead(value) : value}><ReadView notice={editable && <TranslatedNotice />} /></SheetContext.Provider>}
            {editable && <SheetFoot />}
          </TranslationEditor>
        </SheetContext.Provider>
      )}
    </aside>
  );
}
