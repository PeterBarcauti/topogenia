// PresenterBar.tsx
// The bar of a presentation (ADR 097, F-126, F-162, F-170, IV.J), in the language of the interface: back to the start, the step before, play or pause, the step after; the stops as chapters in the ink of their lane (scrubbable above 18 steps), « Before and after » on target states, the speed, the document of the step (3.7, lot A; greyed with its reason on a step without one), the comment of the step (ADR 099), the subtitles, the full screen, the way out. It hides while it plays and the mouse rests. While a comment is written, its moves keep the text and the field follows the step reached; Play, Surface, the pencil and the way out keep the text first (essai J6 of 3.2, F-162).

import { useEffect, useRef, type RefObject } from 'react';
import {
  Captions, CaptionsOff, ChevronLeft, ChevronRight, CornerLeftUp, GitCompareArrows, Images, Layers,
  Maximize, MessageSquare, MessageSquareOff, Pause, Pencil, Play, Route, RouteOff, SkipBack, X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { aside } from '../../../shared/i18n/assembly.ts';
import { useStore } from 'zustand';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { useShortcutLabel } from '../../../shared/ui/useShortcutLabel.ts';
import type { MapEditor } from '../state/editor.ts';
import { afterWritten, closeComment, commentableAt, isFlow, leavePresentation, moveWritten, openComment } from './comments.ts';
import { detailedAt, diveInto } from './dive.ts';
import { switchMessages } from './messages.ts';
import { SPEEDS, type Move } from './model/player.ts';
import { markOf, PresenterChapters, toldUpTo } from './PresenterChapters.tsx';
import { PresenterVoiceButtons } from './PresenterVoice.tsx';
import { documentOffered, documentsAt, openDocument, stepDocument, toggleDocument } from './stepDocument.ts';
import type { Presentation } from './usePresentation.ts';
import type { PresenterVoice } from './usePresenterVoice.ts';

interface BarButton {
  readonly id: string;
  readonly label: string;
  /** The key that does the same, written for the person; none for a move without one. */
  readonly keys: string | null;
  readonly icon: typeof Play;
  readonly run: () => void;
  readonly pressed?: boolean;
  readonly unavailable?: boolean;
}

/** The stop of the scene shown: none at the opening, the last at the closing. */
const stopOf = (presentation: Presentation, scene: number): number => {
  const current = presentation.scenes[scene];
  if (current === undefined || current.kind === 'opening') return -1;
  return current.kind === 'closing' ? presentation.tour.stops.length : current.stop;
};

/**
 * The two buttons of the messages (lot J10, asked by the project owner): what is said of the steps, and what is said of
 * the ways between them, each turned off alone, at any time and at any level; off, neither shown nor read: the
 * presenter then speaks in its place. The browser keeps them.
 */
function useMessageButtons(editor: MapEditor, scenes: Presentation['scenes']): BarButton[] {
  const { t } = useTranslation();
  const stepMessages = useStore(editor.preferences, (state) => state.presenterStepMessages);
  const flowMessages = useStore(editor.preferences, (state) => state.presenterFlowMessages);
  return [
    { id: 'step-messages', label: t('presenter.bar.step_messages'), keys: 'E', icon: stepMessages ? MessageSquare : MessageSquareOff, pressed: stepMessages,
      run: () => { switchMessages(editor, 'step', scenes); } },
    { id: 'flow-messages', label: t('presenter.bar.flow_messages'), keys: 'R', icon: flowMessages ? Route : RouteOff, pressed: flowMessages,
      run: () => { switchMessages(editor, 'passage', scenes); } },
  ];
}

function BarButtonItem({ button, pencil }: { button: BarButton; pencil: RefObject<HTMLButtonElement | null> }) {
  const { t } = useTranslation();
  return (
    <button ref={button.id === 'comment' ? pencil : undefined} type="button"
      className={['presenter-button', button.id === 'play' && 'presenter-button--play', button.unavailable === true && 'is-unavailable'].filter(Boolean).join(' ')}
      title={button.keys === null ? button.label : aside(button.label, button.keys, t)} aria-label={button.label}
      aria-pressed={button.pressed} aria-disabled={button.unavailable === true ? true : undefined} data-testid={`presenter-${button.id}`}
      onClick={button.run}>
      <Icon icon={button.icon} size={button.id === 'play' ? 22 : 18} />
    </button>
  );
}

/** The button of the document of the step shown (D11): pressed while it is open; greyed, its name then its reason, on a scene whose step has none; none where it is not offered. */
function useDocumentButton(editor: MapEditor, presentation: Presentation, afterComment: (action: () => void) => () => void): BarButton[] {
  const { t } = useTranslation();
  const scene = useStore(editor.presenter, (state) => state.player.scene);
  const open = useStore(stepDocument, (state) => openDocument(presentation, scene, state.shown) !== null);
  if (!documentOffered(presentation)) return [];
  const none = (documentsAt(presentation, scene)?.images.length ?? 0) === 0;
  return [{ id: 'document-button', label: t(none ? 'presenter.document.none' : 'presenter.bar.document'), keys: none ? null : 'I', icon: Images, pressed: none ? undefined : open, unavailable: none,
    run: none ? () => undefined : afterComment(() => { toggleDocument(editor, presentation); }) }];
}

function useRightButtons(editor: MapEditor, presentation: Presentation, fullscreen: () => void, afterComment: (action: () => void) => () => void): BarButton[] {
  const { t } = useTranslation();
  const shortcut = useShortcutLabel();
  const scene = useStore(editor.presenter, (state) => state.player.scene);
  const commentable = commentableAt(presentation, scene, useStore(editor.presenter, (state) => state.pointed));
  const writing = useStore(editor.presenter, (state) => state.writing !== null);
  const subtitles = useStore(editor.preferences, (state) => state.presenterSubtitles);
  const messages = useMessageButtons(editor, presentation.scenes);
  const beforeAfter = presentation.beforeAfter;
  return [
    ...(beforeAfter !== undefined && (beforeAfter.offered || beforeAfter.withoutOrigin)
      ? [{
        id: 'before-after',
        label: beforeAfter.withoutOrigin ? t('target.without_origin') : t('presenter.before_after.button'),
        keys: beforeAfter.offered ? 'A' : null,
        icon: GitCompareArrows,
        pressed: beforeAfter.offered ? beforeAfter.active : undefined,
        unavailable: beforeAfter.withoutOrigin,
        run: afterComment(() => { beforeAfter.toggle(); }),
      }]
      : []),
    // The comment of the step shown (ADR 099), for those who may change the map.
    ...(commentable === null ? [] : [{ id: 'comment', label: t(isFlow(presentation, commentable) ? 'presenter.bar.comment_flow' : 'presenter.bar.comment'), keys: 'T', icon: Pencil, pressed: writing,
      run: () => { if (writing) closeComment(editor, presentation, true); else openComment(editor, presentation); } }]),
    ...messages,
    { id: 'subtitles', label: t('presenter.bar.subtitles'), keys: 'C', icon: subtitles ? Captions : CaptionsOff, pressed: subtitles,
      run: () => { editor.preferences.getState().set('presenterSubtitles', !subtitles); } },
    { id: 'fullscreen', label: t('presenter.bar.fullscreen'), keys: 'F', icon: Maximize, run: fullscreen },
    // The way out keeps the text of a comment written first; refused by the host, the presentation stays and says why.
    { id: 'exit', label: t('presenter.bar.exit'), keys: shortcut('Escape'), icon: X, run: () => { leavePresentation(editor, presentation); } },
  ];
}

export function PresenterBar({ editor, presentation, fullscreen, voice }: { editor: MapEditor; presentation: Presentation; fullscreen: () => void; voice: PresenterVoice }) {
  const { t, i18n } = useTranslation();
  const shortcut = useShortcutLabel();
  const playing = useStore(editor.presenter, (state) => state.player.playing);
  const speed = useStore(editor.presenter, (state) => state.player.speed);
  const scene = useStore(editor.presenter, (state) => state.player.scene);
  const depth = useStore(editor.presenter, (state) => state.levels.length);
  const writing = useStore(editor.presenter, (state) => state.writing !== null);
  // The field of a comment closed gives the focus back to the pencil that opens it, in the stage (R2-10).
  const pencil = useRef<HTMLButtonElement>(null);
  const wrote = useRef(false);
  useEffect(() => {
    if (wrote.current && !writing) pencil.current?.focus();
    wrote.current = writing;
  }, [writing]);
  const presenter = () => editor.presenter.getState();
  /** A move by a button of the bar: while a comment is written, its text is kept and its field follows the step reached. */
  const go = (move: Move) => () => { moveWritten(editor, presentation, () => { presenter().move(move, presentation.scenes); }); };
  const afterComment = (action: () => void) => () => {
    afterWritten(editor, presentation, true, () => {
      if (presenter().writing !== null) presenter().write(null);
      action();
    });
  };
  const beforeAfter = presentation.beforeAfter;
  const canSurface = depth > 0 || (beforeAfter?.active === true && beforeAfter.parentSteps.length > 0);
  const detailed = detailedAt(presentation, scene);
  const left: BarButton[] = [
    { id: 'restart', label: t('presenter.bar.restart'), keys: null, icon: SkipBack, run: go('start') },
    { id: 'previous', label: t('presenter.bar.previous'), keys: null, icon: ChevronLeft, run: go('previousStep') },
    { id: 'play', label: t(playing ? 'presenter.bar.pause' : 'presenter.bar.play'), keys: shortcut('Space'), icon: playing ? Pause : Play,
      run: afterComment(() => { presenter().toggle(presentation.durations); }) },
    { id: 'next', label: t('presenter.bar.next'), keys: null, icon: ChevronRight, run: go('nextStep') },
  ];
  // The levels of a detail (F-120): back to the map above while in a detail, into the detail of the detailed step shown.
  const levels: BarButton[] = [
    ...(canSurface ? [{ id: 'surface', label: t('presenter.bar.surface'), keys: 'U', icon: CornerLeftUp,
      run: afterComment(() => { if (beforeAfter?.active === true) beforeAfter.surfaceStep(); else presenter().surface(); }) }] : []),
    ...(detailed === null ? [] : [{ id: 'detail', label: t('presenter.bar.detail'), keys: 'D', icon: Layers, run: () => { diveInto(editor, presentation, detailed); } }]),
    ...useDocumentButton(editor, presentation, afterComment),
  ];
  const right = useRightButtons(editor, presentation, fullscreen, afterComment);
  const stop = stopOf(presentation, scene);
  const total = presentation.tour.stops.length;
  const speedText = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(speed);
  return (
    <div className="presenter-bar" role="toolbar" aria-label={t('presenter.bar.name')} data-testid="presenter-bar">
      <div className="presenter-bar-group">{left.map((button) => <BarButtonItem key={button.id} button={button} pencil={pencil} />)}</div>
      {levels.length > 0 && <div className="presenter-bar-group">{levels.map((button) => <BarButtonItem key={button.id} button={button} pencil={pencil} />)}</div>}
      <PresenterChapters editor={editor} presentation={presentation} stop={stop} />
      <span className="presenter-progress" data-testid="presenter-progress">
        {stop < 0 ? t('presenter.bar.overview') : stop >= total ? t('presenter.bar.summary') : t('presenter.bar.progress', { current: toldUpTo(presentation, markOf(presentation, stop)), total: toldUpTo(presentation, total - 1) })}
      </span>
      <div className="presenter-bar-group">
        <button type="button" className="presenter-button presenter-speed" title={aside(t('presenter.bar.speed'), '+ −', t)} aria-label={t('presenter.bar.speed')} data-testid="presenter-speed"
          onClick={() => {
            if (speed >= (SPEEDS[SPEEDS.length - 1] ?? 1)) for (let index = 0; index < SPEEDS.length; index++) presenter().slower();
            else presenter().faster();
          }}>
          {`×${speedText}`}
        </button>
        <PresenterVoiceButtons editor={editor} voice={voice} language={presentation.language} />
        {right.map((button) => <BarButtonItem key={button.id} button={button} pencil={pencil} />)}
      </div>
    </div>
  );
}
