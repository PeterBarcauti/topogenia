// nemoVoices.ts
// The voices of the presentation video alone (3.6, lot 12, A3): the voices of the optional pack VOICEVOX Nemo that the host offers in desktop mode when the person dropped it, asked when the dialog of the video opens and the text shown is in Japanese; never offered to the presentation itself.

import { useEffect, useMemo, useState } from 'react';
import { useStore } from 'zustand';
import { api } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import type { MapEditor } from '../state/editor.ts';

/** A voice of the video: the name the route of a sentence knows it by, and its language. */
export interface VideoVoiceOffer {
  readonly name: string;
  readonly language: string;
}

/** The voices of the video the host can read with: the host, a fake in the tests. */
export type VideoVoiceSource = (signal: AbortSignal) => Promise<readonly VideoVoiceOffer[]>;

/** The route of the host: an empty list in server mode and without the pack. */
export const hostVideoVoices: VideoVoiceSource = async (signal) =>
  (await api.get('/api/speech/video-voices', { signal })).map((voice) => ({ name: voice.name, language: voice.language }));

const NONE: readonly VideoVoiceOffer[] = [];

/** The language of a tag without its region: the voices of the video speak one language, named by the host and never written here (NF12). */
const primary = (language: string): string => (language.split('-')[0] ?? language).toLowerCase();

/**
 * The voices of the video for the text shown: asked once when the dialog opens, in desktop mode only; kept when they
 * speak the language of the text, none otherwise, and none when the host could not be read. Without the pack nothing is offered and
 * nothing is shown.
 */
export function useNemoVoices(editor: MapEditor, source: VideoVoiceSource): readonly VideoVoiceOffer[] {
  const language = useStore(editor.store, (state) => state.shown?.language ?? i18next.language);
  const asked = editor.desktop;
  const [voices, setVoices] = useState<readonly VideoVoiceOffer[]>(NONE);
  useEffect(() => {
    if (!asked) return undefined;
    const control = new AbortController();
    source(control.signal).then((found) => {
      if (!control.signal.aborted) setVoices(found);
    }, () => undefined);
    return () => {
      control.abort();
    };
  }, [asked, source]);
  const spoken = useMemo(() => voices.filter((voice) => primary(voice.language) === primary(language)), [voices, language]);
  return asked && spoken.length > 0 ? spoken : NONE;
}
