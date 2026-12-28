// reviewMarks.ts
// The marks « to review » left on a map (3.6, lot 13): counted once for the strip of the map and for the box of an export, which tells the facilitator before it leaves; never drawn in a file.

import type { Schema } from '../../../api/client.ts';

/** How many lanes, steps, flows and notes of a map bear the mark, the notes left out when they are not shown. */
export const toReview = (map: Schema<'MapView'>, notesShown = true): number =>
  [...map.lanes, ...map.steps, ...map.flows, ...(notesShown ? map.notes ?? [] : [])].filter((item) => item.needs_review).length;

/** Whether every object that bears the mark is seen: all of them are lifted at once only then, for a note hidden was never checked. */
export const marksAllSeen = (map: Schema<'MapView'>, notesShown: boolean): boolean => toReview(map, notesShown) === toReview(map);

/** How many of them the facilitator is told before an export, the notes counted only when it shows them; none for another role, who cannot lift a mark. */
export const leftToReview = (map: Schema<'MapView'>, notesShown: boolean): number => (map.rights.role === 'facilitator' ? toReview(map, notesShown) : 0);

/** Whether an export without a box of its own has something to ask or to say before it leaves: notes to hide or not, marks left. */
export const asksFirst = (map: Schema<'MapView'>): boolean => (map.notes ?? []).length > 0 || leftToReview(map, true) > 0;
