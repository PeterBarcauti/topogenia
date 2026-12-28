// usePresenterVoice.ts
// The voice of a presentation (ADR 097, F-119, IV.J): the sentence shown read aloud by a voice of the browser for the language shown, the clock held until it is said; the voices of the computer by default, the online ones only when the classification of the project lets its texts leave the computer (F-137) and the person allows them; a voice that says nothing is put aside for the session and replaced by a voice of the computer only, never by an online one on its own (3.6, lot 12); the voice that reads is the one picked in its settings during the session, else the one the project keeps for the language shown (using `rootProjectId` on both « Before » and « After » so an ephemeral milestone UUID is never sent to `/api/projects/{id}/presentation-voices`, contrat-api-D.md section 4.9), else the one the browser kept (UX-MOY-01, lot J10).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from 'zustand';
import type { MapEditor } from '../state/editor.ts';
import { useLocalVoicesKnown } from './localVoices.ts';
import { readerAmong, readersBy, readersOf, voicesFor, type ReaderVoice, type ReadersByLanguage, type ReadersKnown, type VoiceMark } from './model/voice.ts';
import { chooseVoice, forgetVoice, useProjectVoices } from './projectVoices.ts';
import type { Presentation } from './usePresentation.ts';
import { speech, useSentenceAloud } from './useSentenceAloud.ts';

/** A browser that has told no voice after this long has none: its voices come late in Chromium, a moment after they are first asked. */
const VOICES_LATE_MS = 1000;

/**
 * The voices of the browser, read again when it tells they changed (they come late in Chromium), and whether they are
 * known: some are there, the browser told them, it has no speech, or it told none for long enough.
 */
function useVoices(): { readonly voices: readonly SpeechSynthesisVoice[]; readonly known: boolean } {
  const [voices, setVoices] = useState<readonly SpeechSynthesisVoice[]>(() => speech()?.getVoices() ?? []);
  const [told, setTold] = useState(false);
  useEffect(() => {
    const synth = speech();
    if (synth === null) return undefined;
    const changed = () => {
      setVoices(synth.getVoices());
      setTold(true);
    };
    synth.addEventListener('voiceschanged', changed);
    const late = synth.getVoices().length > 0 ? undefined : setTimeout(() => {
      setTold(true);
    }, VOICES_LATE_MS);
    return () => {
      synth.removeEventListener('voiceschanged', changed);
      clearTimeout(late);
    };
  }, []);
  return { voices, known: told || voices.length > 0 || speech() === null };
}

export interface PresenterVoice {
  /** The voices offered for the language shown, those of the computer first. */
  readonly voices: readonly ReaderVoice[];
  /** The voice that reads, null when none is offered. */
  readonly voice: ReaderVoice | null;
  /**
   * The voices of the computer for the language shown, and the online ones the browser has, allowed by the person or not:
   * what the question offers. None online for a project whose classification keeps its texts on the computer (F-137).
   */
  readonly local: readonly ReaderVoice[];
  readonly natural: readonly ReaderVoice[];
  /** The classification of the project lets the online voices be offered, as the host said when the presentation started (F-137). */
  readonly allowed: boolean;
  /** No voice can say the language shown, the voices of the browser known: the voice on, its sentences are then read on the screen (R6-04). */
  readonly silent: boolean;
  /** Chooses the voice that reads the language shown: for the session, and for the project when the person is one of its facilitators (lot J10). */
  readonly choose: (voice: VoiceMark) => void;
  /** The voice the project keeps for the language shown, null when it keeps none (lot J10). */
  readonly projectVoice: VoiceMark | null;
  /** The person may choose the voice the project keeps: one of its facilitators. */
  readonly keeps: boolean;
  /** Removes the voice the project keeps for the language shown; the voice that reads goes on for the session. */
  readonly forget: () => void;
  /**
   * The voice that reads each language a sentence of the presentation is really written in (3.6, lot 13, task 13.29): a
   * voice of that language, never the one of the language shown for a text left in another one; null for a language no
   * voice offered speaks. A sentence without a voice, or of no single language, is not said: its subtitle is then shown,
   * whatever the subtitles kept (`PresenterCaption`).
   */
  readonly readers: ReadersByLanguage<ReaderVoice>;
  /** The voices are known: what `readers` tells of a sentence without a voice holds. Until then nothing is told unsaid, hidden subtitles do not flash. */
  readonly settled: boolean;
}

const NO_READERS: ReadersByLanguage<ReaderVoice> = {};

/** The languages the sentences of a presentation are really written in, the language shown first, each once. */
function languagesOf(presentation: Presentation): string[] {
  const written = presentation.scripts.flatMap((script) => script.segments.flatMap((segment) => (segment.actualLanguage === null ? [] : [segment.actualLanguage.toLowerCase()])));
  return [...new Set([presentation.language.toLowerCase(), ...written])];
}

/**
 * Reads the sentence shown while the voice is on and the presentation plays; silent otherwise. `allowed`: the
 * classification of the project lets the online voices be offered (F-137); never one of them otherwise.
 */
export function usePresenterVoice(
  editor: MapEditor,
  presentation: Presentation,
  allowed: boolean,
  rootProjectId?: string,
  rootRole?: string,
): PresenterVoice {
  const on = useStore(editor.preferences, (state) => state.presenterVoice);
  const online = useStore(editor.preferences, (state) => state.presenterOnlineVoices);
  const chosen = useStore(editor.preferences, (state) => state.presenterVoiceName);
  const { voices: ofBrowser, known: browserKnown } = useVoices();
  // The local voices of the product first: the one of a language is its voice by default (3.6, lot 12).
  const { voices: ofProduct, known: productKnown } = useLocalVoicesKnown(editor);
  const [broken, setBroken] = useState<readonly string[]>([]);
  // A voice that said nothing is put aside for the session, of the product or of the browser (an online voice out of reach).
  const whole = useMemo(() => readersOf(ofProduct, ofBrowser), [ofProduct, ofBrowser]);
  const all = whole.filter((one) => !broken.includes(one.name));
  const voices = voicesFor(all, presentation.language, online && allowed);
  const reachable = voicesFor(all, presentation.language, allowed);
  const pickedAll = useStore(editor.presenter, (state) => state.picked);
  const keptAll = useStore(editor.presenter, (state) => state.projectVoices);
  const kept = keptAll.find((one) => one.language === presentation.language) ?? null;
  const projectId = rootProjectId ?? presentation.map.project_id;
  const role = rootRole ?? presentation.map.rights.role;
  useProjectVoices(editor, projectId);
  // No voice reads until the local voices of the product are known: a moment, in desktop mode only.
  // Once a voice of the language shown was put aside, no online voice takes its place on its own: the text would leave the computer
  // without a gesture of the person. A voice of the computer reads, else none; an online one only when picked during the session.
  // The same rules for every language a sentence is really written in (task 13.29): the voice of that language reads it, or none.
  const readers = useMemo((): ReadersByLanguage<ReaderVoice> => {
    const known: ReadersKnown<ReaderVoice> = { whole, aside: broken, online: online && allowed, picked: pickedAll, project: keptAll, kept: chosen };
    return productKnown ? readersBy(known, languagesOf(presentation)) : NO_READERS;
  }, [whole, broken, online, allowed, pickedAll, keptAll, chosen, productKnown, presentation]);
  const voice = readerAmong(readers, presentation.language);
  // The texts of the sentences awaited hold the voice as the voices not known do: the first sentence is said whole, by the voice of its language (task 13.29).
  useSentenceAloud(editor, presentation, readers, on, setBroken, !productKnown || presentation.textsAwaited);
  const name = voice?.name ?? null;
  // Found again by its name and where it speaks: an online voice that would bear the name of one of the computer is never taken for it.
  const local = voice?.localService ?? true;
  const keeps = role === 'facilitator';
  const { language } = presentation;
  const choose = useCallback((mark: VoiceMark) => {
    void chooseVoice(editor, { id: projectId, keeps }, language, mark);
  }, [editor, projectId, keeps, language]);
  const forget = useCallback(() => {
    if (name !== null) void forgetVoice(editor, { id: projectId, keeps }, language, { name, local });
  }, [editor, projectId, keeps, language, name, local]);
  return {
    voices, voice, local: reachable.filter((candidate) => candidate.localService), natural: reachable.filter((candidate) => !candidate.localService), allowed,
    silent: browserKnown && productKnown && voice === null, choose, projectVoice: kept === null ? null : { name: kept.name, local: kept.local }, keeps, forget, readers,
    settled: browserKnown && productKnown && !presentation.textsAwaited,
  };
}
