// captureAnswers.ts
// Made-up answers to the whiteboard capture prompt for the tests: nothing in them comes from a real board; among them the answers out of bounds, detailed step in detailed step or list in list, written sign by sign so that nothing goes down into them to write them (task 13.30).

import { captureFormat } from '../features/project/files/capturePrompt.ts';

/** A process: a lane named by a first name, coloured notes on a step and on an arrow, a legend and a crossed-out text in notes of the map, the crossed-out one to check. */
export const PROCESS = {
  format: captureFormat(),
  version: '1.7',
  generated_by: 'Capture de tableau blanc',
  project: { name: 'Prêt de matériel', language: 'fr' },
  map: {
    lanes: [
      { id: 'c1', name: 'Camille', type: 'person' },
      { id: 'c2', name: 'Magasin', type: 'department' },
    ],
    steps: [
      { id: 'e1', lane: 'c1', label: 'Besoin exprimé', type: 'start', column: 0 },
      { id: 'e2', lane: 'c1', label: 'Remplir la fiche de prêt', type: 'task', column: 1, sheet: { duration_minutes: 10, procedure: [{ text: 'Noter la date de retour' }] }, notes: [{ text: 'Penser à la caution', ink_color: 'yellow' }] },
      { id: 'e3', lane: 'c2', label: 'Préparer le matérel', type: 'task', column: 2, needs_review: true },
      { id: 'e4', lane: 'c2', label: 'Matériel remis', type: 'end', column: 3 },
    ],
    flows: [
      { source: 'e1', target: 'e2' },
      { source: 'e2', target: 'e3', label: 'fiche signée', notes: [{ text: 'Délai à réduire', ink_color: 'red' }] },
      { source: 'e3', target: 'e4', needs_review: true },
    ],
    notes: [
      { text: 'Légende : rouge = point à trancher, jaune = rappel', ink_color: 'black' },
      { text: '[Raturé] Demander un accord écrit', ink_color: 'blue', needs_review: true },
    ],
  },
  uncertainties: [
    'Étape e3 : graphie conservée telle quelle (« matérel »).',
    'Flux e3 vers e4 : trait sans pointe.',
  ],
};

/** A board that is not a process: one provisional lane to check, no step, no arrow, its texts in notes of the map. */
export const NOT_PROCESS = {
  format: captureFormat(),
  version: '1.7',
  project: { code: 'IDE', name: 'Idées pour la salle de pause', language: 'fr' },
  map: {
    lanes: [{ id: 'c1', name: 'Acteur à préciser', type: 'person', needs_review: true }],
    steps: [],
    flows: [],
    notes: [
      { text: 'Idées pour la salle de pause', ink_color: 'black' },
      { text: '[Confort] Deux fauteuils', ink_color: 'green' },
      { text: '[Confort] Une plante', ink_color: 'green' },
    ],
  },
  uncertainties: ['Ce tableau n’est pas un processus fléché : joignez la photo d’origine comme pièce jointe de la carte.'],
};

/** A copy of an answer, to damage it. */
export const copyOf = <T>(answer: T): T => structuredClone(answer);

/** An answer as a conversation gives it: a sentence, the block of code, a sentence. */
export const spoken = (answer: unknown): string => `Voici la transcription du tableau :\n\n\`\`\`json\n${JSON.stringify(answer, null, 2)}\n\`\`\`\n\nDites-moi si un point est à reprendre.`;

/** An answer whose first step is detailed, the first step of its map detailed in turn, and so on `maps` maps deep in all; written as a text, each map with its own lane and step. */
export function detailed(maps: number): string {
  let open = '';
  for (let level = 1; level < maps; level += 1) {
    const at = String(level);
    open += `{"lanes":[{"id":"c${at}","name":"Camille"}],"steps":[{"id":"e${at}","lane":"c${at}","label":"Signer","sub_map":`;
  }
  const last = String(maps);
  const map = `${open}{"lanes":[{"id":"c${last}","name":"Camille"}],"steps":[{"id":"e${last}","lane":"c${last}","label":"Signer"}]}${'}]}'.repeat(maps - 1)}`;
  return `{"format":"${captureFormat()}","version":"1.7","project":{"name":"Prêt de matériel","language":"fr"},"map":${map}}`;
}

/** An answer that carries a field no prompt asks, `lists` lists one in another: with the object of the answer, `lists + 1` levels. */
export const listed = (lists: number): string => `{"format":"${captureFormat()}","version":"1.7","deep":${'['.repeat(lists)}${']'.repeat(lists)}}`;
