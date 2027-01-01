// ReadingWindow.tsx
// The reading window of the documents (3.7, lot A, decisions D2, D3 and D6): opened by a thumbnail of the strip, left open over the map, which stays in use beside it; named by the image and its step; its bar moves it, its sides size it, the browser keeps its place; a step chosen on the map shows its documents; Escape closes it and gives the focus back. For every member: a reader looks, nothing here writes.

import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { useKeyLayer } from '../../../shared/keyboard/KeyboardContext.tsx';
import { stepLabel } from '../model/mapLayout.ts';
import { hasContent, tintNumber } from '../model/stepFacts.ts';
import { useEditor, useMapLanguage } from '../state/EditorContext.tsx';
import { documentReading, type Reading } from './reading.ts';
import { ReadingBar } from './ReadingBar.tsx';
import { BAR_HEIGHT, BOX_SIDES } from './readingBox.ts';
import { ReadingEmpty, ReadingImage } from './ReadingImage.tsx';
import { readItems, turned } from './readingModel.ts';
import type { StripItem } from './stripModel.ts';
import { stripPlace } from './stripPlace.ts';
import { useReadingBox } from './useReadingBox.ts';
import { useMapBeside, useStepChosen } from './useReadingFollow.ts';
import { useReadingZoom } from './useReadingZoom.ts';

type MapView = Schema<'MapView'>;
type StepView = Schema<'StepView'>;

/** Whether the step read stands in the left half of the view: the window then opens at its right, as it does when nothing tells. */
function opensRight(map: MapView, reading: Reading): boolean {
  const { place } = stripPlace.getState();
  const code = map.steps.find((step) => step.id === reading.stepId)?.code;
  const box = place?.mapId === map.id ? place.steps?.find((placed) => placed.code === code)?.box : undefined;
  return place === null || box === undefined || place.width <= 0 || place.view.x + (box.x + box.width / 2) * place.view.zoom < place.width / 2;
}

/** Where the focus goes back when the window closes: the thumbnail it showed, under its step first, else the step itself. */
function cameFrom(reading: Reading, step: StepView | null): HTMLElement | null {
  const thumbs = [...document.querySelectorAll<HTMLElement>('.document-thumb')].filter((thumb) => thumb.dataset.image === reading.imageId);
  return thumbs.find((thumb) => thumb.dataset.step === (step?.code ?? '')) ?? thumbs[0]
    ?? [...document.querySelectorAll<HTMLElement>('.react-flow__node')].find((node) => node.dataset.id === reading.stepId) ?? null;
}

/** Closes the window; the focus it held, or that nothing holds, goes back where the window came from. */
function closeFrom(element: RefObject<HTMLElement | null>, reading: Reading, step: StepView | null): void {
  const held = element.current?.contains(document.activeElement) === true || document.activeElement === document.body;
  documentReading.getState().read(null);
  if (held) cameFrom(reading, step)?.focus({ preventScroll: true });
}

/**
 * Whether an Escape is the one of the panel docked beside the window: the focus is in that panel, or the panel is the
 * sheet of a step this very key has closed, still drawn (the sheet lets its Escape go on to the map).
 */
function escapeOfPanel(noSheetOpen: boolean): boolean {
  const dock = document.querySelector('.side-dock');
  return dock !== null && (dock.contains(document.activeElement) || (noSheetOpen && dock.querySelector('.sheet-panel') !== null));
}

interface TitleProps {
  /** The whole name, told when the pointer stays on a title cut short. */
  readonly tip: string;
  readonly map: MapView;
  readonly item: StripItem | null;
  readonly step: StepView | null;
}

/** What the window reads, in its bar: the code of the step in the ink of its lane, the name of the image, the name of the step; for an image no step shows, what it is. */
function ReadingTitle({ tip, map, item, step }: TitleProps) {
  const { t } = useTranslation();
  const language = useMapLanguage();
  const tint = step === null ? 0 : tintNumber(map.lanes.find((lane) => lane.id === step.lane_id)?.color ?? '');
  const label = step === null ? '' : stepLabel(step, language);
  const under = step === null ? t(item?.held === true ? 'documents.reading.held' : 'documents.reading.of_map') : label;
  return (
    <div className="reading-title" title={tip} data-testid="reading-title">
      {step !== null && <span style={{ color: `var(--lane-${String(tint)}-ink)` }}>{step.code}{' '}</span>}
      <b><bdi>{item === null ? label : item.image.name}</bdi></b>
      {item !== null && <small>{' '}<bdi>{under}</bdi></small>}
    </div>
  );
}

function ReadingShown({ map, reading }: { readonly map: MapView; readonly reading: Reading }) {
  const { t } = useTranslation();
  const language = useMapLanguage();
  const editor = useEditor();
  const element = useRef<HTMLDivElement>(null);
  const items = readItems(map, reading);
  // The image read taken away meanwhile: the first one the step still has, or none.
  const rank = Math.max(0, items.findIndex((candidate) => candidate.image.id === reading.imageId));
  const item = items[rank] ?? null;
  const step = map.steps.find((candidate) => candidate.id === reading.stepId) ?? null;
  const frame = useReadingBox(element, map.id, reading, opensRight(map, reading));
  const { box } = frame;
  const zoom = useReadingZoom(item?.image ?? null, { width: box.w - 2, height: box.h - BAR_HEIGHT - 2 });
  useMapBeside(reading, frame.settled, frame.canvas);
  useStepChosen();
  // The window takes the focus when it opens, not when its document changes: the arrows then turn its documents at once.
  useEffect(() => { element.current?.focus({ preventScroll: true }); }, []);
  // An image of the map read, and the map has none left: nothing to show, nothing to say of a step.
  const nothing = step === null && item === null;
  useEffect(() => { if (nothing) documentReading.getState().read(null); }, [nothing]);
  const close = (): void => { closeFrom(element, reading, step); };
  const turn = (by: 1 | -1): void => {
    const next = turned(map, { ...reading, imageId: item?.image.id ?? null }, by);
    if (next !== null) documentReading.getState().read(next);
  };
  // Escape closes the window wherever the focus is, but in the panel docked beside it; the arrows are its own only while the focus is in it, on a handle, on the image, or elsewhere in it.
  useKeyLayer('panel', (event, chord) => {
    if (event.type !== 'keydown') return false;
    if (chord === 'Escape') {
      // The tray of a pile open over the strip closes first: the window is what stays.
      if (document.querySelector('.document-tray') !== null) return false;
      // One Escape closes one thing: typed in the panel docked beside the window it is the panel's, and the sheet of a step it has just closed is all it closes.
      if (escapeOfPanel(editor.store.getState().openSheet === null)) return false;
      close();
      return true;
    }
    const target = event.target instanceof HTMLElement && element.current?.contains(event.target) === true ? event.target : null;
    const handle = target?.dataset.handle;
    if (handle === 'move' || handle === 'size') return frame.key(handle, chord);
    if (handle === 'image') return zoom.key(chord);
    if (target === null || (chord !== 'ArrowLeft' && chord !== 'ArrowRight')) return false;
    turn(chord === 'ArrowRight' ? 1 : -1);
    return true;
    // A key typed in the window is asked of the window first, whatever panel was opened after it.
  }, true, (target) => target instanceof Node && element.current?.contains(target) === true);
  const style: CSSProperties = { left: box.x, top: box.y, width: box.w, height: box.h };
  // The window is named as the thumbnail it was opened from; a step without document, by the step alone.
  const label = step === null ? '' : stepLabel(step, language);
  const name = item === null ? `${step?.code ?? ''} ${label}`
    : step === null ? t(item.held ? 'documents.thumb_held' : 'documents.thumb_map', { name: item.image.name }) : t('documents.thumb', { name: item.image.name, code: step.code, label });
  return (
    <div ref={element} className={frame.full ? 'reading-window is-full' : 'reading-window'} role="dialog" aria-modal="false" aria-label={name} tabIndex={-1} style={style} data-testid="reading-window">
      <header className="reading-bar" onPointerDown={frame.onBar} onDoubleClick={(event) => { if (!(event.target instanceof Element && event.target.closest('button') !== null)) frame.toggleFull(); }}>
        <ReadingTitle tip={name} map={map} item={item} step={step} />
        <ReadingBar rank={rank} count={items.length} onTurn={turn} scale={item === null ? null : zoom.shown.scale} onZoom={(factor) => { zoom.zoomBy(factor); }} onFit={zoom.fit}
          full={frame.full} onSide={frame.swapSide} onFull={frame.toggleFull} onClose={close} />
      </header>
      {item === null
        ? <ReadingEmpty stepId={step !== null && map.rights.structure && hasContent(step.type) ? step.id : null} />
        : <ReadingImage key={item.image.id} image={item.image} zoom={zoom} />}
      {!frame.full && BOX_SIDES.map((side) => <div key={side} className={`reading-edge reading-edge--${side}`} data-side={side} onPointerDown={frame.onEdge(side)} />)}
      {!frame.full && <button type="button" className="reading-grip" aria-label={t('documents.reading.size')} title={t('documents.reading.size')} data-handle="size" data-testid="reading-size" onPointerDown={frame.onEdge('se')} />}
    </div>
  );
}

/** The window of the map shown, while a document of it is read. */
export function ReadingWindow({ map }: { readonly map: MapView }) {
  const reading = useStore(documentReading, (state) => (state.reading?.mapId === map.id ? state.reading : null));
  return reading === null ? null : <ReadingShown map={map} reading={reading} />;
}
