// StripThumb.tsx
// A thumbnail of the strip of the documents and the pile of those a cell has no room for (3.7, lot A): each a button named by its image and its step, the thumbnail marked while the reading window shows it; the lots of a cell, one per step, in the ink of its lane.

import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { stepLabel } from '../model/mapLayout.ts';
import { useMapLanguage } from '../state/EditorContext.tsx';
import type { Reading } from './reading.ts';
import { lotsOf, packOf, THUMB_HEIGHT, thumbWidth, type StripItem } from './stripModel.ts';
import { useThumbnailUrl } from './useThumbnailUrl.ts';

/** Whether the reading window shows this image under this step. */
const isRead = (item: StripItem, reading: Reading | null): boolean => reading !== null && reading.imageId === item.image.id && reading.stepId === (item.step?.id ?? null);

interface ThumbProps {
  readonly item: StripItem;
  readonly height: number;
  readonly reading: Reading | null;
  /** The name of the image written under it: in the tray of a pile. */
  readonly named?: boolean;
  /** A click on the thumbnail, or Enter: the reading window (task A.7). The context menu of a thumbnail (task A.8) comes on this button. */
  readonly onOpen: (item: StripItem) => void;
  /** The right click on the thumbnail, or the menu key: its menu (task A.8), for who may change the map; absent, the browser keeps its own. */
  readonly onMenu?: ThumbMenuOpener | undefined;
}

/** Opens the menu of a thumbnail at a point of the window. */
export type ThumbMenuOpener = (item: StripItem, at: { readonly x: number; readonly y: number }) => void;

/** One image under its step: its thumbnail, the code of the step under it. */
export function StripThumb({ item, height, reading, named = false, onOpen, onMenu }: ThumbProps) {
  const { t } = useTranslation();
  const language = useMapLanguage();
  const url = useThumbnailUrl(item.image);
  const { image, step } = item;
  const size = { width: thumbWidth(image, height), height: Math.round(height) };
  const name = step === null ? t(item.held ? 'documents.thumb_held' : 'documents.thumb_map', { name: image.name }) : t('documents.thumb', { name: image.name, code: step.code, label: stepLabel(step, language) });
  return (
    <button type="button" className="document-thumb" aria-label={name} title={image.name} aria-current={isRead(item, reading) ? 'true' : undefined}
      data-testid="document-thumb" data-image={image.id} data-step={step?.code ?? ''} onClick={() => { onOpen(item); }} aria-haspopup={onMenu === undefined ? undefined : 'menu'}
      onContextMenu={onMenu === undefined ? undefined : (event) => {
        event.preventDefault();
        // The menu key gives no point: the menu opens on the thumbnail.
        const box = event.currentTarget.getBoundingClientRect();
        onMenu(item, event.clientX === 0 && event.clientY === 0 ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: event.clientX, y: event.clientY });
      }}>
      {url === null ? <span className="document-thumb-blank" style={size} /> : <img src={url} alt="" {...size} draggable={false} />}
      {named && <span className="document-thumb-name" style={{ maxWidth: Math.max(size.width, 64) }}><bdi>{image.name}</bdi></span>}
      {step !== null && <small>{step.code}</small>}
    </button>
  );
}

interface PileProps {
  /** The images the pile holds, and how many the cell has in all: its name says them all, as its tray shows them all. */
  readonly rest: readonly StripItem[];
  readonly total: number;
  readonly open: boolean;
  /** The identifier of the tray open, which the pile controls; null while it is closed. */
  readonly trayId: string | null;
  /** The pile of the images of the map, at the head of the strip: named of the map, not of a column. */
  readonly ofMap: boolean;
  readonly onToggle: () => void;
}

/** The images a cell has no room for, as a pile with their count: « +2 » beside thumbnails, « 3 » alone. A click opens the tray of the cell. */
export function StripPile({ rest, total, open, trayId, ofMap, onToggle }: PileProps) {
  const { t } = useTranslation();
  const name = t(ofMap ? 'documents.map_pile' : 'documents.pile', { count: total });
  return (
    <button type="button" className="document-pile" aria-label={name} title={name} aria-expanded={open} aria-controls={open && trayId !== null ? trayId : undefined} data-testid="document-pile" onClick={onToggle}>
      <span className="document-pile-stack"><b>{rest.length < total ? `+${String(rest.length)}` : String(total)}</b></span>
    </button>
  );
}

export interface LotsProps {
  readonly items: readonly StripItem[];
  /** The width the lots have, in pixels of the screen. */
  readonly room: number;
  readonly height?: number;
  readonly reading: Reading | null;
  readonly trayOpen: boolean;
  readonly trayId?: string | null;
  readonly ofMap?: boolean;
  readonly onOpen: (item: StripItem) => void;
  readonly onTray: () => void;
  readonly onMenu?: ThumbMenuOpener | undefined;
}

/**
 * The images of a cell: side by side while they fit, a lot per step in the ink of its lane, the lot of the step read
 * framed; the others in a pile, inside the lot when the cell has one step only.
 */
export function StripLots({ items, room, height = THUMB_HEIGHT, reading, trayOpen, trayId = null, ofMap = false, onOpen, onTray, onMenu }: LotsProps) {
  const { shown, scale } = packOf(items.map((item) => item.image), room, height);
  const rest = items.slice(shown);
  const lots = lotsOf(items.slice(0, shown));
  const oneStep = lotsOf(items).length === 1;
  const pile = rest.length > 0 && <StripPile rest={rest} total={items.length} open={trayOpen} trayId={trayId} ofMap={ofMap} onToggle={onTray} />;
  return (
    <>
      {lots.map((lot, index) => {
        const step = lot[0]?.step ?? null;
        const on = reading !== null && step !== null && reading.stepId === step.id;
        return (
          <span key={step?.id ?? 'map'} className={on ? 'document-lot is-on' : 'document-lot'} data-testid="document-lot" data-step={step?.code ?? ''}
            style={{ '--ink': lot[0]?.tint ? `var(--lane-${String(lot[0].tint)}-ink)` : 'var(--text-muted)' } as CSSProperties}>
            {lot.map((item) => <StripThumb key={item.key} item={item} height={height * scale} reading={reading} onOpen={onOpen} onMenu={onMenu} />)}
            {oneStep && index === lots.length - 1 && pile}
          </span>
        );
      })}
      {(!oneStep || lots.length === 0) && pile}
    </>
  );
}
