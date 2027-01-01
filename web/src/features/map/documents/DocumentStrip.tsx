// DocumentStrip.tsx
// The strip of the documents, under the canvas of the map or of its view in BPMN 2.0 (3.7, lot A, decision D1): a region named, a cell per column of the view, each right under its steps and following the view; the images of the map that no step shows at its head; shown or hidden by a preference of the browser; for every member, a reader included, who only looks.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { geometryCssVariables, LANE_HEADER_WIDTH } from '../model/geometry/constants.ts';
import { imagesOf } from '../state/actions/attachments.ts';
import { useEditor } from '../state/EditorContext.tsx';
import { askImage } from './associateImage.ts';
import { cellDropHandlers } from './associateDrop.ts';
import { LinkCellAdd } from './LinkCellAdd.tsx';
import { LinkHost } from './LinkHost.tsx';
import { documentReading } from './reading.ts';
import { addFits, columnItems, mapItems, spanOf, type StripItem } from './stripModel.ts';
import { stripPlace, type StripPlace } from './stripPlace.ts';
import { StripLots, type ThumbMenuOpener } from './StripThumb.tsx';
import { DocumentTray, pileToFocus } from './StripTray.tsx';
import { thumbnails } from './thumbnails.ts';

/** The head of the strip at its narrowest: over a view that keeps nothing fixed at its left (BPMN 2.0), the count and the pile of the map alone. */
const HEAD_MIN = 60;

/** The height of the thumbnails of the map, at the head of the strip under its title. */
const HEAD_THUMB = 52;

/** The cell whose tray is open: a column by its rank, or the head. */
type TrayOf = number | 'map' | null;

interface ShownProps {
  readonly map: Schema<'MapView'>;
  readonly place: StripPlace | null;
}

/** The strip drawn: its head, its cells at the view told, and the tray of the pile opened. */
function StripShown({ map, place }: ShownProps) {
  const { t } = useTranslation();
  const reading = useStore(documentReading, (state) => (state.reading?.mapId === map.id ? state.reading : null));
  const [tray, setTray] = useState<TrayOf>(null);
  const [trayId, setTrayId] = useState<string | null>(null);
  // Written by the handlers of the track and read by them, never drawn: whether the pointer was just pressed on it.
  const pressed = useRef(false);
  // A press ends where the pointer is then, on the track or out of it, or when the browser takes the pointer back: the window hears both while the strip is drawn, and nothing is left listening once it is gone, a press still held or not.
  useEffect(() => {
    const drawn = new AbortController();
    const release = () => { pressed.current = false; };
    window.addEventListener('pointerup', release, { signal: drawn.signal });
    window.addEventListener('pointercancel', release, { signal: drawn.signal });
    return () => { drawn.abort(); };
  }, []);
  const press = () => { pressed.current = true; };
  const editor = useEditor();
  // The gestures that write (task A.8) are offered to who may change the map alone: the menu of a thumbnail, the button and the drop of a cell.
  const canWrite = map.rights.structure;
  const menu: ThumbMenuOpener | undefined = canWrite ? (item, at) => { askImage({ kind: 'menu', imageId: item.image.id, stepId: item.step?.id ?? null, at }); } : undefined;
  const images = imagesOf(map);
  const head = place === null || place.head > 0 ? LANE_HEADER_WIDTH : HEAD_MIN;
  const ofMap = mapItems(map, images);
  const cells = (place?.columns ?? []).map((column, rank) => ({ rank, codes: column.codes, items: columnItems(map, images, column), ...spanOf(column, place?.view ?? { x: 0, y: 0, zoom: 1 }, place?.head ?? 0) }));
  const open = (item: StripItem) => { documentReading.getState().read({ mapId: map.id, imageId: item.image.id, stepId: item.step?.id ?? null }); };
  const toggle = (of: TrayOf) => { setTray((current) => (current === of ? null : of)); };
  const close = () => {
    const pile = pileToFocus();
    setTray(null);
    pile?.focus({ preventScroll: true });
  };
  /**
   * A button of a cell focused out of the sight of the track, or under the head of the strip, by the keyboard or by the
   * page that gives the focus back: the view itself is moved, the map and the strip together, so that the cell is seen and
   * still stands under its steps. The track never scrolls (its style clips it). A press of the pointer moves nothing: the
   * thumbnail must not leave from under it.
   */
  const inSight = (event: FocusEvent<HTMLElement>) => {
    const cell = cells[Number(event.target.closest<HTMLElement>('.document-cell')?.dataset.rank ?? Number.NaN)];
    const byPointer = pressed.current;
    pressed.current = false;
    if (cell === undefined || place === null || byPointer) return;
    const [from, to] = [head - place.head, place.width - place.head];
    const by = cell.left < from ? cell.left - from : Math.max(0, Math.min(cell.left + cell.width - to, cell.left - from));
    if (by !== 0) place.move?.(by);
  };
  const opened = tray === 'map' ? { items: ofMap, centre: head / 2 } : cells.filter((cell) => cell.rank === tray).map((cell) => ({ items: cell.items, centre: (place?.head ?? 0) + cell.left + cell.width / 2 }))[0];
  return (
    <section className="document-strip" aria-label={t('documents.strip')} data-testid="document-strip" style={geometryCssVariables()}
      onWheel={(event) => { place?.move?.(event.deltaX !== 0 ? event.deltaX : event.deltaY); }}>
      <div className={head === HEAD_MIN ? 'document-strip-head is-narrow' : 'document-strip-head'} style={{ width: head }}>
        <b>{t('documents.title')}</b>
        <span data-testid="document-count">{t('documents.count', { count: images.length })}</span>
        {ofMap.length > 0 && (
          <div className="document-strip-map" role="group" aria-label={t('documents.map_lot')} data-testid="document-map-lot">
            <StripLots items={ofMap} room={head - 10} height={HEAD_THUMB} reading={reading} trayOpen={tray === 'map'} trayId={trayId} ofMap onOpen={open} onTray={() => { toggle('map'); }} onMenu={menu} />
          </div>
        )}
      </div>
      {/* The track starts where the view stops keeping its left fixed: under the headers of the lanes, or at the left of the view. */}
      <div className="document-strip-track" style={{ left: place?.head ?? 0 }} onFocus={inSight} onPointerDownCapture={press}>
        {cells.map((cell) => (
          <div key={cell.rank} className="document-cell" data-testid="document-cell" data-rank={cell.rank} style={{ left: cell.left, width: cell.width }} {...cellDropHandlers(editor, map, cell.codes)}>
            <StripLots items={cell.items} room={cell.width} reading={reading} trayOpen={tray === cell.rank} trayId={trayId} onOpen={open} onTray={() => { toggle(cell.rank); }} onMenu={menu} />
            {canWrite && addFits(cell.items.map((item) => item.image), cell.width) && <LinkCellAdd map={map} codes={cell.codes} />}
          </div>
        ))}
      </div>
      {opened !== undefined && opened.items.length > 0 && <DocumentTray items={opened.items} ofMap={tray === 'map'} centre={opened.centre} width={place?.width ?? 0} onOpen={open} onClose={close} onNamed={setTrayId} onMenu={menu} />}
    </section>
  );
}

/**
 * The strip of the map shown, when the browser shows it and it has something to show or to take: nothing for a member who
 * may not write on a map without image. The images without thumbnail get theirs here, from who may write alone.
 */
export function DocumentStrip({ map }: { readonly map: Schema<'MapView'> }) {
  const editor = useEditor();
  const wanted = useStore(editor.preferences, (state) => state.showDocuments);
  const place = useStore(stripPlace, (state) => (state.place?.mapId === map.id ? state.place : null));
  const images = useMemo(() => imagesOf(map), [map]);
  const canWrite = map.rights.structure;
  const shown = wanted && (images.length > 0 || canWrite);
  // Asked before any effect of this pass: a thumbnail drawn in the same pass as the strip (an image of the map without step, the strip shown again, the map read again) reads its picture in an effect, which runs before the effects of the strip and would read the whole image, then call it off.
  useLayoutEffect(() => {
    if (shown) void thumbnails.catchUp(images, canWrite);
  }, [shown, images, canWrite]);
  // The reading window is of one map: left with it.
  const mapId = map.id;
  useEffect(() => () => {
    if (documentReading.getState().reading?.mapId === mapId) documentReading.getState().read(null);
  }, [mapId]);
  // The host of the gestures that link an image stays while the strip is hidden: the menu of a step asks it a file too.
  // A strip is of one map under one view: a tray left open follows to neither another map nor the other view.
  const view = place === null || place.head > 0 ? 'map' : 'bpmn';
  return <>{shown && <StripShown key={`${map.id}:${view}`} map={map} place={place} />}<LinkHost map={map} /></>;
}
