// translatedOutputsCanary.test.tsx
// Everything that leaves a French project shown in Japanese (M-C1): each file, image, copy, presentation and video is made as a person asks for it and read back; none holds a field as it was entered while its translation exists, nor a mark of a review, each holds the Japanese it is there to carry, the text nobody translated and the owner kept as they are. The commands of the File menu are counted, so that a new output comes here or says why not.

import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExcelJS from 'exceljs';
import { toCanvas } from 'html-to-image';
import { bpmnView } from '../features/map/bpmn/bpmnState.ts';
import { PptxExportDialog } from '../features/map/pptx/PptxExportDialog.tsx';
import type { PptxRuntimeDeps } from '../features/map/pptx/pptxExporter.ts';
import { LOOK_TOKENS } from '../features/map/pptx/pptxParts.ts';
import { copyMapImage } from '../features/map/state/actions/copyImage.ts';
import { exportMap, saveReport, type ExportOptions } from '../features/map/state/actions/exports.ts';
import { contextOf } from '../features/map/state/commands/context.ts';
import { FILE_MENU, MAP_COMMANDS } from '../features/map/state/commands/mapCommands.ts';
import { createMapEditor, type MapEditor } from '../features/map/state/editor.ts';
import { EditorProvider } from '../features/map/state/EditorContext.tsx';
import type { ExportFormat } from '../features/map/state/mapStore.ts';
import { tellView } from '../features/map/state/viewHandover.ts';
import { exportPresentationVideo, saveVideoExportFiles, type VideoRuntimeDeps } from '../features/map/video/videoExporter.ts';
import type { VideoMuxer } from '../features/map/video/videoTypes.ts';
import { COPY_ID } from '../features/project/files/svgCopy.ts';
import t5fr from '../shared/i18n/fragments/36-lot6-t5.fr.json';
import t6fr from '../shared/i18n/fragments/36-lot6-t6.fr.json';
import t7fr from '../shared/i18n/fragments/36-lot6-t7.fr.json';
import { i18next, loadLanguage } from '../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../shared/keyboard/KeyboardContext.tsx';
import { captureDownloads } from './downloads.ts';
import { memoryStorage, renderMapScreen, sourceOf } from './editor.tsx';
import { callsTo, type SentCall } from './fakeApi.ts';
import { MAP_ID, PROJECT_ID } from './maps.ts';
import { milestonesOf } from './milestones.ts';
import { pdfLines } from './pdf.ts';
import { ONE_PIXEL_PNG, readPptx, runsOf, TEST_LOOK } from './pptx.ts';
import { fakeSpeech } from './speech.ts';
import { CANARY_COMMENTS, CANARY_MAP, canaryHost, canaryReport, faultsOf, LEFT_IN_FRENCH, missingFrom, OWNER, type Field } from './translatedCanary.ts';
import { serveFonts, stubDrawing } from './translatedProject.ts';

vi.mock('html-to-image', () => ({ toCanvas: vi.fn() }));

const LONG = { timeout: 120_000 };
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let downloads: ReturnType<typeof captureDownloads>;
/** What the exports drew instead of writing it: the texts of the canvas captured, the images SVG given to the browser. */
let captured: string[];
let images: Blob[];

/** The texts of an element, as they are read and as its titles and its names say them. */
const allOf = (element: Element): string => [
  element.textContent, ...[...element.querySelectorAll('[title], [aria-label]')].flatMap((inner) => [inner.getAttribute('title') ?? '', inner.getAttribute('aria-label') ?? '']),
].join('\n');
/** The texts of a document XML, as they are read and as they are written: a word cut over two elements is found in the first. */
const xmlText = (xml: string): string => `${new DOMParser().parseFromString(xml, 'application/xml').documentElement.textContent}\n${xml}`;
const drawnText = async (): Promise<string> => [...captured, ...(await Promise.all(images.map((image) => image.text()))).map(xmlText)].join('\n');

/** What a file says that it must not, and what it should say and does not: nothing of either when every field was translated. */
const verdict = (text: string, fields: readonly Field[], others: readonly string[] = []) => ({ faults: faultsOf(text), missing: missingFrom(text, fields, others) });
const CLEAN = { faults: [], missing: [] };

/** The map shown in Japanese, the interface in French, the host answering: its editor, the calls sent. */
async function shown({ kept = {}, ...host }: Parameters<typeof canaryHost>[0] & { readonly kept?: Record<string, string> } = {}): Promise<{ readonly editor: MapEditor; readonly sent: SentCall[] }> {
  const sent = canaryHost(host);
  serveFonts();
  const editor = createMapEditor({ source: sourceOf(CANARY_MAP), storage: memoryStorage(kept), comments: CANARY_COMMENTS, navigate: vi.fn(), notify: () => undefined });
  renderMapScreen({ mapId: MAP_ID, editor });
  await screen.findByTestId(bpmnView.getState().open ? 'bpmn-drawing' : 'map-canvas', {}, { timeout: 20_000 });
  await act(async () => {
    editor.store.getState().show({ language: 'ja', origin: 'fr', locked: false });
    await Promise.resolve();
  });
  return { editor, sent };
}

/** The only file saved, once it is there. */
async function saved(): Promise<{ readonly name: string; readonly content: Blob }> {
  await vi.waitFor(() => { expect(downloads.files).toHaveLength(1); }, { timeout: 90_000, interval: 50 });
  return downloads.files[0] as { name: string; content: Blob };
}

/** A map exported to a format as its command does. */
async function exported(format: ExportFormat, options: ExportOptions = {}, kept: Record<string, string> = {}) {
  const { editor } = await shown({ kept });
  await act(() => exportMap(editor, format, options));
  return saved();
}

const pdfText = async (content: Blob): Promise<string> => pdfLines(new TextDecoder('latin1').decode(await content.arrayBuffer())).flat().map((line) => line.text).join('\n');

/** The texts of the cells of a workbook, sheet by sheet. */
async function cellsOf(content: Blob): Promise<Map<string, string>> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await content.arrayBuffer());
  return new Map(book.worksheets.map((sheet) => {
    const cells: string[] = [];
    sheet.eachRow((row) => { row.eachCell((cell) => { cells.push(cell.text); }); });
    return [sheet.name, cells.join('\n')];
  }));
}

beforeAll(async () => {
  await loadLanguage('ja');
  for (const fragment of [t5fr, t6fr, t7fr]) i18next.addResourceBundle('fr', 'translation', fragment, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  downloads = captureDownloads();
  captured = [];
  images = [];
  stubDrawing();
  const record = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (content: Blob | MediaSource) => {
    if ((content as Blob).type.startsWith('image/svg+xml')) images.push(content as Blob);
    return record(content);
  };
  vi.mocked(toCanvas).mockReset().mockImplementation((view: HTMLElement) => {
    captured.push(allOf(view));
    return Promise.resolve({ toBlob: (done: (blob: Blob) => void) => { done(new Blob(['png'], { type: 'image/png' })); }, toDataURL: () => PIXEL } as unknown as HTMLCanvasElement);
  });
});

afterEach(() => {
  cleanup();
  bpmnView.setState({ open: false });
  downloads.restore();
  Reflect.deleteProperty(navigator, 'clipboard');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the images of a French map shown in Japanese', LONG, () => {
  it.each([false, true])('the SVG, its copy that may be edited joined: %s', async (editable) => {
    const { name, content } = await exported('svg', { editable });
    const xml = await content.text();
    // The copy is a .pmap, which carries both languages: it is left out of what is read.
    const written = xml.replace(new RegExp(`<metadata id="${COPY_ID}">[^<]*</metadata>`), '');
    expect(written.length < xml.length).toBe(editable);
    expect(verdict(xmlText(written), ['MAP_NAME', 'STEP', 'LANE', 'FLOW', 'NOTE_MAP', 'NOTE_STEP', 'NOTE_FLOW'])).toEqual(CLEAN);
    expect(verdict(name, ['MAP_NAME'])).toEqual(CLEAN);
  });

  it('the PNG', async () => {
    const { name, content } = await exported('png');
    expect([content.type, content.size > 0]).toEqual(['image/png', true]);
    expect(verdict(`${name}\n${await drawnText()}`, ['MAP_NAME', 'STEP', 'LANE', 'FLOW', 'NOTE_MAP', 'NOTE_STEP', 'NOTE_FLOW'])).toEqual(CLEAN);
  });

  it.each([['the whole map', undefined, ['STEP', 'NOTE_MAP', 'NOTE_STEP']], ['a selection of its steps', ['a'], ['STEP']]] as const)('the image copied to the clipboard: %s', async (_, steps, fields) => {
    vi.stubGlobal('ClipboardItem', class { constructor(readonly parts: Record<string, Promise<Blob>>) {} });
    const write = vi.fn(async (items: readonly { readonly parts: Record<string, Promise<Blob>> }[]) => { for (const item of items) await item.parts['image/png']; });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } });
    const { editor } = await shown();
    await act(() => copyMapImage(editor, steps));
    expect(write).toHaveBeenCalledTimes(1);
    expect(verdict(await drawnText(), fields)).toEqual(CLEAN);
  });
});

describe('the pages of a French map shown in Japanese', LONG, () => {
  it('the PDF of the map', async () => {
    const { name, content } = await exported('pdf');
    expect(verdict(`${name}\n${await pdfText(content)}`, ['MAP_NAME'])).toEqual(CLEAN);
    expect(verdict(await drawnText(), ['STEP', 'LANE', 'FLOW', 'NOTE_MAP', 'NOTE_STEP', 'NOTE_FLOW'])).toEqual(CLEAN);
  });

  it('its pages of the value stream, which name the steps in the text itself', async () => {
    const { content } = await exported('pdf', {}, { 'app.showValueStream': '1' });
    expect(verdict(await pdfText(content), ['MAP_NAME', 'STEP'])).toEqual(CLEAN);
  });

  it('the poster', async () => {
    const { name, content } = await exported('wall', { wall: { paper: 'a4', across: 1, analysis: false } });
    expect(verdict(`${name}\n${await pdfText(content)}`, ['MAP_NAME'])).toEqual(CLEAN);
    expect(verdict(await drawnText(), ['STEP', 'LANE', 'FLOW', 'NOTE_MAP', 'NOTE_STEP', 'NOTE_FLOW'])).toEqual(CLEAN);
  });
});

describe('the tables and the texts of a French map shown in Japanese', LONG, () => {
  it('the workbook, each of its sheets and the picture of the map; its action plan keeps the owner and the action nobody translated', async () => {
    const { name, content } = await exported('xlsx');
    const sheets = await cellsOf(content);
    expect(verdict([name, ...sheets.keys(), ...sheets.values()].join('\n'), ['MAP_NAME', 'STEP', 'LANE', 'FLOW', 'PAIN_POINT', 'NOTE_MAP', 'NOTE_STEP', 'NOTE_FLOW'])).toEqual(CLEAN);
    expect(verdict(await drawnText(), ['STEP', 'NOTE_STEP'])).toEqual(CLEAN);
    const plan = sheets.get(i18next.t('export.sheet_action_plan')) ?? '';
    expect(verdict(plan, ['MAP_NAME', 'STEP', 'LANE', 'PAIN_POINT', 'ACTION'], [LEFT_IN_FRENCH, OWNER])).toEqual(CLEAN);
  });

  it('the Markdown', async () => {
    const { name, content } = await exported('md');
    const fields = ['MAP_NAME', 'MAP_SUMMARY', 'STEP', 'LANE', 'FLOW', 'PAIN_POINT', 'ACTION', 'NOTE_MAP', 'NOTE_STEP', 'NOTE_FLOW'] as const;
    expect(verdict(`${name}\n${await content.text()}`, fields, [LEFT_IN_FRENCH, OWNER])).toEqual(CLEAN);
  });

  it('the RACI matrix copied to the clipboard, as a table and as a text', async () => {
    const copied: Blob[] = [];
    vi.stubGlobal('ClipboardItem', class { constructor(readonly parts: Record<string, Blob>) {} });
    const write = (items: readonly { readonly parts: Record<string, Blob> }[]) => { copied.push(...items.flatMap((item) => Object.values(item.parts))); return Promise.resolve(); };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } });
    const { editor } = await shown();
    act(() => { editor.floating.getState().open({ kind: 'matrix' }); });
    fireEvent.click(await screen.findByTestId('raci-matrix-copy'));
    await waitFor(() => { expect(copied).toHaveLength(2); });
    for (const text of await Promise.all(copied.map((part) => part.text()))) expect(verdict(text, ['STEP', 'LANE'])).toEqual(CLEAN);
  });

  it('the report of the AI, down to the pain points the team noted alone', async () => {
    const { editor } = await shown();
    await act(() => saveReport(editor, canaryReport(), 'claude-sonnet'));
    const { name, content } = await saved();
    expect(verdict(`${name}\n${await content.text()}`, ['MAP_NAME', 'STEP', 'PAIN_POINT'])).toEqual(CLEAN);
  });
});

describe('the BPMN 2.0 of a French map shown in Japanese', LONG, () => {
  it('the .bpmn asked from its view, down to the name of its project which heads its documentation, and the view itself', async () => {
    tellView('none', 'map', () => null);
    bpmnView.setState({ open: true });
    const { sent } = await shown();
    await userEvent.click(screen.getByTestId('bpmn-export-open'));
    await userEvent.click(within(await screen.findByTestId('export-bpmn')).getByTestId('export-bpmn-confirm'));
    const { name, content } = await saved();
    const fields = [
      'PROJECT_NAME', 'PROJECT_DESC', 'MAP_NAME', 'MAP_SUMMARY', 'STEP', 'LANE', 'FLOW', 'STEP_COMMENT', 'FLOW_COMMENT', 'ACTOR', 'PURPOSE', 'OPERATION', 'TOOL', 'FREE_TEXT', 'DOCUMENT',
      'PAIN_POINT', 'ACTION', 'NOTE_MAP', 'NOTE_STEP', 'NOTE_FLOW', 'RULE_TITLE',
    ] as const;
    expect(verdict(`${name}\n${xmlText(await content.text())}`, fields, [OWNER])).toEqual(CLEAN);
    await waitFor(() => { expect(verdict(allOf(screen.getByTestId('bpmn-drawing')), ['STEP', 'LANE', 'FLOW'])).toEqual(CLEAN); });
    expect([...new Set(callsTo(sent, 'GET', `/api/projects/${PROJECT_ID}/rules`).map((call) => call.query.get('language')))]).toEqual(['ja']);
  });
});

describe('the documents of a French project shown in Japanese', LONG, () => {
  const ask = async (kind: 'project-pdf' | 'improvement-sheet', described = true) => {
    const { editor, sent } = await shown({ improvement: kind === 'improvement-sheet', described });
    act(() => { editor.floating.getState().open({ kind }); });
    const confirm = await within(screen.getByTestId(kind)).findByTestId(`${kind}-confirm`);
    await waitFor(() => { expect(confirm).toBeEnabled(); }, { timeout: 20_000 });
    await userEvent.click(confirm);
    const { name, content } = await saved();
    return { text: `${name}\n${await pdfText(content)}`, sent };
  };

  it('the PDF of the project: its maps, its sheets, its plan, its rules', async () => {
    const { text, sent } = await ask('project-pdf');
    const fields = [
      'PROJECT_NAME', 'PROJECT_DESC', 'MAP_NAME', 'STEP', 'LANE', 'ACTOR', 'PURPOSE', 'OPERATION', 'TOOL', 'FREE_TEXT', 'DOCUMENT', 'PAIN_POINT', 'ACTION', 'RULE_TITLE', 'RULE_TEXT',
    ] as const;
    expect(verdict(text, fields, [LEFT_IN_FRENCH, OWNER])).toEqual(CLEAN);
    expect(verdict(await drawnText(), ['STEP', 'LANE', 'FLOW', 'NOTE_MAP', 'NOTE_STEP', 'NOTE_FLOW'])).toEqual(CLEAN);
    expect(callsTo(sent, 'GET', `/api/projects/${PROJECT_ID}/rules`).map((call) => call.query.get('language'))).toEqual(['ja']);
  });

  it('the PDF of a project without a description, whose first page writes the summary of its map', async () => {
    const { text } = await ask('project-pdf', false);
    expect(verdict(text, ['PROJECT_NAME', 'MAP_SUMMARY'])).toEqual(CLEAN);
  });

  it('the summary sheet of an improvement, before and after', async () => {
    const { text } = await ask('improvement-sheet');
    expect(verdict(text, ['PROJECT_NAME', 'PROJECT_DESC', 'STEP', 'PAIN_POINT', 'ACTION'], [OWNER])).toEqual(CLEAN);
    expect(verdict(await drawnText(), ['MAP_NAME', 'STEP', 'LANE', 'FLOW'])).toEqual(CLEAN);
  });
});

/** A context of canvas that draws nothing and keeps the texts it is given. */
function installPen(written: string[]): void {
  const pen: Record<string | symbol, unknown> = { lang: '', measureText: (text: string) => ({ width: text.length * 7 }), fillText: (text: string) => { written.push(text); } };
  const context = new Proxy(pen, { get: (target, name) => (name in target ? target[name] : () => undefined), set: (target, name, value) => { target[name] = value; return true; } });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((id: string) => (id === '2d' ? context : null)) as never);
}

/** The drawing of the scenes: nothing drawn, the texts of each kept. */
const keepScenes = (scenes: string[]): NonNullable<VideoRuntimeDeps['rasterize']> => (svg, frame) => {
  scenes.push(xmlText(svg));
  return Promise.resolve({ source: document.createElement('canvas'), frame, close: () => undefined });
};

/** The image and the sound of a video made by fakes: the scenes and the sentences asked of the voice kept. */
function videoRuntime(scenes: string[], sentences: string[]): VideoRuntimeDeps {
  const muxer = (): VideoMuxer => ({ open: () => undefined, addSample: () => undefined, addAudioChunk: () => undefined, finalize: () => [new Uint8Array([1])] });
  const coder = <T,>(encode: (data: T) => void) => {
    let state: CodecState = 'unconfigured';
    return { get state() { return state; }, encodeQueueSize: 0, configure: () => { state = 'configured'; }, encode, flush: () => Promise.resolve(), close: () => { state = 'closed'; } };
  };
  return {
    probeEnv: { available: true, isConfigSupported: (config) => Promise.resolve(config.codec.startsWith('avc1')) }, readProject: () => Promise.resolve({ classification: 'internal' }),
    rasterize: keepScenes(scenes), createMuxer: muxer,
    createEncoder: (callbacks) => coder((frame: VideoFrame) => {
      const sample = frame as unknown as { timestampUs: number; durationUs: number };
      callbacks.output({ data: new Uint8Array([1]), isKeyFrame: true, timestampUs: sample.timestampUs, durationUs: sample.durationUs });
    }),
    encodeCanvasFrame: (encoder, _canvas, timestampUs, durationUs) => { encoder.encode({ timestampUs, durationUs } as unknown as VideoFrame); },
    speech: (_mapId, request) => { sentences.push(request.text); return Promise.resolve(new ArrayBuffer(48_000)); }, decodeSound: (wav) => Promise.resolve(new Float32Array(wav.byteLength).fill(0.5)),
    audioProbe: { available: true, isConfigSupported: (config) => Promise.resolve(config.codec === 'mp4a.40.2') },
    createAudioEncoder: (callbacks) => coder((data: AudioData) => { for (let at = 0; at < data.numberOfFrames; at += 1024) callbacks.output({ data: new Uint8Array([1]), timestampUs: 0, durationUs: null }); }),
    encodeSoundBlock: (encoder, samples) => { encoder.encode({ numberOfFrames: samples.length } as AudioData); }, videoVoices: () => Promise.resolve([]),
  };
}

/** An editor of the desktop mode on no screen, its map shown in Japanese. */
function editorAlone(): MapEditor {
  const editor = createMapEditor({
    desktop: true, comments: CANARY_COMMENTS, onlineVoices: () => Promise.resolve(true), notify: () => undefined,
    voices: { read: () => Promise.resolve([]), write: () => Promise.resolve([]), remove: () => Promise.resolve([]) },
  });
  editor.store.getState().show({ language: 'ja', origin: 'fr', locked: false });
  return editor;
}

describe('what tells a French map shown in Japanese step by step', LONG, () => {
  const SAID = ['STEP_COMMENT', 'FLOW_COMMENT', 'DOCUMENT', 'PAIN_POINT'] as const;

  it('the slides, their notes and their images', async () => {
    const written: string[] = [];
    installPen(written);
    for (const [key, name] of Object.entries(LOOK_TOKENS)) document.documentElement.style.setProperty(name, `#${TEST_LOOK[key as keyof typeof LOOK_TOKENS]}`);
    const files: Blob[] = [];
    const scenes: string[] = [];
    const deps: PptxRuntimeDeps = {
      readProject: () => Promise.resolve({ classification: 'internal' }), readMilestones: () => Promise.resolve(milestonesOf()), encodePng: () => Promise.resolve(ONE_PIXEL_PNG), save: (blob) => { files.push(blob); },
      rasterize: keepScenes(scenes),
    };
    render(<KeyboardProvider><EditorProvider editor={editorAlone()}><PptxExportDialog map={CANARY_MAP} deps={deps} onClose={() => undefined} /></EditorProvider></KeyboardProvider>);
    await waitFor(() => { expect(screen.getByTestId('export-pptx-confirm')).toBeEnabled(); }, { timeout: 20_000 });
    fireEvent.click(screen.getByTestId('export-pptx-confirm'));
    await waitFor(() => { expect(files).toHaveLength(1); }, { timeout: 60_000 });
    const runs = runsOf(readPptx(new Uint8Array(await (files[0] as Blob).arrayBuffer()))).map((run) => run.text).join('\n');
    expect(verdict(runs, ['MAP_NAME', 'STEP', ...SAID])).toEqual(CLEAN);
    expect(verdict(scenes.join('\n'), ['STEP', 'NOTE_MAP', 'NOTE_STEP', 'NOTE_FLOW'])).toEqual(CLEAN);
    expect(verdict(written.join('\n'), ['LANE'])).toEqual(CLEAN);
  });

  it('the video: its scenes, its texts, its subtitles, the sentences asked of its voice', async () => {
    const written: string[] = [];
    const scenes: string[] = [];
    const sentences: string[] = [];
    installPen(written);
    const files = await exportPresentationVideo({
      editor: editorAlone(), map: CANARY_MAP, settings: { resolution: '720p', speed: 1, stepMessages: true, flowMessages: true, fromStepId: null }, signal: new AbortController().signal,
      deps: videoRuntime(scenes, sentences), voice: { name: 'Haruka', others: { fr: 'Hortense' } },
    });
    saveVideoExportFiles(files);
    expect(downloads.files.map((file) => [file.name, file.content.size > 0])).toEqual([[files.videoFileName, true], [files.vttFileName, true]]);
    expect(verdict(await files.vttBlob.text(), SAID)).toEqual(CLEAN);
    expect(verdict(sentences.join('\n'), SAID)).toEqual(CLEAN);
    expect(verdict([files.videoFileName, files.vttFileName, ...written].join('\n'), ['MAP_NAME', 'LANE', 'DOCUMENT'])).toEqual(CLEAN);
    expect(verdict(scenes.join('\n'), ['STEP'])).toEqual(CLEAN);
  });

  it('the presentation on the screen: all it shows from its first step to its end, the rule opened, and what it says', async () => {
    const spoken = fakeSpeech({ voices: [{ name: 'Haruka', lang: 'ja-JP', localService: true }, { name: 'Hortense', lang: 'fr-FR', localService: true }] });
    const { editor, sent } = await shown({ kept: { 'app.presenterVoice': '1', 'app.presenterVoiceAsked': '1', 'app.presenterSubtitles': '1' } });
    const seen: string[] = [];
    const settle = () => act(async () => { for (let turn = 0; turn < 6; turn++) await Promise.resolve(); });
    const look = () => { for (const stage of screen.queryAllByTestId('presenter')) seen.push(allOf(stage)); };
    const press = async (name: string) => {
      act(() => { fireEvent.keyDown(window, { key: name }); });
      await settle();
      look();
    };
    await press('F5');
    await press(' ');
    for (let step = 0; step < 12; step++) {
      await press('PageDown');
      if (!editor.presenter.getState().player.playing) await press(' ');
    }
    for (let scene = 0; scene < 12; scene++) {
      act(() => { editor.presenter.setState({ player: { ...editor.presenter.getState().player, playing: false, scene, elapsed: 0 } }); });
      for (const pill of screen.queryAllByTestId('presenter-rule-pill-PRET-001')) fireEvent.click(pill);
      await settle();
      look();
    }
    expect(verdict(seen.join('\n'), ['MAP_NAME', 'STEP', 'LANE', ...SAID, 'RULE_TITLE', 'RULE_TEXT'])).toEqual(CLEAN);
    expect(verdict(spoken.map((sentence) => sentence.text).join('\n'), SAID)).toEqual(CLEAN);
    expect([...new Set(callsTo(sent, 'GET', `/api/projects/${PROJECT_ID}/rules`).map((call) => call.query.get('language')))]).toEqual(['ja']);
  });
});

/** The entries of the File menu whose output is read above. */
const READ_ABOVE = [
  'file.copy-image', 'file.pdf', 'file.png', 'file.svg', 'file.xlsx', 'file.md', 'file.bpmn', 'file.video', 'file.pptx', 'file.wall', 'file.project-pdf', 'file.improvement-sheet', 'file.report',
];
/** The entries that write the languages of the project side by side, for the application to read back: a text as it was entered belongs there. */
const EVERY_LANGUAGE = ['file.map_pmap', 'file.download', 'file.export', 'file.sharing_save', 'file.sharing_save_as'];
/** The entries that write nothing outside the application. */
const NOTHING_WRITTEN = [
  'file.open', 'file.insert', 'file.images', 'file.duplicate', 'file.target', 'file.milestones', 'file.rules', 'file.import', 'file.replace', 'file.summaries', 'file.comments',
  'file.sharing_open', 'file.sharing_reload', 'file.sharing_relink', 'file.sharing_unlink', 'file.properties',
];

describe('the outputs of the File menu', () => {
  it('are all read here, or carry every language, or are none', () => {
    expect(FILE_MENU.map((line) => line.id).sort()).toEqual([...READ_ABOVE, ...EVERY_LANGUAGE, ...NOTHING_WRITTEN].sort());
  });

  it.each([['map', `/api/maps/${MAP_ID}/pmap`], ['project', `/api/projects/${PROJECT_ID}/pmap`]] as const)('the .pmap of the %s carries both languages; its name alone is in Japanese, and it is not asked for the 3.5', async (scope, path) => {
    const { editor, sent } = await shown();
    act(() => { editor.floating.getState().open({ kind: 'pmap-copy', scope }); });
    await userEvent.click(await screen.findByTestId('pmap-copy-confirm'));
    const { name, content } = await saved();
    expect(verdict(name, ['MAP_NAME'])).toEqual(CLEAN);
    expect(faultsOf(await content.text())).not.toEqual([]);
    expect(callsTo(sent, 'GET', path).map((call) => call.query.get('compatible_35'))).toEqual([null]);
  });

  it('the package of the project is named in Japanese', async () => {
    const { editor } = await shown();
    act(() => { editor.floating.getState().open({ kind: 'export-package' }); });
    await userEvent.click(await screen.findByTestId('export-package-confirm'));
    expect(verdict((await saved()).name, ['MAP_NAME'])).toEqual(CLEAN);
  });

  it('the shared file is suggested under its name in Japanese', async () => {
    const suggested: string[] = [];
    vi.stubGlobal('showSaveFilePicker', (options: { readonly suggestedName: string }) => {
      suggested.push(options.suggestedName);
      return Promise.reject(new DOMException('', 'AbortError'));
    });
    const { editor } = await shown();
    const context = contextOf(editor, null);
    if (context === null) throw new Error('No map.');
    await act(async () => { MAP_COMMANDS.find((command) => command.id === 'file.sharing_save_as')?.run(context); await Promise.resolve(); });
    await waitFor(() => { expect(suggested).toHaveLength(1); });
    expect(verdict(suggested.join('\n'), ['MAP_NAME'])).toEqual(CLEAN);
  });
});

describe('the reading of what leaves', () => {
  it('finds a field cut short beside a field left whole', () => {
    expect(faultsOf('ORIG_FR_PROJECT_NAME, ORIG_FR_PROJ')).toEqual(['ORIG_FR_PROJECT_NAME', 'ORIG_FR_']);
    expect(faultsOf('ORIG_FR_PROJECT_NAME')).toEqual(['ORIG_FR_PROJECT_NAME']);
    expect(faultsOf('TRAD_JA_PROJECT_NAME')).toEqual([]);
  });
});

/** The files that give away a content in one language: each output is read above. */
const CANARY_TESTED_OUTPUT_SINKS = [
  'features/map/bpmn/export/exportBpmn.ts', 'features/map/pptx/pptxExporter.ts', 'features/map/state/actions/copyImage.ts', 'features/map/state/actions/exports.ts',
  'features/map/state/actions/improvementSheet.ts', 'features/map/state/actions/projectPdf.ts', 'features/map/state/actions/raci.ts', 'features/map/video/videoExporter.ts',
];
/** The files that give away every language side by side, their name alone in the language shown. */
const MULTILINGUAL_TRANSPORT_SINKS = [
  'features/map/state/actions/files.ts', 'features/project/files/pmapCopy.ts', 'features/project/package/ExportPackageDialog.tsx', 'features/project/sharing/save.ts', 'features/translations/useWorkbook.ts',
];
/** The files that give away nothing the project translates: a code, a prompt, an answer of a model, a list of faults, the subject of a mail. */
const INVARIANT_OR_RAW_INPUT_SINKS = [
  'features/assistant/panel/Composer.tsx', 'features/assistant/panel/ReplyParts.tsx', 'features/assistant/panel/ReportLink.tsx', 'features/assistant/panel/TurnCards.tsx', 'features/assistant/panel/assistantStore.ts',
  'features/map/state/actions/paste.ts', 'features/map/state/commands/menuCommands.ts', 'features/project/files/CaptureParts.tsx', 'features/rules/RuleFaults.tsx', 'features/translations/translationByPaste.ts',
];
/**
 * How many ways out each of these files has, its import counted: a file named here is not let off whole. One more way out
 * in it, which could give a text the project translates, fails the count and is read before the number is raised.
 */
const INVARIANT_WAYS_OUT: Record<string, number> = {
  'features/assistant/panel/Composer.tsx': 2, 'features/assistant/panel/ReplyParts.tsx': 2, 'features/assistant/panel/ReportLink.tsx': 1, 'features/assistant/panel/TurnCards.tsx': 3,
  'features/assistant/panel/assistantStore.ts': 1, 'features/map/state/actions/paste.ts': 2, 'features/map/state/commands/menuCommands.ts': 1, 'features/project/files/CaptureParts.tsx': 2,
  'features/rules/RuleFaults.tsx': 2, 'features/translations/translationByPaste.ts': 2,
};
/** What the copy of a block writes to the clipboard of the system: the codes of its steps, the same in every language, and no text of the map. */
const BLOCK_COPIED = /\bcopyText\(map\.steps\.filter\(\(step\) => stepIds\.includes\(step\.id\)\)\.map\(\(step\) => step\.code\)\.join\('\\n'\)\)/;
/** The file that copies the path of a document, or its name as the sheet shows it when it has none (read by `location.test.tsx`). */
const DOCUMENT_SINK = ['features/sheet/documents/DocumentLocationButtons.tsx'];
/** What writes to the browser for the files above: the download, the clipboard, the files of the disk and the types of these. */
const ADAPTERS = ['shared/download.ts', 'shared/ui/clipboard.ts', 'features/project/sharing/fileAccess.ts', 'features/project/sharing/fileSystemAccess.d.ts', 'features/project/sharing/model.ts'];

/** A content given to the browser to save, to copy, to print or to send: a call, or a function taken from its adapter, which a file may hand over without calling it. */
const SINK_SOURCE = [
  /\b(?:download|pickToSave|copyImage|copyText)\s*\(/, /navigator\.clipboard\.write(?:Text)?\b/, /\bnew\s+ClipboardItem\b/, /\bwindow\.print\b/, /\.download\s*=/, /\sdownload=/, /\bshowSaveFilePicker\b/,
  /\bexecCommand\s*\(\s*['"]copy['"]/, /\bmailto:/, /\b(?:import|export)\s*\{[^}]*\b(?:download|copyImage|copyText)\b[^}]*\}\s*from\s*'[^']*(?:download|clipboard)\.ts'/,
].map((one) => one.source).join('|');
const SINK = new RegExp(SINK_SOURCE);
/** The ways out of a text, one by one. */
const waysOut = (text: string) => [...text.matchAll(new RegExp(SINK_SOURCE, 'g'))].length;

/** The commands out of the File menu that show or copy the project as a whole: read above, « Present from this step » with the presenter it opens. */
const VIEWS_READ_ABOVE = ['present', 'present.from', 'bpmn', 'matrix', 'selection.copy-image', 'pane.copy-image'];
/** The commands that change or show the map in the page, and the code of a step, the same in every language. */
const WITHIN_THE_PAGE = [
  'level.up', 'branch', 'link', 'command', 'codes', 'pictos', 'raci', 'stream', 'analysis', 'ribbon', 'ime-typing', 'undo', 'undo.keys', 'redo', 'redo.keys', 'cut', 'copy', 'paste', 'paste.keys', 'duplicate',
  'detail', 'group', 'ungroup', 'align', 'selectAll', 'delete', 'rename', 'escape', 'step.open', 'step.sheet', 'step.raci', 'step.insert-before', 'step.insert-after', 'step.detail', 'step.dissolve',
  'step.delete-detail', 'step.replace-detail', 'paste.before', 'paste.after', 'step.copy-code', 'step.delete', 'selection.group', 'selection.route.auto', 'selection.delete', 'paste.here', 'pane.insert-pmap',
  'flow.label', 'flow.insert-pmap', 'flow.reverse', 'flow.reconnect.source', 'flow.reconnect.target', 'flow.delete', 'flow.route.auto', 'lane.rename', 'lane.delete', 'step.volume', 'flow.share', 'lane.headcount',
  'step.translate', 'flow.translate', 'lane.translate', 'note.add', 'note.edit', 'note.translate', 'note.check', 'note.file', 'note.reanchor', 'note.earlier', 'note.later', 'note.delete', 'step.check',
  'flow.check', 'lane.check', 'notes', 'documents', 'image.associate', 'assistant', 'fit', 'help.keys', 'find', 'plan', 'photo.detail',
];
/** The choices of one value among several: a shape, a tool, a side, a colour, an arrow key. */
const CHOICE = /^(?:shape|tool|move|step\.type|step\.value|flow\.from|flow\.to|lane\.type|lane\.colour|lane\.row)\.[A-Za-z_]+$/;

describe('the ways out of the page, the File menu aside', () => {
  const source = join(import.meta.dirname, '..');

  it('every file that gives a content away is named here, with what it gives', () => {
    const files = readdirSync(source, { recursive: true, encoding: 'utf8' }).map((file) => file.split(sep).join('/'))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.startsWith('test/') && !ADAPTERS.includes(file));
    expect(files.length).toBeGreaterThan(500);
    const giving = files.filter((file) => SINK.test(readFileSync(join(source, file), 'utf8')));
    expect(giving.sort()).toEqual([...CANARY_TESTED_OUTPUT_SINKS, ...MULTILINGUAL_TRANSPORT_SINKS, ...INVARIANT_OR_RAW_INPUT_SINKS, ...DOCUMENT_SINK].sort());
  });

  it('a file that gives nothing the project translates is read way out by way out, never let off whole', () => {
    expect(Object.keys(INVARIANT_WAYS_OUT).sort()).toEqual([...INVARIANT_OR_RAW_INPUT_SINKS].sort());
    const read = (file: string) => readFileSync(join(source, file), 'utf8');
    expect(Object.fromEntries(INVARIANT_OR_RAW_INPUT_SINKS.map((file) => [file, waysOut(read(file))]))).toEqual(INVARIANT_WAYS_OUT);
    // The copy of a block: its one call writes the codes of the steps, and a label beside them would be a second way out.
    const paste = read('features/map/state/actions/paste.ts');
    expect(BLOCK_COPIED.test(paste)).toBe(true);
    expect(waysOut(`${paste}\nvoid copyText(map.steps.map((step) => step.label).join(' '));`)).toBe(waysOut(paste) + 1);
    expect(BLOCK_COPIED.test("void copyText(map.steps.filter((step) => stepIds.includes(step.id)).map((step) => step.label).join('\\n'))")).toBe(false);
  });

  it.each([
    ['download(blob, name);', true], ['await copyText(text)', true], ["import { download, exportFileName } from '../shared/download.ts';", true], ['void navigator.clipboard.writeText(text)', true],
    ['window.print();', true], ['<a href={url} download={name}>', true], ['link.download = name;', true], ["import { exportFileName } from '../shared/download.ts';", false], ['downloads.push(file)', false],
    ['await navigator.clipboard.readText()', false],
  ])('a way out is told from what is none: %s', (text, found) => {
    expect(SINK.test(text)).toBe(found);
  });

  it('every command out of the File menu is read here, or stays in the page', () => {
    const inFile = new Set(FILE_MENU.map((line) => line.id));
    const others = MAP_COMMANDS.map((command) => command.id).filter((id) => !inFile.has(id) && !CHOICE.test(id));
    expect(others.sort()).toEqual([...VIEWS_READ_ABOVE, ...WITHIN_THE_PAGE].sort());
  });
});
