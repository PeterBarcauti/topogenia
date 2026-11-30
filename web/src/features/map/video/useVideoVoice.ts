// useVideoVoice.ts
// The voice the presentation reads with, for the box « With the voice » of its video (lot 13, V3): found by the rules of the presentation (`readerOf`: the voice picked during the session, else the one the project keeps, else the one the browser kept, among the voices offered, the online ones only when the person and the classification of the project allow them), and given only in desktop mode when it is a voice of the computer, a voice of Windows the host says in WAV.

import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { readerOf, voicesFor } from '../presenter/model/voice.ts';
import { useOnlineVoicesAllowed } from '../presenter/onlineVoices.ts';
import { useProjectVoices } from '../presenter/projectVoices.ts';
import type { MapEditor } from '../state/editor.ts';

/** The speech of the browser, null where it has none (a test, an old browser). */
const speech = (): SpeechSynthesis | null => ('speechSynthesis' in window ? window.speechSynthesis : null);

/** The voices of the browser, read again when it tells they changed: they come late in Chromium. */
function useBrowserVoices(): readonly SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<readonly SpeechSynthesisVoice[]>(() => speech()?.getVoices() ?? []);
  useEffect(() => {
    const synth = speech();
    if (synth === null) return undefined;
    const changed = () => {
      setVoices(synth.getVoices());
    };
    synth.addEventListener('voiceschanged', changed);
    return () => {
      synth.removeEventListener('voiceschanged', changed);
    };
  }, []);
  return voices;
}

/** The name of the voice of the computer the presentation of the map reads with, in desktop mode; null in server mode, for an online voice, or without voice. */
export function useVideoVoice(editor: MapEditor, map: Schema<'MapView'>): string | null {
  const language = useStore(editor.store, (state) => state.shown?.language ?? i18next.language);
  const online = useStore(editor.preferences, (state) => state.presenterOnlineVoices);
  const chosen = useStore(editor.preferences, (state) => state.presenterVoiceName);
  const picked = useStore(editor.presenter, (state) => state.picked[language] ?? null);
  const kept = useStore(editor.presenter, (state) => state.projectVoices.find((one) => one.language === language) ?? null);
  const allowed = useOnlineVoicesAllowed(editor, map.id);
  useProjectVoices(editor, map.project_id);
  const voices = useBrowserVoices();
  const reader = readerOf(voicesFor(voices, language, online && allowed), picked, kept, chosen);
  return editor.desktop && reader?.localService === true ? reader.name : null;
}
