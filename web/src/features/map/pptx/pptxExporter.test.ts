// pptxExporter.test.ts
// The export of the presentation as PowerPoint slides (decision 158, points 6 and 7): the readings that stop it without a file (the project, the comments read strictly where the video goes on without them, the milestones, the comparison), no comparison read where before and after is not offered and the reason said, the name of the file, and a whole file read back by the strict reader of the tests, in French and shown in Japanese under a French interface.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zlibSync } from 'fflate';
import type { Schema } from '../../../api/client.ts';
import { refusalOf } from '../../../api/errors.ts';
import en from '../../../shared/i18n/fragments/36-lot10-t5.en.json';
import fr from '../../../shared/i18n/fragments/36-lot10-t5.fr.json';
import ja from '../../../shared/i18n/fragments/36-lot10-t5.ja.json';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { flowOf, laneOf, mapOf, stepOf, streamOf } from '../../../test/maps.ts';
import { comparisonOf, milestonesOf, oldTargetMilestones, targetMilestones } from '../../../test/milestones.ts';
import { TEST_LOOK, pptxProblems, readPptx, shapesOf, slidesOf } from '../../../test/pptx.ts';
import type { CommentSource } from '../presenter/comments.ts';
import { tourOf } from '../presenter/model/tour.ts';
import { shownTexts } from '../state/shownTexts.ts';
import { createMapEditor, type MapEditor } from '../state/editor.ts';
import { loadMapComments } from '../video/videoExporter.ts';
import type { RasterizedScene } from '../video/videoStageCanvas.ts';
import { exportPresentationPptx, readPptxOffer, type PptxRuntimeDeps } from './pptxExporter.ts';
import { LOOK_TOKENS } from './pptxParts.ts';

type MapView = Schema<'MapView'>;

const PPTX_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

/** A context of canvas that draws nothing: jsdom has no canvas. */
function quietContext(): CanvasRenderingContext2D {
  const ignore = () => undefined;
  return {
    fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, font: '', textAlign: 'start', textBaseline: 'alphabetic', lang: '',
    save: ignore, restore: ignore, beginPath: ignore, closePath: ignore, moveTo: ignore, lineTo: ignore, arcTo: ignore, arc: ignore, rect: ignore, clip: ignore,
    fill: ignore, stroke: ignore, fillRect: ignore, clearRect: ignore, strokeRect: ignore, drawImage: ignore, translate: ignore, scale: ignore, setTransform: ignore,
    fillText: ignore, measureText: (text: string) => ({ width: text.length * 7 }) as TextMetrics,
  } as unknown as CanvasRenderingContext2D;
}

let restore: (() => void) | null = null;

beforeAll(async () => {
  for (const language of ['fr', 'ja', 'zh']) await shownTexts(language);
  // The text of the image of a stop, as the language files will carry it once the fragments of the lot are merged.
  for (const [language, fragment] of [['fr', fr], ['en', en], ['ja', ja]] as const) i18next.addResourceBundle(language, 'translation', fragment, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  // The tokens of the charter on the page, as tokens.css puts them there (jsdom reads no style sheet).
  for (const [key, name] of Object.entries(LOOK_TOKENS)) document.documentElement.style.setProperty(name, `#${TEST_LOOK[key as keyof typeof LOOK_TOKENS]}`);
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((id: string) => (id === '2d' ? quietContext() : null)) as never);
  restore = () => { spy.mockRestore(); };
});

afterEach(() => {
  restore?.();
  restore = null;
});

/** A request for leave (CONGES), entered in French and translated into Japanese and Chinese: a start, a check, a decision, two ends. */
function leaveMap(): MapView {
  return mapOf({
    project_code: 'CONGES', name: 'Demande de congé', translations: { ja: '休暇の申請', zh: '休假申请' },
    lanes: [laneOf('l1', 0, { name: 'Salarié', translations: { ja: '社員', zh: '员工' } }), laneOf('l2', 1, { name: 'Ressources humaines', translations: { ja: '人事部', zh: '人力资源部' } })],
    steps: [
      stepOf('s1', 'l1', 0, { code: 'CONGES-E001', type: 'start', label: 'Demande reçue', translations: { ja: '申請の受付', zh: '收到申请' } }),
      stepOf('s2', 'l1', 1, { code: 'CONGES-E002', label: 'Vérifier la demande', translations: { ja: '申請の確認', zh: '核对申请' } }),
      stepOf('s3', 'l2', 2, { code: 'CONGES-E003', type: 'decision', label: 'Conforme ?', translations: { ja: '要件を満たすか', zh: '是否符合' } }),
      stepOf('s4', 'l2', 3, { code: 'CONGES-E004', type: 'end', label: 'Congé accordé', translations: { ja: '休暇の承認', zh: '批准休假' } }),
      stepOf('s5', 'l1', 3, { code: 'CONGES-E005', type: 'end', label: 'Demande refusée', row: 1, translations: { ja: '申請の却下', zh: '申请被拒' } }),
    ],
    flows: [flowOf('f1', 's1', 's2'), flowOf('f2', 's2', 's3', { documents: ['Formulaire'] }), flowOf('f3', 's3', 's4', { label: 'oui' }), flowOf('f4', 's3', 's5', { label: 'non' })],
    value_stream: streamOf(),
    languages: { origin: 'fr', total: 12, written: { fr: 12, ja: 12, zh: 12 } },
  });
}

const NO_COMMENTS: CommentSource = { read: () => Promise.resolve([]), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) };

/** An editor of the map, shown in a language or as entered. */
function editorOf(shown: string | null, comments: CommentSource = NO_COMMENTS): MapEditor {
  const editor = createMapEditor({ comments });
  if (shown !== null) editor.store.getState().show({ language: shown, origin: 'fr', locked: true });
  return editor;
}

const crc = (() => {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  return (bytes: Uint8Array): number => {
    let c = 0xffffffff;
    for (const byte of bytes) c = (table[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
})();

/** A grey PNG of a size, whole and valid (signature, header, data, end), as a canvas of that size would give it. */
function greyPng(width: number, height: number): Uint8Array {
  const chunk = (type: string, data: Uint8Array): number[] => {
    const body = Uint8Array.from([...new TextEncoder().encode(type), ...data]);
    const length = [24, 16, 8, 0].map((shift) => (data.length >>> shift) & 0xff);
    const sum = crc(body);
    return [...length, ...body, ...[24, 16, 8, 0].map((shift) => (sum >>> shift) & 0xff)];
  };
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, width);
  new DataView(header.buffer).setUint32(4, height);
  header.set([8, 0, 0, 0, 0], 8);
  const rows = new Uint8Array((width + 1) * height).fill(0xc0);
  for (let row = 0; row < height; row++) rows[row * (width + 1)] = 0;
  return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', header), ...chunk('IDAT', zlibSync(rows)), ...chunk('IEND', new Uint8Array())]);
}

/** The width and height a PNG says in its header. */
const sizeOf = (png: Uint8Array | undefined): number[] => (png === undefined ? [] : [new DataView(png.buffer, png.byteOffset).getUint32(16), new DataView(png.buffer, png.byteOffset).getUint32(20)]);

/** What the fakes of a run saw: the files saved, the images of the scene opened, the comparisons asked. */
interface Seen {
  readonly saved: { readonly blob: Blob; readonly name: string }[];
  rasterized: number;
  compared: number;
}

/** The readings and the drawing of an export, all answered: a project classified internal, no before and after, a grey image of the canvas. */
function depsOf(seen: Seen, overrides: PptxRuntimeDeps = {}): PptxRuntimeDeps {
  const pngs = new Map<string, Uint8Array>();
  return {
    readProject: () => Promise.resolve({ classification: 'internal' }),
    readMilestones: () => Promise.resolve(milestonesOf()),
    compare: () => { seen.compared += 1; return Promise.resolve(comparisonOf()); },
    rasterize: (_svg, frame): Promise<RasterizedScene> => { seen.rasterized += 1; return Promise.resolve({ source: document.createElement('canvas'), frame, close: () => undefined }); },
    encodePng: (canvas) => {
      const key = `${String(canvas.width)}x${String(canvas.height)}`;
      const png = pngs.get(key) ?? greyPng(canvas.width, canvas.height);
      pngs.set(key, png);
      return Promise.resolve(png);
    },
    save: (blob, name) => { seen.saved.push({ blob, name }); },
    ...overrides,
  };
}

const seenOf = (): Seen => ({ saved: [], rasterized: 0, compared: 0 });
const run = (editor: MapEditor, deps: PptxRuntimeDeps, onProgress?: (slide: number, slides: number) => void) =>
  exportPresentationPptx({ editor, map: leaveMap(), signal: new AbortController().signal, deps, ...(onProgress === undefined ? {} : { onProgress }) });
const STOPS = tourOf(leaveMap(), null).stops.length;
const hostRefusal = (status: number, message: string) => refusalOf(status, JSON.stringify({ code: 'INTROUVABLE', message }));

describe('the readings that stop the export (decision 158, point 7)', () => {
  it('stops with the message of the host when the project cannot be read, and downloads nothing', async () => {
    const seen = seenOf();
    const outcome = await run(editorOf(null), depsOf(seen, { readProject: () => Promise.reject(hostRefusal(404, 'Le projet est introuvable.')) }));
    expect([outcome, seen.saved, seen.rasterized]).toEqual([{ kind: 'failed', message: 'Le projet est introuvable.' }, [], 0]);
    // A failure that is not of the host: the export failed, said in the language of the interface.
    const broken = await run(editorOf(null), depsOf(seen, { readProject: () => Promise.reject(new Error('lost')) }));
    expect([broken, seen.saved, seen.rasterized]).toEqual([{ kind: 'failed', message: i18next.t('export.failed') }, [], 0]);
  });

  it('stops when the comments cannot be read, where the video goes on without them', async () => {
    for (const side of ['read', 'readFlows'] as const) {
      const refusing: CommentSource = { ...NO_COMMENTS, [side]: () => Promise.reject(hostRefusal(503, 'Les commentaires ne se lisent pas.')) };
      const seen = seenOf();
      const outcome = await run(editorOf(null, refusing), depsOf(seen));
      expect([outcome, seen.saved, seen.rasterized]).toEqual([{ kind: 'failed', message: 'Les commentaires ne se lisent pas.' }, [], 0]);
      // The video reads the same comments without them, and goes on.
      await expect(loadMapComments(refusing, leaveMap().id, new AbortController().signal)).resolves.toEqual({});
    }
  });

  it('stops when the milestones or the comparison cannot be read', async () => {
    const milestones = seenOf();
    const unlisted = await run(editorOf(null), depsOf(milestones, { readMilestones: () => Promise.reject(hostRefusal(500, 'Les jalons ne se lisent pas.')) }));
    expect([unlisted, milestones.saved, milestones.rasterized, milestones.compared]).toEqual([{ kind: 'failed', message: 'Les jalons ne se lisent pas.' }, [], 0, 0]);
    const comparison = seenOf();
    const uncompared = await run(editorOf(null), depsOf(comparison, {
      readMilestones: () => Promise.resolve(targetMilestones()), compare: () => { comparison.compared += 1; return Promise.reject(hostRefusal(500, 'La comparaison ne se lit pas.')); },
    }));
    expect([uncompared, comparison.saved, comparison.rasterized, comparison.compared]).toEqual([{ kind: 'failed', message: 'La comparaison ne se lit pas.' }, [], 0, 1]);
  });

  it('stops when a colour of the charter cannot be read, rather than write the colours of the system (second reader of 10.5, point 2)', async () => {
    document.documentElement.style.removeProperty(LOOK_TOKENS.line);
    const seen = seenOf();
    const outcome = await run(editorOf(null), depsOf(seen));
    expect([outcome, seen.saved, seen.rasterized]).toEqual([{ kind: 'failed', message: i18next.t('export.failed') }, [], 0]);
  });

  it('reads no comparison where before and after is not offered, and says why', async () => {
    const signal = new AbortController().signal;
    for (const [listed, reason] of [[milestonesOf(), 'not_a_target_state'], [oldTargetMilestones(), 'target_without_origin']] as const) {
      const seen = seenOf();
      const deps = depsOf(seen, { readMilestones: () => Promise.resolve(listed) });
      expect(await readPptxOffer(leaveMap(), signal, deps)).toEqual({ slides: STOPS + 2, beforeAfter: { offered: false, origin_id: null, reason } });
      expect(await run(editorOf(null), deps)).toMatchObject({ kind: 'done', slides: STOPS + 2 });
      const pkg = readPptx(new Uint8Array(await (seen.saved[0]?.blob ?? new Blob()).arrayBuffer()));
      expect([seen.compared, slidesOf(pkg).length, slidesOf(pkg).some((slide) => shapesOf(pkg.xml(slide.part)).some((shape) => shape.tagName === 'p:graphicFrame'))]).toEqual([0, STOPS + 2, false]);
    }
    // Offered: one slide more, the comparison read by the export only, the dialog having no need of it.
    const seen = seenOf();
    const deps = depsOf(seen, { readMilestones: () => Promise.resolve(targetMilestones()) });
    expect([await readPptxOffer(leaveMap(), signal, deps), seen.compared]).toEqual([{ slides: STOPS + 3, beforeAfter: targetMilestones().before_after }, 0]);
    expect([await run(editorOf(null), deps), seen.compared]).toEqual([expect.objectContaining({ kind: 'done', slides: STOPS + 3 }), 1]);
  });
});

describe('the file (decision 158, point 10)', () => {
  it('names the file by the code and the name of the map', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T08:00:00Z'));
    try {
      for (const [shown, name] of [[null, 'CONGES_Demande-de-conge_2026-12-20.pptx'], ['ja', 'CONGES_休暇の申請_2026-12-20.pptx'], ['zh', 'CONGES_休假申请_2026-12-20.pptx']] as const) {
        const seen = seenOf();
        const outcome = await run(editorOf(shown), depsOf(seen));
        expect([outcome, seen.saved.map((file) => [file.name, file.blob.type])]).toEqual([{ kind: 'done', fileName: name, slides: STOPS + 2 }, [[name, PPTX_TYPE]]]);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('a whole file of a map of the tests read back by the strict reader: every check of lot 0 green', async () => {
    const classification = i18next.t('export.classification', { level: i18next.t('classification.internal') });
    for (const shown of [null, 'ja']) {
      const seen = seenOf();
      const told: number[][] = [];
      const outcome = await run(editorOf(shown), depsOf(seen, { readMilestones: () => Promise.resolve(targetMilestones()) }), (slide, slides) => { told.push([slide, slides]); });
      const bytes = new Uint8Array(await (seen.saved[0]?.blob ?? new Blob()).arrayBuffer());
      const pkg = readPptx(bytes);
      const none = { structure: [], notes: [], order: [], coordinates: [], characters: [], classification: [], reading: [], titles: [], languages: [], fonts: [] };
      expect(pptxProblems(pkg, { text: classification, language: 'fr-FR' })).toEqual(none);
      expect([outcome, slidesOf(pkg).length, told[0], told.at(-1)]).toEqual([expect.objectContaining({ kind: 'done', slides: STOPS + 3 }), STOPS + 3, [1, STOPS + 3], [STOPS + 3, STOPS + 3]]);
      // One image of 1 920 x 1 080 per stop, the badge alone once; the colours of the charter in the theme.
      const media = Object.keys(pkg.parts).filter((name) => name.startsWith('ppt/media/'));
      expect(media.filter((name) => name !== 'ppt/media/badge.png').map((name) => sizeOf(pkg.parts[name]))).toEqual(Array.from({ length: STOPS }, () => [1920, 1080]));
      expect([media.length, sizeOf(pkg.parts['ppt/media/badge.png'])[1]]).toEqual([STOPS + 1, (34 + 2) * 3]);
      expect(new TextDecoder().decode(pkg.parts['ppt/theme/theme1.xml'])).toContain(`<a:accent1><a:srgbClr val="${TEST_LOOK.accent}"/></a:accent1>`);
      // A file to open in PowerPoint, written only when asked (its folder in PPTX_SAMPLES_DIR).
      const folder = process.env.PPTX_SAMPLES_DIR;
      if (folder !== undefined && folder !== '') {
        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, `presentation-${shown ?? 'entered'}.pptx`), bytes);
      }
    }
  });
});
