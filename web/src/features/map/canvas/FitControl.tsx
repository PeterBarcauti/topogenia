// FitControl.tsx
// « Show all » of the map: the button next to the zoom and the way given to the editor to run it, for the command Shift+1 (lot 1 of the 3.4); the zoom in percent beside it (F-37).

import { useEffect, useState } from 'react';
import { ControlButton, useStore as useFlowStore } from '@xyflow/react';
import { Maximize } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { aside } from '../../../shared/i18n/assembly.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { useShortcutLabel } from '../../../shared/ui/useShortcutLabel.ts';
import { runMapCommand, useEditor } from '../state/EditorContext.tsx';

/** Gives the editor the way to show the whole map: the bounded view of the canvas, whose largest zoom is 1. */
export function useFit(editor: ReturnType<typeof useEditor>, fit: () => void) {
  useEffect(() => {
    editor.canvas.showFit(fit);
    return () => {
      editor.canvas.showFit(null);
    };
  }, [editor, fit]);
}

/** The time a zoom stays before a screen reader hears it: a zoom by the wheel, a pinch or « Show all » changes it at each frame. */
const SAID_AFTER_MS = 400;

/**
 * The zoom of the view in percent, next to « Show all », in the language of the interface, followed at each frame; a
 * screen reader hears it politely once it stays, from a region of its own, never each frame of a zoom (F-37, review of
 * lot 10).
 */
export function ZoomLevel() {
  const { t, i18n } = useTranslation();
  const zoom = useFlowStore((state) => state.transform[2]);
  const percent = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 0 }).format(zoom);
  const [said, setSaid] = useState(percent);
  useEffect(() => {
    const timer = window.setTimeout(() => { setSaid(percent); }, SAID_AFTER_MS);
    return () => { window.clearTimeout(timer); };
  }, [percent]);
  return (
    <>
      <span className="map-zoom-said" aria-live="polite" aria-atomic="true" data-testid="map-zoom-said">{said}</span>
      <output className="map-zoom" aria-live="off" title={t('map.zoom_level')} data-testid="map-zoom">{percent}</output>
    </>
  );
}

/** « Show all » next to the zoom: it runs the command, as Shift+1 does. */
export function FitButton() {
  const { t } = useTranslation();
  const shortcut = useShortcutLabel();
  const editor = useEditor();
  const name = aside(t('map.fit'), shortcut('Shift+1'), t);
  return (
    <ControlButton onClick={() => { runMapCommand(editor, 'fit'); }} title={name} aria-label={name} data-testid="map-fit">
      <Icon icon={Maximize} />
    </ControlButton>
  );
}
