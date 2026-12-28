// forecast.ts
// What a presenter is told before the story starts and before a video is made (3.6, lot 13, task 13.29, second pass): how many sentences will be said in another language than the one shown (texts not translated), how many will not be read at all (a sentence that mixes two languages, a comment of presentation without a line in the language shown, no voice for their language on this computer), and how many steps of the tour are not translated; a silence in front of a room must never pass for a failure.

import type { CommentLine, Scene, ScriptSegment } from './script.ts';
import type { Tour } from './tour.ts';
import { readerAmong, type ReadersByLanguage, type VoiceOption } from './voice.ts';

const sameLanguage = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();

/** A scene with the subtitles it says. */
export interface SaidScene {
  readonly scene: Scene;
  readonly segments: readonly ScriptSegment[];
}

/** Which messages a presentation says: those of its steps, those of the ways between them. */
export interface MessagesSaid {
  readonly stepMessages: boolean;
  readonly flowMessages: boolean;
}

type Comments = Readonly<Record<string, readonly CommentLine[]>> | undefined;

/** A comment written in some language and without a line in the language shown: it is not said, its subject says its own sentences (ADR 099, point 4). */
const leftOut = (comments: Comments, subjectId: string, shown: string): boolean => {
  const lines = (comments?.[subjectId] ?? []).filter((line) => line.text.trim() !== '');
  return lines.length > 0 && !lines.some((line) => sameLanguage(line.language, shown));
};

/** The stops of a tour whose step, or one of the flows that leave it, has a comment left out of the language shown, by what is said. */
function stopsLeftOut(tour: Tour, comments: Comments, shown: string, said: MessagesSaid): Map<number, number> {
  const found = new Map<number, number>();
  const seen = new Set<string>();
  tour.stops.forEach((stop, index) => {
    const subjects = [...(said.stepMessages && stop.again !== true ? [stop.stepId] : []), ...(said.flowMessages ? stop.next?.flows ?? [] : [])];
    const count = subjects.filter((id) => !seen.has(id) && leftOut(comments, id, shown)).length;
    for (const id of subjects) seen.add(id);
    if (count > 0) found.set(index, count);
  });
  return found;
}

/** The comments of presentation of a tour that are not said: written, and without a line in the language shown; each one counted once. */
export function commentsLeftOut(tour: Tour, comments: Comments, shown: string, said: MessagesSaid): number {
  return [...stopsLeftOut(tour, comments, shown, said).values()].reduce((total, count) => total + count, 0);
}

/** What will not be said in the language shown: `other`, the sentences said by the voice of another language; `unread`, those no voice says. */
export interface SpeechForecast {
  readonly other: number;
  readonly unread: number;
}

/**
 * The forecast of a presentation read aloud: each subtitle said by the voice of another language than the one shown
 * counts in `other`; each subtitle without a voice (of no single language, or of a language no voice offered speaks)
 * and each comment left out counts in `unread`. Both zero when everything is said in the language shown. A subtitle
 * with nothing to say is the rest of a long sentence the subtitle before it carried whole: that sentence counts once.
 */
export function speechForecast<Voice extends VoiceOption>(segments: readonly ScriptSegment[], shown: string, readers: ReadersByLanguage<Voice>, leftOutComments: number): SpeechForecast {
  const said = segments.filter((segment) => segment.spoken.trim() !== '');
  const read = said.filter((segment) => readerAmong(readers, segment.actualLanguage) !== null);
  const other = read.filter((segment) => segment.actualLanguage !== null && !sameLanguage(segment.actualLanguage, shown)).length;
  return { other, unread: said.length - read.length + leftOutComments };
}

/**
 * The steps of a tour that are not translated (the box of the video): those whose scene, or the passage after it, says
 * a sentence written in another language than the one shown or in two languages, or leaves a comment out of it; each
 * step counted once. A passage that mixes two languages (a handoff between a lane translated and one that is not) does
 * not count the step it leaves when a step at one of its ends is counted already: the step translated is not the one
 * to tell. `shownTexts` false (the texts of the product are not those of the language shown, see `ScriptContext`): a
 * sentence of no known language tells nothing of the translation of the map, and counts for no step.
 */
export function untranslatedSteps(scenes: readonly SaidScene[], tour: Tour, comments: Comments, shown: string, said: MessagesSaid & { readonly shownTexts?: boolean }): number {
  const stops = new Set(stopsLeftOut(tour, comments, shown, said).keys());
  const mixed: number[] = [];
  for (const { scene, segments } of scenes) {
    if (scene.kind !== 'step' && scene.kind !== 'passage') continue;
    const other = segments.some((segment) => segment.actualLanguage !== null && !sameLanguage(segment.actualLanguage, shown));
    const none = said.shownTexts !== false && segments.some((segment) => segment.actualLanguage === null);
    if (other || (none && scene.kind === 'step')) stops.add(scene.stop);
    else if (none) mixed.push(scene.stop);
  }
  for (const stop of mixed) if (!stops.has(stop) && !stops.has(stop + 1)) stops.add(stop);
  return stops.size;
}
