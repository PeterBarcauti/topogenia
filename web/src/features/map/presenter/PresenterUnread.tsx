// PresenterUnread.tsx
// What a presenter is told before the story starts (3.6, lot 13, task 13.29, second pass), the voice on: a short notice in the stage, which blocks nothing, with how many sentences will be said in another language than the one shown and how many will not be read; its detail on hover; nothing when every sentence is said in the language shown, and gone as soon as the story plays.

import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { MapEditor } from '../state/editor.ts';
import { speechForecast } from './model/forecast.ts';
import type { Presentation } from './usePresentation.ts';
import type { PresenterVoice } from './usePresenterVoice.ts';

export function PresenterUnread({ editor, presentation, voice }: { editor: MapEditor; presentation: Presentation; voice: PresenterVoice }) {
  const { t } = useTranslation();
  const on = useStore(editor.preferences, (state) => state.presenterVoice);
  // Before the story starts: paused on its first scene, nothing of it told yet.
  const before = useStore(editor.presenter, (state) => state.screen === 'map' && !state.player.playing && state.player.scene === 0 && state.player.elapsed === 0);
  const alerting = useStore(editor.presenter, (state) => state.alert !== null);
  // No voice at all for the language shown: the setting of the voice says so already, never one notice a sentence.
  if (!on || !before || alerting || !voice.settled || voice.silent) return null;
  const segments = presentation.scripts.flatMap((script) => script.segments);
  const { other, unread } = speechForecast(segments, presentation.language, voice.readers, presentation.leftOutComments);
  if (other === 0 && unread === 0) return null;
  return (
    <p className="presenter-alert presenter-alert--calm" role="status" title={t('presenter.unread.detail')} data-testid="presenter-unread">
      {other > 0 && <span data-testid="presenter-unread-other">{t('presenter.unread.other', { count: other })}</span>}
      {other > 0 && unread > 0 && ' '}
      {unread > 0 && <span data-testid="presenter-unread-silent">{t('presenter.unread.silent', { count: unread })}</span>}
    </p>
  );
}
