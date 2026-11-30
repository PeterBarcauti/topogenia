// PresenterCommentPolish.test.tsx
// Tests for comment resilience and ergonomics in presentation: F-141 (saving badge), F-166 (reconciliation after timeout when the host actually saved, and cancellation on close), F-168 (unrelated stage alert never drops unsent text + aborted 409 re-read), F-169 (expired conflict alert re-said and < 1 s Enter guard), F-175 (cycling sibling flows on a split passage), and F-198 (revert button).

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../api/errors.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { memoryComments, showEditorWith } from '../../../test/editor.tsx';
import { flowOf, laneOf, MAP_ID, mapOf, stepOf } from '../../../test/maps.ts';
import { afterReading, closed, field, key, onTheSecondStep, typeIn } from '../../../test/presenterStage.tsx';
import { COMMENT_SEND_MS, saveComment, type CommentSource } from './comments.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const stageAlert = () => within(screen.getByTestId('presenter')).queryByRole('alert')?.textContent ?? null;

describe('saving state, revert button, and sibling flow cycling (F-141, F-175, F-198)', () => {
  it('shows the saving badge while sending (F-141) and reverts typed edits on Rétablir (F-198)', async () => {
    let finishWrite: () => void = () => undefined;
    const base = memoryComments([{ step_id: 's2', text: 'Initial.', language: 'fr', source: 'manual', version: 1 }]);
    const source: CommentSource = {
      ...base.source,
      write: (stepId, text, language, version, signal) =>
        new Promise((resolve, reject) => {
          finishWrite = () => {
            base.source.write(stepId, text, language, version, signal).then(resolve, reject);
          };
        }),
    };
    await showEditorWith({ comments: source }, (await import('../../../test/maps.ts')).sampleMap());
    key('F5');
    key('ArrowRight');
    key('ArrowRight');
    key('t');
    await waitFor(() => {
      expect(field().value).toBe('Initial.');
    });
    fireEvent.change(field(), { target: { value: 'Brouillon modifié.' } });
    act(() => {
      screen.getByTestId('presenter-comment-revert').click();
    });
    expect([field().value, screen.queryByTestId('presenter-comment-revert')]).toEqual(['Initial.', null]);
    typeIn('Envoyé.');
    expect(screen.getByTestId('presenter-comment-busy')).toHaveTextContent('Enregistrement…');
    expect(field()).toHaveAttribute('aria-busy', 'true');
    await act(async () => {
      finishWrite();
      await Promise.resolve();
    });
    await closed();
  });

  it('cycles between sibling flows lit together on a parallel split passage (F-175)', async () => {
    const comments = memoryComments();
    const splitMap = mapOf({
      lanes: [laneOf('l1', 0, { name: 'Accueil' }), laneOf('l2', 1, { name: 'Instruction' })],
      steps: [
        stepOf('s1', 'l1', 0, { type: 'parallel', label: 'Partage' }),
        stepOf('s2', 'l2', 1, { label: 'Branche A' }),
        stepOf('s3', 'l2', 1, { row: 1, label: 'Branche B' }),
      ],
      flows: [flowOf('fa', 's1', 's2', { label: 'A' }), flowOf('fb', 's1', 's3', { label: 'B' })],
    });
    const { editor } = await showEditorWith({ comments: comments.source }, splitMap);
    key('F5');
    const passageIndex = editor.presenter.getState().player.scene + 2;
    act(() => {
      editor.presenter.setState({ player: { ...editor.presenter.getState().player, scene: passageIndex } });
    });
    key('t');
    const firstFlow = editor.presenter.getState().writing;
    expect(firstFlow === 'fa' || firstFlow === 'fb').toBe(true);
    expect(screen.getByTestId('presenter-comment-flow-index')).toHaveTextContent('1 / 2');
    fireEvent.change(field(), { target: { value: 'Sur le premier relais.' } });
    act(() => {
      screen.getByTestId('presenter-comment-next-flow').click();
    });
    await waitFor(() => {
      expect(screen.getByTestId('presenter-comment-flow-index')).toHaveTextContent('2 / 2');
    });
    expect(comments.flowWrites.map((item) => [item.flowId, item.text])).toEqual([[firstFlow, 'Sur le premier relais.']]);
    expect(editor.presenter.getState().writing).toBe(firstFlow === 'fa' ? 'fb' : 'fa');
  });
});

describe('silent timeout reconciliation and cancellation on close (F-166)', () => {
  it('reconciles a slow write that landed right as the 10 s timeout fired so Escape closes without conflict (F-166)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const base = memoryComments();
    const source: CommentSource = {
      ...base.source,
      write: async (stepId, text, language, version, signal) => {
        await base.source.write(stepId, text, language, version, signal);
        return new Promise(() => undefined);
      },
    };
    await showEditorWith({ comments: source }, (await import('../../../test/maps.ts')).sampleMap());
    key('F5');
    key('ArrowRight');
    key('ArrowRight');
    key('t');
    typeIn('Texte lent mais enregistré.');
    await act(async () => {
      vi.advanceTimersByTime(COMMENT_SEND_MS + 50);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(stageAlert()).toBeNull();
    });
    fireEvent.keyDown(field(), { key: 'Escape' });
    await closed();
    expect(base.writes.length).toBe(1);
  });

  it('cancels the background reconciliation read when the field is closed after a timeout', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const base = memoryComments();
    const captured: { signal: AbortSignal | null } = { signal: null };
    let initialReads = 0;
    const source: CommentSource = {
      ...base.source,
      read: (mapId, signal) => {
        initialReads += 1;
        if (initialReads <= 2) return base.source.read(mapId, signal);
        captured.signal = signal;
        return new Promise(() => undefined);
      },
      write: () => new Promise(() => undefined),
    };
    await showEditorWith({ comments: source }, (await import('../../../test/maps.ts')).sampleMap());
    key('F5');
    key('ArrowRight');
    key('ArrowRight');
    key('t');
    typeIn('Texte muet.');
    await act(async () => {
      vi.advanceTimersByTime(COMMENT_SEND_MS + 50);
      await Promise.resolve();
    });
    expect(captured.signal?.aborted).toBe(false);
    vi.advanceTimersByTime(1500);
    fireEvent.keyDown(field(), { key: 'Escape' });
    await closed();
    expect(captured.signal?.aborted).toBe(true);
  });
});

describe('comment alert scoping (F-168) and conflict Enter guard (F-169)', () => {
  it('never drops an unsent comment because an unrelated alert was shown, and handles aborted 409 re-reads (F-168)', async () => {
    const { editor, comments } = await onTheSecondStep();
    key('t');
    comments.state.failure = new ApiError(500, 'ERREUR_INTERNE', 'Refus initial.');
    typeIn('Premier essai.');
    await waitFor(() => {
      expect(stageAlert()).toBe('Refus initial.');
    });
    comments.state.failure = null;
    act(() => {
      editor.presenter.getState().say('Autre alerte sans rapport.');
    });
    afterReading();
    fireEvent.keyDown(field(), { key: 'Escape' });
    await closed();
    expect(comments.writes.map((write) => write.text)).toEqual(['Premier essai.', 'Premier essai.']);

    const aborting = new AbortController();
    const conflictSource: CommentSource = {
      ...comments.source,
      write: () => Promise.reject(new ApiError(409, 'CONFLIT_VERSION', 'Conflit.')),
      read: () => {
        aborting.abort();
        return Promise.resolve([]);
      },
    };
    const saved = await saveComment({ ...editor, comments: conflictSource }, MAP_ID, 's2', { text: 'Test', language: 'fr', version: 0 }, aborting.signal);
    expect(saved.outcome).toBe('silent');
    const abortingFlow = new AbortController();
    const conflictFlowSource: CommentSource = {
      ...comments.source,
      writeFlow: () => Promise.reject(new ApiError(409, 'CONFLIT_VERSION', 'Conflit relais.')),
      readFlows: () => {
        abortingFlow.abort();
        return Promise.resolve([]);
      },
    };
    const savedFlow = await saveComment({ ...editor, comments: conflictFlowSource }, MAP_ID, 'f1', { text: 'Test', language: 'fr', version: 0 }, abortingFlow.signal, true);
    expect(savedFlow.outcome).toBe('silent');
  });

  it('blocks a reflex Enter under 1 s after a conflict and re-announces an expired conflict before overwriting (F-169)', async () => {
    const comments = memoryComments([{ step_id: 's2', text: 'Avant.', language: 'fr', source: 'manual', version: 1 }]);
    const { editor } = await onTheSecondStep(comments);
    key('t');
    await waitFor(() => {
      expect(comments.reads.length).toBe(2);
    });
    await comments.source.write('s2', 'Concurrent.', 'fr', 1, new AbortController().signal);
    typeIn('Mon texte.');
    await waitFor(() => {
      expect(stageAlert()).toBe('Ce commentaire a été modifié entre-temps.');
    });
    const writesAfterConflict = comments.writes.length;
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(comments.writes.length).toBe(writesAfterConflict);

    act(() => {
      editor.presenter.getState().say(null);
    });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect([comments.writes.length, stageAlert()]).toEqual([writesAfterConflict, 'Ce commentaire a été modifié entre-temps.']);

    afterReading();
    fireEvent.keyDown(field(), { key: 'Enter' });
    await closed();
    expect(comments.writes.at(-1)).toEqual({ stepId: 's2', text: 'Mon texte.', language: 'fr', version: 2 });
  });
});
