// videoStageCanvas.test.ts
// The canvas of a presentation video drawn on a spy canvas (B2, decision 147): a French scene draws the same texts at the same places as before the lot; the subtitles, the lane names, the title box and the label of the documents follow their text; the canvas carries the language of the text it draws.

import { isWide } from '../../../shared/text/lineBreak.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { flowOf, laneOf, mapOf, sampleMap, stepOf, streamOf } from '../../../test/maps.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { laneLines } from '../presenter/model/laneLines.ts';
import { estimateMeasure } from '../model/textSize.ts';
import { shownTexts } from '../state/shownTexts.ts';
import { drawClassificationBadge, drawVideoFrame, readVideoPalette, type RasterizedScene, type StageFrameOptions } from './videoStageCanvas.ts';
import { buildVideoTimeline, frameStateAt, type VideoFrameState, type VideoTimeline } from './videoTimeline.ts';
import { VIDEO_FPS } from './videoTypes.ts';
import type { CommentLine } from '../presenter/model/script.ts';

/** A text drawn: what, where, in which font, in which language, held in which width. */
interface Drawn {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number | undefined;
  readonly font: string;
  readonly lang: string;
}

/** A box drawn by the rounded rectangle of the canvas. */
interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Spy {
  readonly ctx: CanvasRenderingContext2D;
  readonly drawn: Drawn[];
  readonly boxes: Box[];
  readonly settings: { readonly textRendering: string[] };
}

type Arc = readonly [number, number];

const STYLE_KEYS = ['font', 'lang', 'textRendering', 'textAlign', 'textBaseline'] as const;

/** A canvas that draws nothing and keeps what it is asked to: texts, rounded boxes; its widths are one em for a wide character and half an em for the others. */
function spyCanvas(): Spy {
  const drawn: Drawn[] = [];
  const boxes: Box[] = [];
  const settings = { textRendering: [] as string[] };
  const style: Record<string, string> = { font: '10px sans-serif', lang: 'inherit', textRendering: 'auto', textAlign: 'start', textBaseline: 'alphabetic' };
  const saved: Record<string, string>[] = [];
  let arcs: Arc[] = [];
  const methods: Record<string, (...args: number[]) => unknown> = {
    arcTo: (x1 = 0, y1 = 0) => arcs.push([x1, y1]),
    beginPath: () => { arcs = []; },
    closePath: () => {
      const [right, bottom, , left] = arcs;
      if (arcs.length === 4 && right !== undefined && bottom !== undefined && left !== undefined) {
        boxes.push({ x: left[0], y: left[1], width: right[0] - left[0], height: bottom[1] - right[1] });
      }
    },
  };
  const target = {
    save: () => { saved.push({ ...style }); },
    restore: () => { Object.assign(style, saved.pop() ?? {}); },
    measureText: (text: string) => {
      const size = Number(/(\d+(?:\.\d+)?)px/u.exec(style.font ?? '')?.[1] ?? 10);
      return { width: Array.from(text).reduce((sum, character) => sum + (isWide(character) ? size : size / 2), 0) };
    },
    fillText: (text: string, x: number, y: number, width?: number) => {
      drawn.push({ text, x, y, width, font: style.font ?? '', lang: style.lang ?? '' });
    },
  };
  const ctx = new Proxy(target, {
    get: (self, key: string) => {
      if (key in self) return self[key as keyof typeof self];
      if ((STYLE_KEYS as readonly string[]).includes(key)) return style[key];
      return methods[key] ?? (() => undefined);
    },
    set: (_self, key: string, value: unknown) => {
      if (key === 'textRendering') settings.textRendering.push(String(value));
      style[key] = String(value);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, drawn, boxes, settings };
}

const SCENE: RasterizedScene = { source: {} as CanvasImageSource, frame: { originX: 0, originY: 0, width: 100, height: 100 }, close: () => undefined };

const SHOWN = { resolution: '1080p', speed: 1, stepMessages: true, flowMessages: true } as const;

async function timelineOf(map: ReturnType<typeof mapOf>, language: string, comments: Readonly<Record<string, readonly CommentLine[]>> = {}): Promise<VideoTimeline> {
  const t = await shownTexts(language);
  return buildVideoTimeline({ map, layout: layoutMap(map, language, estimateMeasure), language, t, settings: SHOWN, comments });
}

interface DrawOptions {
  readonly spy?: Spy;
  readonly state?: Partial<VideoFrameState>;
  readonly classification?: string;
}

/** What a frame of a timeline draws, a little after the start of a scene; the state of the frame may be overridden. */
function drawScene(timeline: VideoTimeline, sceneIndex: number, options: DrawOptions = {}): Spy {
  const spy = options.spy ?? spyCanvas();
  const plan = timeline.scenes[sceneIndex];
  if (plan === undefined) throw new Error('No such scene.');
  const state = { ...frameStateAt(timeline, Math.ceil(((plan.startMs + Math.min(200, plan.realDurationMs / 2)) / 1000) * VIDEO_FPS)), ...options.state };
  drawVideoFrame(spy.ctx, timeline, state, SCENE, readVideoPalette(), options.classification ?? 'Interne');
  return spy;
}

const LINE = 18;
/** The width the lines of a subtitle may take on a 1080p stage, in pixels: the box less its margins. */
const SUBTITLE_ROOM = 876;
/** The signs a line of a subtitle never starts with, in the texts of these essays. */
const NOT_FIRST = ['。', '、', '，', '．', '」', '』', '）', '！', '？', 'ー'];
const JAPANESE_LANE = 'お客様からのお問い合わせ内容の確認と一次回答を担当する部署の窓口業務';
const CHINESE_LANE = '客户确认';

/** A map in Japanese: a lane with a long name, a lane with a short one and one in Chinese, the flow of the first step carrying documents, the title given. */
function japaneseMap(title = '受付', documents: readonly string[] = ['見積書']) {
  return mapOf({
    name: title,
    source_language: 'ja',
    breadcrumb: [{ map_id: 'm1', name: title, source_language: 'ja', translations: {} }],
    lanes: [
      laneOf('l1', 0, { name: JAPANESE_LANE, source_language: 'ja' }),
      laneOf('l2', 1, { name: '確認', source_language: 'ja' }),
      laneOf('l3', 2, { name: CHINESE_LANE, source_language: 'zh' }),
    ],
    steps: [
      stepOf('s1', 'l1', 0, { type: 'start', label: '受付', source_language: 'ja' }),
      stepOf('s2', 'l2', 1, { label: '確認', source_language: 'ja' }),
      stepOf('s3', 'l3', 2, { type: 'end', label: '完了', source_language: 'ja' }),
    ],
    flows: [flowOf('f1', 's1', 's2', { documents: [...documents] }), flowOf('f2', 's2', 's3')],
  });
}

/** The smallest difference of width between two lines of a text the signs allow, by the widths of the spy (a full-width character, 26 px). */
function bestImbalance(text: string): number {
  const characters = Array.from(text);
  let best = Number.POSITIVE_INFINITY;
  for (let at = 1; at < characters.length; at += 1) {
    if (NOT_FIRST.includes(characters[at] ?? '')) continue;
    const first = 26 * at;
    const second = 26 * (characters.length - at);
    if (first <= SUBTITLE_ROOM && second <= SUBTITLE_ROOM) best = Math.min(best, Math.abs(first - second));
  }
  return best;
}

const FRENCH_COMMENTS: Readonly<Record<string, readonly CommentLine[]>> = {
  s2: [{ text: 'Le conseiller vérifie la demande, puis contrôle les pièces jointes avant de la valider dans le système.', language: 'fr', source: 'manual', version: 1 }],
};

const withStream = () => sampleMap({
  value_stream: streamOf({
    steps: {
      s2: {
        step_id: 's2', throughput: 10, entry: null, entry_volume: null, inflows: [], opened_by: null, executions: 1, basis: 'per_case', work_minutes: 25, work_origin: 'sheet',
        lead_hours: 4, lead_origin: 'sheet', expected_lead_hours: 4, work_per_case_minutes: 25, charge_hours: 4, fte: 0.1, human: true, from_draft: false,
      },
    },
  }),
});

const round = (value: number): number => Math.round(value * 100) / 100;
const line = (item: Drawn): string => `${item.text} @${String(round(item.x))},${String(round(item.y))} w${String(item.width === undefined ? '-' : round(item.width))} ${item.font}`;

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

const boxLine = (box: Box): string => `box ${String(round(box.x))},${String(round(box.y))} ${String(round(box.width))}x${String(round(box.height))}`;

const FONT = '"Inter Variable", system-ui, sans-serif';

/** What the code before the lot drew for the French scene, frame by frame: the texts, with their places, fonts and widths, and the boxes. */
const FRENCH_SCENE: Readonly<Record<number, readonly string[]>> = {
  0: [
    `Commercial @16,418 w154 600 15px ${FONT}`,
    `Comptabilité @16,538 w154 600 15px ${FONT}`,
    `Visites @34,37 w56 600 16px ${FONT}`,
    `Interne @1865.25,35 w53.5 600 13px ${FONT}`,
    `Le parcours compte 4 étapes. @960,927 w380 500 26px ${FONT}`,
    `box 18,18 88x38`,
    `box 1828.5,18 73.5x34`,
    `box 1702,872 200x112`,
    `box 756,898 408x58`,
  ],
  3: [
    `Commercial @16,478 w154 600 17px ${FONT}`,
    `Comptabilité @16,628 w154 600 15px ${FONT}`,
    `Visites @34,37 w56 600 16px ${FONT}`,
    `TRAVAIL @831,26 w116 600 12px ${FONT}`,
    `6 @831,44 w- 600 25px ${FONT}`,
    `min @847.5,52 w101.5 500 14px ${FONT}`,
    `DÉLAI @981,26 w116 600 12px ${FONT}`,
    `58 @981,44 w- 600 25px ${FONT}`,
    `min @1010,52 w89 500 14px ${FONT}`,
    `Interne @1865.25,35 w53.5 600 13px ${FONT}`,
    `Le conseiller vérifie la demande, puis @960,893 w523 500 26px ${FONT}`,
    `contrôle les pièces jointes avant de la @960,927 w523 500 26px ${FONT}`,
    `box 18,18 88x38`,
    `box 815,18 140x60`,
    `box 965,18 140x60`,
    `box 1828.5,18 73.5x34`,
    `box 1702,872 200x112`,
    `box 684.5,864 551x92`,
  ],
  4: [
    `Bon de commande · Devis @421.48,29 w- 500 12.5px ${FONT}`,
    `Commercial @16,478 w154 600 17px ${FONT}`,
    `Comptabilité @16,628 w154 600 15px ${FONT}`,
    `Visites @34,37 w56 600 16px ${FONT}`,
    `TRAVAIL @831,26 w116 600 12px ${FONT}`,
    `25 @831,44 w- 600 25px ${FONT}`,
    `min @860,52 w89 500 14px ${FONT}`,
    `DÉLAI @981,26 w116 600 12px ${FONT}`,
    `4 @981,44 w- 600 25px ${FONT}`,
    `h @997.5,52 w101.5 500 14px ${FONT}`,
    `Interne @1865.25,35 w53.5 600 13px ${FONT}`,
    `box 337.61,16 167.75x26`,
    `box 18,18 88x38`,
    `box 815,18 140x60`,
    `box 965,18 140x60`,
    `box 1828.5,18 73.5x34`,
    `box 1702,872 200x112`,
  ],
  5: [
    `1 @665,103.31 w- 700 14px ${FONT}`,
    `2 @497.77,113.83 w- 700 14px ${FONT}`,
    `Commercial @16,478 w154 600 17px ${FONT}`,
    `Comptabilité @16,628 w154 600 15px ${FONT}`,
    `Visites @34,37 w56 600 16px ${FONT}`,
    `TRAVAIL @831,26 w116 600 12px ${FONT}`,
    `25 @831,44 w- 600 25px ${FONT}`,
    `min @860,52 w89 500 14px ${FONT}`,
    `DÉLAI @981,26 w116 600 12px ${FONT}`,
    `4 @981,44 w- 600 25px ${FONT}`,
    `h @997.5,52 w101.5 500 14px ${FONT}`,
    `Interne @1865.25,35 w53.5 600 13px ${FONT}`,
    `Le récit suit « non ». @960,927 w302 500 26px ${FONT}`,
    `box 18,18 88x38`,
    `box 815,18 140x60`,
    `box 965,18 140x60`,
    `box 1828.5,18 73.5x34`,
    `box 1702,872 200x112`,
    `box 795,898 330x58`,
  ],
  10: [
    `Commercial @16,470.16 w154 600 15px ${FONT}`,
    `Comptabilité @16,616.69 w154 600 15px ${FONT}`,
    `Visites @34,37 w56 600 16px ${FONT}`,
    `TRAVAIL @831,26 w116 600 12px ${FONT}`,
    `25 @831,44 w- 600 25px ${FONT}`,
    `min @860,52 w89 500 14px ${FONT}`,
    `DÉLAI @981,26 w116 600 12px ${FONT}`,
    `4 @981,44 w- 600 25px ${FONT}`,
    `h @997.5,52 w101.5 500 14px ${FONT}`,
    `Interne @1865.25,35 w53.5 600 13px ${FONT}`,
    `Fin du parcours. @960,927 w224 500 26px ${FONT}`,
    `box 18,18 88x38`,
    `box 815,18 140x60`,
    `box 965,18 140x60`,
    `box 1828.5,18 73.5x34`,
    `box 1702,872 200x112`,
    `box 834,898 252x58`,
  ],
};

describe('a French scene on the canvas of a video', () => {
  it('a French scene draws the same texts at the same places', async () => {
    const timeline = await timelineOf(withStream(), 'fr', FRENCH_COMMENTS);
    for (const [index, expected] of Object.entries(FRENCH_SCENE)) {
      const spy = drawScene(timeline, Number(index));
      expect([index, [...spy.drawn.map(line), ...spy.boxes.map(boxLine)]]).toEqual([index, expected]);
    }
  });
});

describe('the subtitles of a video', () => {
  it('subtitles fall on two balanced lines', async () => {
    const wide = (await timelineOf(japaneseMap(), 'ja'));
    const sentences = [
      'ご注文を受け付けました。担当者が内容を確認し、問題がなければ出荷の準備に進みます。',
      '请求已经收到。负责人检查内容，如果没有问题，就开始准备发货，并通知客户。',
    ];
    for (const sentence of sentences) {
      const spy = drawScene(wide, 0, { state: { subtitle: sentence } });
      const shown = spy.drawn.filter((item) => item.font.startsWith('500 26px')).map((item) => item.text);
      expect(shown).toHaveLength(2);
      expect(shown.join('')).toBe(sentence);
      const widths = shown.map((item) => 26 * Array.from(item).length);
      expect(widths.every((width) => width <= SUBTITLE_ROOM)).toBe(true);
      expect(Math.abs((widths[0] ?? 0) - (widths[1] ?? 0))).toBe(bestImbalance(sentence));
      expect(NOT_FIRST.includes(Array.from(shown[1] ?? '')[0] ?? '')).toBe(false);
    }
  });

});

describe('the lane names of a video', () => {
  it('a lane name takes up to three lines by its height, as the presentation does', async () => {
    const timeline = await timelineOf(japaneseMap(), 'ja');
    const band = timeline.layout.lanes[0];
    if (band === undefined) throw new Error('No lane.');
    const at = (lines: number) => drawScene(timeline, 0, { state: { view: { x: 0, y: 0, zoom: (LINE * lines + 1) / band.height } } }).drawn.filter((item) => item.x === 16 && item.text !== '確認' && item.text !== CHINESE_LANE);
    for (const lines of [3, 2, 1]) {
      const drawn = at(lines);
      expect(drawn).toHaveLength(lines);
      expect(laneLines(LINE * lines + 1, false)).toBe(lines);
      const centre = (band.top * (LINE * lines + 1)) / band.height + (LINE * lines + 1) / 2;
      expect(drawn.map((item) => item.y)).toEqual(Array.from({ length: lines }, (_, index) => centre + (index - (lines - 1) / 2) * LINE));
      expect(drawn.every((item) => 15 * Array.from(item.text).length <= 154 && item.width === 154)).toBe(true);
      expect(drawn.map((item) => item.text).join('').replace('…', '')).toBe(JAPANESE_LANE.slice(0, drawn.map((item) => item.text).join('').replace('…', '').length));
      expect(drawn.at(-1)?.text.endsWith('…')).toBe(true);
    }
    expect(at(0)).toEqual([]);
    const short = drawScene(timeline, 0).drawn.filter((item) => item.text === '確認');
    expect(short).toHaveLength(1);
  });

});

describe('the title of a video', () => {
  it('the title box takes the height of its text', async () => {
    const line = 20;
    const heights = async (title: string) => {
      const timeline = await timelineOf(japaneseMap(title), 'ja');
      const spy = drawScene(timeline, 0);
      const shown = spy.drawn.filter((item) => item.font.startsWith('600 16px'));
      const box = spy.boxes.find((candidate) => candidate.x === 18 && candidate.y === 18);
      return { shown, box };
    };
    const one = await heights('受付内容の確認');
    expect([one.shown.length, one.box?.height]).toEqual([1, 38]);
    const two = await heights('受付内容の確認'.repeat(9));
    expect([two.shown.length, two.box?.height]).toEqual([2, 18 + 2 * line]);
    expect(two.shown.map((item) => item.text).join('')).toBe('受付内容の確認'.repeat(9));
    expect(two.shown.map((item) => item.y)).toEqual([37, 37 + line]);
    const long = await heights('受付内容の確認'.repeat(20));
    expect([long.shown.length, long.box?.height]).toEqual([2, 18 + 2 * line]);
    expect(long.shown.at(-1)?.text.endsWith('…')).toBe(true);
    expect((long.box?.width ?? 0) <= 730).toBe(true);
  });

});

describe('the documents of a video', () => {
  it('the label of the documents is bounded', async () => {
    const long = await timelineOf(japaneseMap('受付', ['見積書の控えと注文書の写し', '納品書と請求書の確認用の書類一式', '検査成績書と出荷証明書の原本']), 'ja');
    const spy = drawScene(long, 2);
    const label = spy.drawn.find((item) => item.font.startsWith('500 12.5px'));
    expect(label?.text.endsWith('…')).toBe(true);
    const box = spy.boxes.find((candidate) => candidate.height === 26);
    expect(box).toBeDefined();
    expect((box?.width ?? 0) <= 360).toBe(true);
    expect(label?.text.length).toBeLessThan(40);
  });

});

describe('the language of a video', () => {
  it('the canvas carries the language of the text it draws', async () => {
    const spy = spyCanvas();
    const japanese = await timelineOf(japaneseMap(), 'ja');
    drawScene(japanese, 0, { spy });
    const languages = new Map(spy.drawn.map((item) => [item.text, item.lang]));
    expect(languages.get('確認')).toBe('ja');
    expect(languages.get(CHINESE_LANE)).toBe('zh');
    expect(spy.drawn.filter((item) => item.text !== CHINESE_LANE).every((item) => item.lang === 'ja')).toBe(true);
    expect(spy.settings.textRendering.every((value) => value === 'optimizeLegibility')).toBe(true);
    expect(spy.settings.textRendering).not.toHaveLength(0);
    const french = await timelineOf(withStream(), 'fr', FRENCH_COMMENTS);
    const before = spy.drawn.length;
    drawScene(french, 3, { spy });
    expect(spy.drawn.slice(before).every((item) => item.lang === 'fr')).toBe(true);
  });
});

describe('the language of a title of several levels', () => {
  const titled = (levels: readonly [string, string, Record<string, string>][]) => ({
    ...japaneseMap(), breadcrumb: levels.map(([name, source_language, translations], index) => ({ map_id: `m${String(index)}`, name, source_language, translations })),
  });
  const titleOf = async (map: ReturnType<typeof japaneseMap>) => drawScene(await timelineOf(map, 'fr'), 0).drawn.find((item) => item.font.startsWith('600 16px'));

  it('a title of two levels declares one language, that of the current level, even when its parent stayed in another one', async () => {
    // The first level is the name of the process, which the title leaves out. The parent is left in Japanese, the current level is translated into French: one text, French (limit: the parent is drawn in French forms).
    const translated = await titleOf(titled([['Process', 'fr', {}], ['営業', 'ja', {}], ['受付', 'ja', { fr: 'Accueil' }]]));
    expect([translated?.text, translated?.lang]).toEqual(['営業 › Accueil', 'fr']);
    // The parent is translated, the current level is left in Japanese: one text, Japanese.
    const origin = await titleOf(titled([['Process', 'fr', {}], ['Guichet', 'fr', {}], ['受付', 'ja', {}]]));
    expect([origin?.text, origin?.lang]).toEqual(['Guichet › 受付', 'ja']);
  });

  it('a current level of an empty or blank language is drawn in the language of the video', async () => {
    for (const language of ['', '  ']) expect((await titleOf(titled([['Process', 'fr', {}], ['受付', language, {}]])))?.lang).toBe('fr');
  });
});

describe('the language of the title and of the documents of a video', () => {
  it('the title shown in its language of origin carries it, the translated one the language of the video', async () => {
    const origin = drawScene(await timelineOf(japaneseMap(), 'fr'), 0);
    expect(origin.drawn.find((item) => item.text === '受付')?.lang).toBe('ja');
    const translated = japaneseMap();
    const named = { ...translated, breadcrumb: [{ map_id: 'm1', name: '受付', source_language: 'ja', translations: { fr: 'Accueil' } }] };
    expect(drawScene(await timelineOf(named, 'fr'), 0).drawn.find((item) => item.text === 'Accueil')?.lang).toBe('fr');
  });

  it('a document label carries the language of the map, where the document was typed', async () => {
    const spy = drawScene(await timelineOf(japaneseMap(), 'fr'), 2);
    expect(spy.drawn.find((item) => item.font.startsWith('500 12.5px'))?.lang).toBe('ja');
    const french = drawScene(await timelineOf(sampleMap(), 'fr'), 4);
    expect(french.drawn.find((item) => item.font.startsWith('500 12.5px'))?.lang).toBe('fr');
  });

  /** The map with the markers of the documents of its first step: the languages the view gives them. */
  const withMarkers = (map: ReturnType<typeof japaneseMap>, languages: readonly (readonly [string, string | null])[]): ReturnType<typeof japaneseMap> => ({
    ...map,
    steps: map.steps.map((step, index) => (index === 0
      ? { ...step, markers: { documents: languages.map(([name, language]) => ({ document_id: name, name, direction: 'output' as const, medium: null, language })), pain_points: [] } }
      : step)),
  });
  const labelLanguage = async (map: ReturnType<typeof japaneseMap>, video = 'fr') => drawScene(await timelineOf(map, video), 2).drawn.find((item) => item.font.startsWith('500 12.5px'))?.lang;

  it('the label of the documents takes the language of a marker that differs from the map', async () => {
    // A map in Japanese whose document was typed in Chinese, shown in a video in French: the label is Chinese, not that of the map.
    expect(await labelLanguage(withMarkers(japaneseMap(), [['見積書', 'zh']]))).toBe('zh');
    // The marker says the language of the map, or nothing usable, or names another document: the language of the map.
    expect(await labelLanguage(withMarkers(japaneseMap(), [['見積書', 'ja']]))).toBe('ja');
    expect(await labelLanguage(withMarkers(japaneseMap(), [['見積書', null]]))).toBe('ja');
    expect(await labelLanguage(withMarkers(japaneseMap(), [['見積書', '  ']]))).toBe('ja');
    expect(await labelLanguage(withMarkers(japaneseMap(), [['別の書類', 'zh']]))).toBe('ja');
  });

  it('a label that holds documents of two languages carries the language of the first, which is the limit of one language for one label', async () => {
    const two = withMarkers(japaneseMap('受付', ['見積書', 'Devis']), [['見積書', 'zh'], ['Devis', 'fr']]);
    expect(await labelLanguage(two)).toBe('zh');
  });

  it('the label of a French video of French documents declares French', async () => {
    const french = sampleMap();
    const marked = { ...french, steps: french.steps.map((step) => ({ ...step, markers: { documents: [{ document_id: 'd', name: 'Devis', direction: 'output' as const, medium: null, language: 'fr' }], pain_points: [] } })) };
    expect(drawScene(await timelineOf(marked, 'fr'), 4).drawn.find((item) => item.font.startsWith('500 12.5px'))?.lang).toBe('fr');
  });

  it('a flight without a document name opens no label', async () => {
    for (const documents of [[], [''], ['  ']]) {
      const spy = drawScene(await timelineOf(japaneseMap('受付', documents), 'ja'), 2);
      expect(spy.drawn.some((item) => item.font.startsWith('500 12.5px'))).toBe(false);
      expect(spy.boxes.some((box) => box.height === 26)).toBe(false);
    }
  });
});

describe('the documents of a flight of a Japanese video (task 2.22, reprise c)', () => {
  it('are joined by the Japanese middle dot without a space', async () => {
    const spy = drawScene(await timelineOf(japaneseMap('受付', ['見積書', '注文書']), 'ja'), 2);
    expect(spy.drawn.find((item) => item.font.startsWith('500 12.5px'))?.text).toBe('見積書・注文書');
  });
});

describe('the frame of a stop drawn for a slide (lot 10)', () => {
  /** What a frame draws with the options given, and how many rectangles it strokes (the view on the mini-map); none given, as the video calls it. */
  function frameOf(timeline: VideoTimeline, sceneIndex: number, frame?: StageFrameOptions): { readonly drawn: string[]; readonly stroked: number } {
    const spy = spyCanvas();
    let stroked = 0;
    const ctx = new Proxy(spy.ctx, {
      get: (self, key: string) => (key === 'strokeRect' ? () => { stroked += 1; } : Reflect.get(self, key) as unknown),
      set: (self, key: string, value: unknown) => Reflect.set(self, key, value),
    });
    const plan = timeline.scenes[sceneIndex];
    if (plan === undefined) throw new Error('No such scene.');
    const state = frameStateAt(timeline, Math.ceil(((plan.startMs + Math.min(200, plan.realDurationMs / 2)) / 1000) * VIDEO_FPS));
    if (frame === undefined) drawVideoFrame(ctx, timeline, state, SCENE, readVideoPalette(), 'Interne');
    else drawVideoFrame(ctx, timeline, state, SCENE, readVideoPalette(), 'Interne', frame);
    return { drawn: [...spy.drawn.map(line), ...spy.boxes.map(boxLine)], stroked };
  }
  const TITLE = [`Visites @34,37 w56 600 16px ${FONT}`, 'box 18,18 88x38'];
  const MINI_MAP = 'box 1702,872 200x112';

  it('draws the title box and the mini-map by default, as the video does', async () => {
    const timeline = await timelineOf(withStream(), 'fr', FRENCH_COMMENTS);
    for (const index of [0, 3, 10]) {
      const video = frameOf(timeline, index);
      expect([index, video.drawn, video.stroked]).toEqual([index, FRENCH_SCENE[index], 1]);
      expect(frameOf(timeline, index, {})).toEqual(video);
      expect(frameOf(timeline, index, { titleBox: true, miniMap: true })).toEqual(video);
    }
  });

  it('leaves the title box and the mini-map out when asked, the badge and the lane names kept', async () => {
    const timeline = await timelineOf(withStream(), 'fr', FRENCH_COMMENTS);
    for (const index of [0, 3, 10]) {
      const { drawn } = frameOf(timeline, index);
      expect(frameOf(timeline, index, { titleBox: false })).toEqual({ drawn: drawn.filter((item) => !TITLE.includes(item)), stroked: 1 });
      expect(frameOf(timeline, index, { miniMap: false })).toEqual({ drawn: drawn.filter((item) => item !== MINI_MAP), stroked: 0 });
      const bare = frameOf(timeline, index, { titleBox: false, miniMap: false });
      expect(bare).toEqual({ drawn: drawn.filter((item) => !TITLE.includes(item) && item !== MINI_MAP), stroked: 0 });
      expect(bare.drawn).toEqual(expect.arrayContaining([
        `Interne @1865.25,35 w53.5 600 13px ${FONT}`, 'box 1828.5,18 73.5x34', expect.stringMatching(/^Commercial @16,/), expect.stringMatching(/^Comptabilité @16,/),
      ]));
    }
  });

  it('draws the badge of the classification alone', async () => {
    const timeline = await timelineOf(withStream(), 'fr', FRENCH_COMMENTS);
    for (const classification of ['Classification : Confidentiel', '機密区分：社外秘', '密级：内部']) {
      const framed = drawScene(timeline, 3, { classification });
      const alone = spyCanvas();
      const box = drawClassificationBadge(alone.ctx, 1920, readVideoPalette(), classification);
      // The very drawing of the badge of a frame: its text at its place, in its font and its width, and its box.
      expect(alone.drawn.map(line)).toEqual(framed.drawn.filter((item) => item.text === classification).map(line));
      expect(alone.boxes.map(boxLine)).toEqual([boxLine(box)]);
      expect(framed.boxes.map(boxLine)).toContain(boxLine(box));
      // On a small canvas, the width of the badge and its margins: the badge in it, whole.
      const small = spyCanvas();
      const pill = drawClassificationBadge(small.ctx, box.width + 36, readVideoPalette(), classification);
      expect([pill.x, pill.y, pill.width, pill.height]).toEqual([18, 18, box.width, 34]);
      expect(small.drawn.map((item) => item.text)).toEqual([classification]);
    }
  });

  it('holds the badge of a long classification in 360 px, its text in the badge less its margins (r1)', async () => {
    const timeline = await timelineOf(withStream(), 'fr', FRENCH_COMMENTS);
    for (const classification of [`Classification : ${'Confidentiel, diffusion restreinte '.repeat(3)}`, `機密区分：${'社外秘、関係者限り'.repeat(4)}`, `密级：${'内部资料，限定范围'.repeat(4)}`]) {
      const alone = spyCanvas();
      const box = drawClassificationBadge(alone.ctx, 1920, readVideoPalette(), classification);
      expect([box.x, box.y, box.width, box.height]).toEqual([1920 - 18 - 360, 18, 360, 34]);
      expect(alone.drawn.map(line)).toEqual([`${classification} @1722,35 w340 600 13px ${FONT}`]);
      // The same in a frame of the video.
      expect(drawScene(timeline, 3, { classification }).drawn.filter((item) => item.text === classification).map(line)).toEqual(alone.drawn.map(line));
    }
  });
});

