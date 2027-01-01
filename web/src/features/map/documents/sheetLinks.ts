// sheetLinks.ts
// What the map gives the sheet of a step of its images (3.7, lot A, task A.9): the images the strip shows under the step. Their link to a document and the new image of a document are the actions of the map itself (`linkImage`, `associateImageToStep`), given to the sheet by its dock.

import type { Schema } from '../../../api/client.ts';
import { imagesOf } from '../state/actions/attachments.ts';
import type { LinkedImage } from './imageApi.ts';
import { showsUnder } from './stripModel.ts';

/**
 * The images the sheet of a step shows: those the strip shows under it, its own and those of a document it produces or
 * receives. The image of a remainder (a document and no step) and an image of the map are under no step: never here.
 */
export const sheetImagesOf = (map: Schema<'MapView'>, step: Schema<'StepView'>): LinkedImage[] => imagesOf(map).filter((image) => showsUnder(image, step));
