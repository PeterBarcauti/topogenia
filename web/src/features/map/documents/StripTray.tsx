// StripTray.tsx
// The tray of a pile of the strip of the documents (3.7, lot A): every image of its cell, larger and named, over the strip; it takes the focus when it opens, Tab goes through it between its pile and what follows the pile, Escape and its button close it and give the focus back to the pile.

import { useEffect, useId, useRef, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { useKeyLayer } from '../../../shared/keyboard/KeyboardContext.tsx';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { documentReading } from './reading.ts';
import { thumbWidth, TRAY_HEIGHT, type StripItem } from './stripModel.ts';
import { StripThumb, type ThumbMenuOpener } from './StripThumb.tsx';

/** The pile whose tray is open: the one button of the strip that says so. */
const openPile = (): HTMLElement | null => document.querySelector<HTMLElement>('.document-pile[aria-expanded="true"]');

/**
 * Where the focus goes when the tray closes: back to its pile when the tray held it, or when nothing does; null when it
 * is elsewhere on the page, where it stays. Read before the tray leaves the page.
 */
export function pileToFocus(): HTMLElement | null {
  const held = document.querySelector('.document-tray')?.contains(document.activeElement) === true || document.activeElement === document.body;
  return held ? openPile() : null;
}

/**
 * Tab around the tray, which the page draws after every cell: from its pile into it, from its first button back to the
 * pile, from its last one to what follows the pile in the strip. False where the browser already goes the right way.
 */
function tabbed(tray: HTMLElement | null, target: EventTarget | null, back: boolean): boolean {
  const pile = openPile();
  if (tray === null || pile === null) return false;
  const inside = [...tray.querySelectorAll<HTMLElement>('button')];
  const around = [...(pile.closest('.document-strip')?.querySelectorAll<HTMLElement>('button') ?? [])].filter((button) => !tray.contains(button));
  const next = target === pile && !back ? inside[0] : target === inside[0] && back ? pile : target === inside.at(-1) && !back ? around[around.indexOf(pile) + 1] : undefined;
  next?.focus();
  return next !== undefined;
}

export interface TrayProps {
  readonly items: readonly StripItem[];
  /** The images of the map, at the head of the strip: the tray is named of the map, not of a column. */
  readonly ofMap: boolean;
  /** The middle of its cell and the width of the strip, in pixels: the tray stands over its cell, whole in the strip. */
  readonly centre: number;
  readonly width: number;
  readonly onOpen: (item: StripItem) => void;
  readonly onClose: () => void;
  /** Tells its identifier, for its pile to name what it controls. */
  readonly onNamed: (id: string | null) => void;
  readonly onMenu: ThumbMenuOpener | undefined;
}

export function DocumentTray({ items, ofMap, centre, width, onOpen, onClose, onNamed, onMenu }: TrayProps) {
  const { t } = useTranslation();
  const id = useId();
  const element = useRef<HTMLDivElement>(null);
  const reading = useStore(documentReading, (state) => state.reading);
  const wide = items.reduce((sum, item) => sum + Math.max(thumbWidth(item.image, TRAY_HEIGHT), 64) + 12, 60);
  const left = Math.max(8, Math.min(width - wide - 8, centre - wide / 2));
  useEffect(() => {
    onNamed(id);
    element.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    return () => { onNamed(null); };
  }, [id, onNamed]);
  // Escape closes the tray before anything the map does of it, wherever the focus is.
  useKeyLayer('panel', (event, chord) => {
    if (event.type !== 'keydown') return false;
    if (chord === 'Tab' || chord === 'Shift+Tab') return tabbed(element.current, event.target, chord === 'Shift+Tab');
    if (chord !== 'Escape') return false;
    onClose();
    return true;
  });
  return (
    <div ref={element} id={id} className="document-tray" role="group" aria-label={t(ofMap ? 'documents.map_lot' : 'documents.tray')} data-testid="document-tray" style={{ left, '--ink': 'var(--text-muted)' } as CSSProperties}>
      <div className="document-tray-list">
        {items.map((item) => <StripThumb key={item.key} item={item} height={TRAY_HEIGHT} reading={reading} named onOpen={onOpen} onMenu={onMenu} />)}
      </div>
      <button type="button" className="document-tray-close" aria-label={t('app.close')} title={t('app.close')} data-testid="document-tray-close" onClick={onClose}><Icon icon={X} size={15} /></button>
    </div>
  );
}
