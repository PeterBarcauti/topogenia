// useVideoVoice.ts
// The voice the presentation reads with, for the box « With the voice » of its video (lot 13, V3): found by the rules of the presentation (`readerOf`: the voice picked during the session, else the one the project keeps, else the one the browser kept, among the voices offered, the online ones only when the person and the classification of the project allow them), and given only in desktop mode when it is a voice of the computer, a voice of Windows the host says in WAV.

import { useEffect, useMemo, useState } from 'react';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { mapInLanguage } from '../export/translatedMap.ts';
import { useLocalVoices } from '../presenter/localVoices.ts';
import { otherLanguagesOf } from '../presenter/model/script.ts';
import { readerIn, readerOf, readersOf, voicesFor } from '../presenter/model/voice.ts';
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
  // The local voices of the product first, as the presentation chooses among them (3.6, lot 12): the host reads with them by their name.
  const voices = readersOf(useLocalVoices(editor), useBrowserVoices());
  const reader = readerOf(voicesFor(voices, language, online && allowed), picked, kept, chosen);
  return editor.desktop && reader?.localService === true ? reader.name : null;
}

/**
 * The voices of the computer the host reads the other languages of the map with, by language (3.6, lot 13, task 13.29):
 * for each language a text said may be left in beside the one shown, once its translations are taken, the voice the
 * presentation would read it with, by the same rules, kept only when it is a voice of the computer; none in server mode.
 * A sentence left in a language without a voice here is shown in silence. The same object as long as the voices are the
 * same.
 */
export function useOtherVideoVoices(editor: MapEditor, map: Schema<'MapView'>): Readonly<Record<string, string>> {
  const language = useStore(editor.store, (state) => state.shown?.language ?? i18next.language);
  const online = useStore(editor.preferences, (state) => state.presenterOnlineVoices);
  const chosen = useStore(editor.preferences, (state) => state.presenterVoiceName);
  const picked = useStore(editor.presenter, (state) => state.picked);
  const project = useStore(editor.presenter, (state) => state.projectVoices);
  const allowed = useOnlineVoicesAllowed(editor, map.id);
  const whole = readersOf(useLocalVoices(editor), useBrowserVoices());
  const known = { whole, aside: [], online: online && allowed, picked, project, kept: chosen };
  const left = useMemo(() => otherLanguagesOf(mapInLanguage(map, language), language), [map, language]);
  const found = editor.desktop ? left.flatMap((other): [string, string][] => {
    const reader = readerIn(known, other);
    return reader?.localService === true ? [[other, reader.name]] : [];
  }) : [];
  const key = JSON.stringify(found);
  return useMemo(() => Object.fromEntries(JSON.parse(key) as [string, string][]), [key]);
}
