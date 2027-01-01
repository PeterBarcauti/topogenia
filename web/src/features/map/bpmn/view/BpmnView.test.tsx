// BpmnView.test.tsx
// The map shown as a diagram BPMN 2.0 (ADR 106): its copy read for the view without any event, its steps drawn as forms of their kind, a step clicked opening its sheet read only, a detailed step diving into its detail with the view kept, opened where the map showed its steps and given back to it, the details switched off and kept by the browser, the names of the documents each in its place (R8), Alt+B back to the map, the .bpmn exported from its dialog.

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Schema } from '../../../../api/client.ts';
import { PMAP_FORMAT, type PmapDocument, type PmapStep } from '../../../../shared/pmap.ts';
import { captureDownloads } from '../../../../test/downloads.ts';
import { callsTo, fakeApi, type FakeRoutes } from '../../../../test/fakeApi.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../../test/editor.tsx';
import { MAP_ID, PROJECT_ID, sampleMap, stepOf } from '../../../../test/maps.ts';
import { estimateMeasure } from '../../model/textSize.ts';
import { createMapEditor } from '../../state/editor.ts';
import { tellView } from '../../state/viewHandover.ts';
import { bpmnView } from '../bpmnState.ts';

/** The copy the host gives for the sample map: its steps by their codes, a document of the second used by the third with a pain point. */
const copy: PmapDocument = {
  format: PMAP_FORMAT, version: '1.5', project: { code: 'VIS', name: 'Visites', language: 'fr' },
  map: {
    lanes: [{ id: 'VIS-C01', name: 'Commercial' }, { id: 'VIS-C02', name: 'Comptabilité', type: 'department' }],
    steps: [
      { id: 'VIS-E001', lane: 'VIS-C01', label: 'Demande reçue', type: 'start', column: 0 },
      { id: 'VIS-E002', lane: 'VIS-C01', label: 'Vérifier la demande', column: 1, sub_map: { lanes: [{ id: 'VIS-C09', name: 'Commercial' }], steps: [{ id: 'VIS-E009', lane: 'VIS-C09', label: 'Lire', column: 0 }] },
        sheet: { outputs: [{ id: 'VIS-E002-S1', name: 'Bon de commande' }] } },
      { id: 'VIS-E003', lane: 'VIS-C01', label: 'Conforme ?', type: 'decision', column: 2, sheet: { uses: [{ document: 'VIS-E002-S1', pain_point: 'Incomplet' }] } },
      { id: 'VIS-E004', lane: 'VIS-C02', label: 'Facture émise', type: 'end', column: 3 },
    ],
    flows: [{ source: 'VIS-E001', target: 'VIS-E002' }, { source: 'VIS-E002', target: 'VIS-E003' }, { source: 'VIS-E003', target: 'VIS-E004', label: 'oui' }, { source: 'VIS-E003', target: 'VIS-E002', label: 'non' }],
  },
};

const map = () => {
  const base = sampleMap();
  return { ...base, steps: base.steps.map((step) => (step.id === 's2' ? stepOf('s2', 'l1', 1, { label: 'Vérifier la demande', sub_map_id: 'm2', sub_map_empty: false }) : step)) };
};

function arrange(storage = memoryStorage(), given: PmapDocument = copy, routes: FakeRoutes = {}, shown: Schema<'MapView'> = map()) {
  const sent = fakeApi({
    ...routes,
    [`GET /api/maps/${MAP_ID}/pmap`]: { text: JSON.stringify(given) },
    'GET /api/steps/s2/sheet': { refused: 404, code: 'INTROUVABLE' },
    [`GET /api/projects/${PROJECT_ID}`]: { json: { classification: 'internal', members: [], sharing_group_label: null } },
  });
  const navigate = vi.fn();
  const editor = createMapEditor({ source: sourceOf(shown), storage, navigate });
  renderMapScreen({ mapId: MAP_ID, editor });
  return { sent, navigate, editor, storage };
}

/** The wait for the drawing: the first one loads the layout of the view cold, beyond a second when the whole suite runs. */
const DRAWN = { timeout: 5000 };

/** The move and the zoom of the canvas shown, as React Flow writes them. */
const viewportOf = (): string => document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform ?? '';

/**
 * The box of the name of a document drawn: each line centred on the x of its text, as wide as measured in the small font
 * of the view (the estimate, as in a page without canvas); its lines, and the whole name given on hover.
 */
function nameBox(group: HTMLElement): { left: number; right: number; lines: string[]; title: string } {
  const text = group.querySelector('text');
  const lines = [...(text?.querySelectorAll('tspan') ?? [])].map((line) => line.textContent);
  const x = Number(text?.getAttribute('x'));
  const half = Math.max(...lines.map((line) => estimateMeasure(line, { size: 11, weight: 400 }))) / 2;
  return { left: x - half, right: x + half, lines, title: group.querySelector('title')?.textContent ?? '' };
}

beforeEach(() => {
  tellView('none', 'map', () => null);
  bpmnView.setState({ open: true });
});

afterEach(() => {
  bpmnView.setState({ open: false });
});

describe('the view of a map in BPMN 2.0', () => {
  it('reads the copy of the map for the view, and draws each step as a form of its kind', async () => {
    const { sent } = arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    expect(screen.queryByTestId('map-canvas')).toBeNull();
    expect(callsTo(sent, 'GET', `/api/maps/${MAP_ID}/pmap`).map((call) => call.query.get('purpose'))).toEqual(['view']);
    expect(screen.getAllByTestId('bpmn-node').map((node) => node.getAttribute('data-kind'))).toEqual(['startEvent', 'subProcess', 'exclusiveGateway', 'endEvent']);
    expect(screen.getAllByTestId('bpmn-lane')).toHaveLength(2);
    expect(screen.getByTestId('bpmn-badge')).toHaveTextContent('BPMN 2.0 diagram · read only');
  });

  it('opens the sheet of a step clicked, or reached by Enter', async () => {
    const { editor } = arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    const step = screen.getAllByTestId('bpmn-node').find((node) => node.getAttribute('data-step') === 'VIS-E002');
    fireEvent.click(step as Element);
    expect(editor.store.getState().openSheet).toBe('s2');
    act(() => { editor.store.setState({ openSheet: null }); });
    fireEvent.keyDown(step as Element, { key: 'Enter' });
    expect(editor.store.getState().openSheet).toBe('s2');
  });

  it('dives into the detail of a detailed step by a double click, the view kept', async () => {
    const { navigate } = arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    fireEvent.doubleClick(screen.getAllByTestId('bpmn-node').find((node) => node.getAttribute('data-step') === 'VIS-E002') as Element);
    expect(navigate).toHaveBeenCalledWith(`/maps/m2`);
    expect(bpmnView.getState().open).toBe(true);
  });

  it('draws the documents and the note of an open pain point, and hides them when the details are switched off, the choice kept', async () => {
    const { storage } = arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    // The document drawn once, near the step that makes it: the decision that uses it is a gateway, which reads no data in BPMN;
    // its pain point is noted on the step that makes the document.
    expect([screen.getAllByTestId('bpmn-data').length, screen.getAllByTestId('bpmn-note').length]).toEqual([1, 1]);
    await userEvent.click(screen.getByTestId('bpmn-toggle-details'));
    await waitFor(() => { expect(screen.queryAllByTestId('bpmn-data')).toHaveLength(0); });
    expect(screen.queryAllByTestId('bpmn-note')).toHaveLength(0);
    expect(storage.written.get('app.bpmnShowDetails')).toBe('0');
  });

  it('comes back to the map by Alt+B and by its button', async () => {
    arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    await userEvent.keyboard('{Alt>}b{/Alt}');
    await screen.findByTestId('map-canvas');
    expect(bpmnView.getState().open).toBe(false);
    act(() => { bpmnView.setState({ open: true }); });
    await userEvent.click(await screen.findByTestId('bpmn-close'));
    await screen.findByTestId('map-canvas');
    // From the map, Alt+B pressed then released opens the view and leaves it open: the view, drawn on the press, takes
    // no release for a new Alt+B (seen by the journey of the 3.3 in a real browser, the Alt key still held).
    await userEvent.keyboard('{Alt>}b{/Alt}');
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    expect(bpmnView.getState().open).toBe(true);
  });

  it('exports the .bpmn from its dialog: the copy read as an export, the file named by the rule of the exports', async () => {
    const downloads = captureDownloads();
    try {
      const { sent } = arrange();
      await userEvent.click(await screen.findByTestId('bpmn-export-open'));
      const dialog = await screen.findByTestId('export-bpmn');
      expect(within(dialog).getByTestId('export-bpmn-subprocesses')).toBeChecked();
      await userEvent.click(within(dialog).getByTestId('export-bpmn-confirm'));
      await waitFor(() => { expect(downloads.files).toHaveLength(1); });
      expect(callsTo(sent, 'GET', `/api/maps/${MAP_ID}/pmap`).map((call) => call.query.get('purpose'))).toEqual(['view', 'bpmn']);
      const file = downloads.files[0];
      expect(file?.name).toMatch(/^VIS_Visites_\d{4}-\d{2}-\d{2}\.bpmn$/);
      const text = await file?.content.text();
      expect(text).toContain('<bpmn:subProcess id="Step_VIS-E002"');
      expect(text).toContain('Classification: Internal');
    } finally {
      downloads.restore();
    }
  });
});

describe('the rules cited in the .bpmn (lot 4, C2)', () => {
  const RULES = `/api/projects/${PROJECT_ID}/rules`;
  const citing: PmapDocument = { ...copy, map: { ...copy.map, steps: (copy.map.steps ?? []).map((step) => (step.id === 'VIS-E003' ? { ...step, sheet: { ...step.sheet, rules: ['PRET-001', 'ASSUR-7'] } } : step)) } };
  const ruleSet = {
    project_version: 3, language: 'fr', rule_set: null, unknown: [], retired_still_cited: [],
    rules: [{
      id: 'PRET-001', status: 'approved', title: { language: 'fr', text: 'Prêt d’une œuvre' }, text: { language: 'fr', text: 'Un constat.' }, example: null,
      source_version: null, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [],
    }],
  };

  /** Exports the .bpmn of the copy given, the map shown in French: the calls sent and the text of the file. */
  async function exported(given: PmapDocument) {
    const downloads = captureDownloads();
    try {
      const { sent, editor } = arrange(memoryStorage(), given, { [`GET ${RULES}`]: { json: ruleSet } });
      await screen.findByTestId('bpmn-drawing', {}, DRAWN);
      act(() => { editor.store.getState().show({ language: 'fr', origin: 'fr', locked: false }); });
      await userEvent.click(screen.getByTestId('bpmn-export-open'));
      const dialog = await screen.findByTestId('export-bpmn');
      await userEvent.click(within(dialog).getByTestId('export-bpmn-confirm'));
      await waitFor(() => { expect(downloads.files).toHaveLength(1); });
      return { sent, text: (await downloads.files[0]?.content.text()) ?? '' };
    } finally {
      downloads.restore();
    }
  }

  it('the documentation of a step names each rule it cites by its title in the language shown, a number without a rule to define', async () => {
    const { sent, text } = await exported(citing);
    expect(callsTo(sent, 'GET', RULES).map((call) => call.query.get('language'))).toEqual(['fr']);
    expect(text).toContain('Règles appliquées : PRET-001 Prêt d’une œuvre ; ASSUR-7 (règle à définir)');
  });

  it('no rule cited, the rule set is not read and no line of rules is written', async () => {
    const plain = await exported(copy);
    expect(callsTo(plain.sent, 'GET', RULES)).toEqual([]);
    expect(plain.text).not.toContain('Règles appliquées');
  });
});

describe('the view in BPMN 2.0 read only, and by the keyboard (audit of the copy 64, P1-02, P1-03, P2-02)', () => {
  const nodeOf = (code: string): Element => screen.getAllByTestId('bpmn-node').find((node) => node.getAttribute('data-step') === code) as Element;

  it('draws a detailed step as a sub-process from the map, the copy of the view carrying no level below it', async () => {
    // Audit of the copy 64, P2-03: the host reads the map alone for the view; the map says which steps are detailed.
    const alone = JSON.parse(JSON.stringify(copy, (key, value: unknown) => (key === 'sub_map' ? undefined : value))) as PmapDocument;
    const { navigate } = arrange(memoryStorage(), alone);
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    expect(screen.getAllByTestId('bpmn-node').map((node) => node.getAttribute('data-kind'))).toEqual(['startEvent', 'subProcess', 'exclusiveGateway', 'endEvent']);
    fireEvent.doubleClick(nodeOf('VIS-E002'));
    expect(navigate).toHaveBeenCalledWith('/maps/m2');
  });

  it('writes the label of an event and of a gateway centred under its form, not from its middle to the right', async () => {
    arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    for (const code of ['VIS-E001', 'VIS-E003', 'VIS-E004']) {
      const texts = nodeOf(code).querySelectorAll('text');
      const label = texts[texts.length - 1];
      expect(label?.getAttribute('text-anchor')).toBe('middle');
      expect(label?.getAttribute('dominant-baseline')).toBe('hanging');
    }
  });

  it('opens a sheet by Space as by Enter, dives by Alt+Down into a detailed step, opens nothing for a start or an end', async () => {
    const { editor, navigate } = arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    fireEvent.keyDown(nodeOf('VIS-E002'), { key: ' ' });
    expect(editor.store.getState().openSheet).toBe('s2');
    fireEvent.click(nodeOf('VIS-E001'));
    expect(editor.store.getState().openSheet).toBeNull();
    fireEvent.keyDown(nodeOf('VIS-E004'), { key: 'Enter' });
    expect(editor.store.getState().openSheet).toBeNull();
    fireEvent.keyDown(nodeOf('VIS-E004'), { key: 'ArrowDown', altKey: true });
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.keyDown(nodeOf('VIS-E002'), { key: 'ArrowDown', altKey: true });
    expect(navigate).toHaveBeenCalledWith('/maps/m2');
    expect(nodeOf('VIS-E002').getAttribute('aria-keyshortcuts')).toBe('Enter Space Alt+ArrowDown');
  });

  it('writes the words of the .bpmn in the language the map is shown in, not in the language of the interface', async () => {
    const downloads = captureDownloads();
    try {
      const { editor } = arrange();
      await screen.findByTestId('bpmn-drawing', {}, DRAWN);
      act(() => { editor.store.getState().show({ language: 'fr', origin: 'fr', locked: false }); });
      await userEvent.click(screen.getByTestId('bpmn-export-open'));
      await userEvent.click(within(await screen.findByTestId('export-bpmn')).getByTestId('export-bpmn-confirm'));
      await waitFor(() => { expect(downloads.files).toHaveLength(1); });
      const text = await downloads.files[0]?.content.text();
      expect(text).toContain('Classification : Interne');
      expect(text).not.toContain('Internal');
    } finally {
      downloads.restore();
    }
  });

  it('leaves on the ribbon over the view only the level, what a workshop shows or hides (3.7, E.1) and the display: nothing that changes the map', async () => {
    arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    const ribbon = screen.getByTestId('ribbon');
    expect([...ribbon.querySelectorAll('[data-testid^="ribbon-group-"]')].map((group) => group.getAttribute('data-testid'))).toEqual(['ribbon-group-level', 'ribbon-group-workshop', 'ribbon-group-display']);
    expect(screen.queryByTestId('ribbon-undo')).toBeNull();
    expect(screen.getByTestId('ribbon-bpmn')).toBeInTheDocument();
  });

  it('keeps the keys that change nothing (the ribbon folded, the assistant), runs none that changes the map', async () => {
    const { editor, sent } = arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    await userEvent.keyboard('{Control>}{F1}{/Control}');
    await screen.findByTestId('ribbon-folded');
    await userEvent.keyboard('{Control>}i{/Control}');
    expect(editor.assistant.getState().open).toBe(true);
    await userEvent.keyboard('{Control>}{Shift>}g{/Shift}{/Control}{Control>}z{/Control}{Control>}a{/Control}{Delete}');
    expect(sent.filter((call) => call.method !== 'GET')).toEqual([]);
    expect(editor.store.getState().selection).toEqual({ steps: [], flows: [] });
  });
});

describe('the place of the view in BPMN 2.0 (trial of the 3.3)', () => {
  it('opens at its start at zoom 1, not framed whole, and frames the whole diagram on « Show all »', async () => {
    tellView('another-map', 'map', () => ({ code: 'VIS-E003', page: { x: 400, y: 300 }, zoom: 0.5 }));
    arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    expect(viewportOf()).toBe('translate(16px,16px) scale(1)');
    expect(screen.getByTestId('bpmn-fit')).toBeEnabled();
  });

  it('opens where the map showed its steps, at its zoom, and gives them back to the map where it shows them', async () => {
    tellView(MAP_ID, 'map', () => ({ code: 'VIS-E003', page: { x: 400, y: 300 }, zoom: 0.5 }));
    arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    expect(viewportOf()).toMatch(/scale\(0\.5\)$/);
    expect(viewportOf()).not.toBe('translate(16px,16px) scale(0.5)');
    // The screen of a test has no size: the view in BPMN tells no step, and the map, opened again, would start at its start.
    tellView(MAP_ID, 'bpmn', () => ({ code: 'VIS-E002', page: { x: 300, y: 200 }, zoom: 1.5 }));
    await userEvent.keyboard('{Alt>}b{/Alt}');
    await screen.findByTestId('map-canvas');
    await waitFor(() => { expect(viewportOf()).toMatch(/scale\(1\.5\)$/); });
  });

  it('opened from a map whose top is in sight, the view shows the top of its pool under its bar', async () => {
    // The root of the view is lower than the one of the map, by its bar: the step handed would put the top of the pool under it.
    const rect = (top: number): DOMRect => ({ left: 0, top, right: 0, bottom: top, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) });
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function place(this: HTMLElement) {
      return rect(this.classList.contains('bpmn-canvas') ? 44 : 0);
    });
    try {
      tellView(MAP_ID, 'map', () => ({ code: 'VIS-E003', page: { x: 400, y: 30 }, zoom: 1, top: 16 }));
      arrange();
      await screen.findByTestId('bpmn-drawing', {}, DRAWN);
      expect(viewportOf()).toMatch(/,16px\) scale\(1\)$/);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('« Show all » of the view in BPMN 2.0 (arbitration of the lot 1 of the 3.4)', () => {
  /** A view zoomed out far from the start: what the framing must leave, never larger than 100 %. */
  const zoomedOut = () => { tellView(MAP_ID, 'map', () => ({ code: 'VIS-E003', page: { x: 400, y: 300 }, zoom: 0.5 })); };
  const scaleOf = (): number => Number(/scale\(([\d.]+)\)$/.exec(viewportOf())?.[1] ?? Number.NaN);

  it('Shift+1 frames the whole diagram, as its button does, never past 100 %', async () => {
    zoomedOut();
    arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    expect(scaleOf()).toBe(0.5);
    await userEvent.keyboard('{Shift>}1{/Shift}');
    await waitFor(() => { expect(scaleOf()).toBeGreaterThan(0.5); }, DRAWN);
    expect(scaleOf()).toBeLessThanOrEqual(1);
    const byKey = viewportOf();
    act(() => { tellView(MAP_ID, 'bpmn', () => null); });
    fireEvent.click(screen.getByTestId('bpmn-fit'));
    await waitFor(() => { expect(scaleOf()).toBeLessThanOrEqual(1); }, DRAWN);
    expect(viewportOf()).toBe(byKey);
  });

  it('the button Show all gives its shortcut in its title, as the one of the map', async () => {
    arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    expect(screen.getByTestId('bpmn-fit')).toHaveAttribute('title', 'Fit the whole diagram in the window (Shift+1)');
  });

  it('Shift+! on an English keyboard frames it too', async () => {
    zoomedOut();
    arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    await userEvent.keyboard('{Shift>}!{/Shift}');
    await waitFor(() => { expect(scaleOf()).toBeGreaterThan(0.5); }, DRAWN);
    expect(scaleOf()).toBeLessThanOrEqual(1);
  });
});

describe('the names of the documents under the steps (R8)', () => {
  it('writes the names of two documents side by side each in its place, on two lines at most, the whole name on hover; none runs on a note (R8)', async () => {
    const steps = copy.map.steps ?? [];
    const two: PmapDocument = { ...copy, map: { ...copy.map, steps: steps.map((step) => (step.id !== 'VIS-E002' ? { ...step, sheet: {} } : { ...step, sheet: { outputs: [
      { id: 'VIS-E002-S1', name: 'Factures fournisseurs du mois écoulé', medium: 'software' }, { id: 'VIS-E002-S2', name: 'Factures clients archivées' },
    ] } })) } };
    arrange(memoryStorage(), two);
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    const boxes = screen.getAllByTestId('bpmn-data').map(nameBox).sort((a, b) => a.left - b.left);
    const [first, second] = boxes;
    if (first === undefined || second === undefined) throw new Error('Two documents are drawn.');
    expect(first.right).toBeLessThanOrEqual(second.left);
    expect(boxes.map((box) => box.title)).toEqual(['Factures fournisseurs du mois écoulé', 'Factures clients archivées']);
    expect(boxes.map((box) => [box.lines.length <= 2, box.lines.at(-1)?.endsWith('…')])).toEqual([[true, true], [true, true]]);
  });

  it('writes the name of a document clear of the note on its right (R8)', async () => {
    const steps = copy.map.steps ?? [];
    const long: PmapDocument = { ...copy, map: { ...copy.map, steps: steps.map((step) => (step.id !== 'VIS-E002' ? step : { ...step, sheet: { outputs: [{ id: 'VIS-E002-S1', name: 'Récapitulatifs des commandes' }] } })) } };
    arrange(memoryStorage(), long);
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    const [box] = screen.getAllByTestId('bpmn-data').map(nameBox);
    const note = Number(screen.getByTestId('bpmn-note').querySelector('.bpmn-note-back')?.getAttribute('x'));
    expect(box?.right).toBeLessThanOrEqual(note);
    expect(box?.title).toBe('Récapitulatifs des commandes');
    // At 90 px wide (F-229), this title fits whole on two lines without being cut by an ellipsis.
    expect(box?.lines).toEqual(['Récapitulatifs', 'des commandes']);
  });

  it('draws every document of a step with three or more documents on multiple rows, with 90 px names spaced at least 12 px apart and the note on the right (F-229)', async () => {
    const steps = copy.map.steps ?? [];
    const rich: PmapDocument = {
      ...copy,
      map: {
        ...copy.map,
        steps: steps.map((step) => (step.id !== 'VIS-E002' ? step : {
          ...step,
          sheet: {
            outputs: [
              { id: 'VIS-E002-S1', name: 'Bon de commande client' },
              { id: 'VIS-E002-S2', name: 'Registre Calc achats', medium: 'software' as const },
              { id: 'VIS-E002-S3', name: 'Attestation de conformité' },
              { id: 'VIS-E002-S4', name: 'Bordereau de livraison final' },
            ],
          },
        })),
      },
    };
    arrange(memoryStorage(), rich);
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    const items = screen.getAllByTestId('bpmn-data');
    expect(items).toHaveLength(4);
    expect(screen.getAllByTestId('bpmn-note')).toHaveLength(1);
    const boxes = items.map((group) => ({ ...nameBox(group), y: Number(group.querySelector('text')?.getAttribute('y')) }));
    expect(boxes.map((box) => box.title)).toEqual([
      'Bon de commande client', 'Registre Calc achats', 'Attestation de conformité', 'Bordereau de livraison final',
    ]);
    // At least two distinct vertical rows of documents are drawn.
    expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBeGreaterThanOrEqual(2);
    // Every pair of names on the same row stays at least 12 px apart.
    boxes.forEach((first, index) => {
      boxes.slice(index + 1).forEach((second) => {
        if (Math.abs(first.y - second.y) < 30) {
          const [left, right] = first.left < second.left ? [first, second] : [second, first];
          expect(right.left - left.right).toBeGreaterThanOrEqual(12);
        }
      });
    });
    // The note stands on the right of the first-row document without overlapping its name.
    const noteX = Number(screen.getByTestId('bpmn-note').querySelector('.bpmn-note-back')?.getAttribute('x'));
    const topY = Math.min(...boxes.map((box) => box.y));
    const topDocs = boxes.filter((box) => Math.abs(box.y - topY) < 1);
    expect(topDocs).toHaveLength(1);
    expect(topDocs[0]?.right ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(noteX - 12);
  });
});

/** A copy of lanes by name, a start step in each so that each lane is drawn. */
const copyOfLanes = (names: readonly string[]): PmapDocument => ({
  format: PMAP_FORMAT, version: '1.5', project: { code: 'VIS', name: 'Visites', language: 'fr' },
  map: {
    lanes: names.map((name, at) => ({ id: `VIS-C0${String(at + 1)}`, name })),
    steps: names.map((_, at): PmapStep => ({ id: `VIS-E00${String(at + 1)}`, lane: `VIS-C0${String(at + 1)}`, label: `Step ${String(at + 1)}`, type: 'start', column: at })),
    flows: [],
  },
});

/** The lane groups of the drawing and the pool, by the title written in each. */
const frameOf = (title: string): HTMLElement => {
  const frames = [...screen.getAllByTestId('bpmn-lane'), screen.getByTestId('bpmn-pool')];
  const found = frames.find((frame) => frame.querySelector('.bpmn-lane-name')?.textContent === title);
  if (found === undefined) throw new Error(`No frame is titled ${title}.`);
  return found;
};
const nameOf = (frame: HTMLElement): Element => frame.querySelector('.bpmn-lane-name') as Element;
const isVertical = (frame: HTMLElement): boolean => nameOf(frame).classList.contains('bpmn-lane-name--vertical');
/** The text of the stylesheet of the view, read from the file as the browser reads it. */
const css = (): string => readFileSync(join(process.cwd(), 'src', 'styles', 'bpmn.css'), 'utf8');

describe('the title of a lane and of the pool in the view in BPMN 2.0 (lot 2, B3)', () => {
  const shownAs = (name: string): Schema<'MapView'> => ({ ...map(), name });
  it('a title where wide characters dominate is written vertically by the writing mode, never stacked', async () => {
    const titles = ['カスタマー対応', 'RACI マトリクス', '客户服务部门', '고객 지원 부서'];
    arrange(memoryStorage(), copyOfLanes(titles), {}, shownAs('プロセス管理'));
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    for (const title of [...titles, 'プロセス管理']) {
      const name = nameOf(frameOf(title));
      // One text written whole in the middle of its band: no turn, no letter put under the one before.
      expect([isVertical(frameOf(title)), name.querySelectorAll('tspan').length, name.textContent, name.getAttribute('transform')]).toEqual([true, 0, title, null]);
    }
    expect(css()).toMatch(/\.bpmn-lane-name--vertical\s*\{[^}]*writing-mode:\s*vertical-rl/);
  });

  it('a title is vertical when more than half of its characters, spaces left out, are wide', async () => {
    const titles = ['AB承認', 'ABC承認', '承認 AB', '承認承認 A'];
    arrange(memoryStorage(), copyOfLanes(titles));
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    expect(titles.map((title) => isVertical(frameOf(title)))).toEqual([false, false, false, true]);
  });

  it('a title left in French stays turned', async () => {
    arrange();
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    for (const title of ['Commercial', 'Comptabilité', 'Visites']) {
      // Short, it is written whole, with no title element.
      expect([isVertical(frameOf(title)), nameOf(frameOf(title)).getAttribute('transform'), frameOf(title).querySelector('title')]).toEqual([false, expect.stringMatching(/^rotate\(-90 /) as unknown, null]);
    }
  });

  it('a title in half-width katakana (ﾌﾟﾛｾｽ) is not counted wide and stays turned', async () => {
    arrange(memoryStorage(), copyOfLanes(['ﾌﾟﾛｾｽ', 'ﾌﾟﾛｾｽ ﾏﾈｰｼﾞｬ 承']));
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    for (const frame of screen.getAllByTestId('bpmn-lane')) expect([isVertical(frame), nameOf(frame).getAttribute('transform')]).toEqual([false, expect.stringMatching(/^rotate\(-90 /) as unknown]);
  });

  it('a lane or pool title is bounded by its height in every language', async () => {
    const long = ['Ressources humaines et relations sociales du site de production ', 'Human resources and labour relations of the production site ',
      '人事部門と生産拠点における労使関係の調整および採用に関する業務全般 ', '人力资源部门与生产基地劳资关系协调及招聘相关业务的全部工作 '];
    const titles = long.map((text) => text.repeat(2).trim());
    arrange(memoryStorage(), copyOfLanes(titles), {}, shownAs(titles[2] as string));
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    const frames = [...screen.getAllByTestId('bpmn-lane'), screen.getByTestId('bpmn-pool')];
    expect(frames).toHaveLength(titles.length + 1);
    for (const frame of frames) {
      const text = nameOf(frame).textContent;
      expect(text.endsWith('…')).toBe(true);
      expect(estimateMeasure(text, { size: 12, weight: 600 })).toBeLessThanOrEqual(Number(frame.querySelector('.bpmn-lane-body')?.getAttribute('height')));
      expect(titles).toContain(frame.querySelector('title')?.textContent); // the whole title on hover
    }
  });
});

describe('the names of the documents in the languages without spaces (lot 2, B3)', () => {
  it('a document name holds on two lines', async () => {
    const names = ['取引先ごとの請求書の月次集計と承認済み一覧表', '各供应商每月发票汇总及已批准清单一览表', 'Invoices of every supplier summed by month and approved'];
    const steps = copy.map.steps ?? [];
    const several: PmapDocument = { ...copy, map: { ...copy.map, steps: steps.map((step) => (step.id !== 'VIS-E002' ? { ...step, sheet: {} } : { ...step, sheet: {
      outputs: names.map((name, at) => ({ id: `VIS-E002-S${String(at + 1)}`, name })) } })) } };
    arrange(memoryStorage(), several);
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    const boxes = screen.getAllByTestId('bpmn-data').map(nameBox);
    expect(boxes.map((box) => box.title).sort()).toEqual([...names].sort());
    for (const box of boxes) expect([box.lines.length <= 2, box.lines.at(-1)?.endsWith('…'), box.right - box.left <= 90]).toEqual([true, true, true]);
  });
});

/** A project in Japanese, shown in French: the lane and the step of the first column are not translated, the others are. */
const japanese: PmapDocument = {
  format: PMAP_FORMAT, version: '1.5', project: { code: 'VIS', name: 'Visites', language: 'ja' },
  map: {
    lanes: [{ id: 'VIS-C01', name: 'サポート部' }, { id: 'VIS-C02', name: '経理', type: 'department', translations: { fr: 'Comptabilité' } }],
    steps: [
      { id: 'VIS-E001', lane: 'VIS-C01', label: '依頼受付', type: 'start', column: 0 },
      { id: 'VIS-E002', lane: 'VIS-C02', label: '確認', column: 1, translations: { fr: 'Vérifier la demande' }, sheet: { outputs: [{ id: 'VIS-E002-S1', name: '見積書' }] } },
      { id: 'VIS-E003', lane: 'VIS-C02', label: '適合', type: 'decision', column: 2, sheet: { uses: [{ document: 'VIS-E002-S1', pain_point: '遅い' }] } },
      { id: 'VIS-E004', lane: 'VIS-C02', label: '請求', type: 'end', column: 3, translations: { fr: 'Facture émise' } },
    ],
    flows: [{ source: 'VIS-E001', target: 'VIS-E002', label: '承認' }, { source: 'VIS-E002', target: 'VIS-E003', label: '可', translations: { fr: 'oui' } }],
  },
};
const shownJapanese = (): Schema<'MapView'> => {
  const base = map();
  const [first, second] = base.lanes as [Schema<'LaneView'>, Schema<'LaneView'>];
  const [s1, s2, s3, s4] = base.steps as [Schema<'StepView'>, Schema<'StepView'>, Schema<'StepView'>, Schema<'StepView'>];
  return {
    ...base, name: 'プロセス管理', source_language: 'ja', languages: { origin: 'ja', total: 9, written: { ja: 9, fr: 5 } },
    lanes: [{ ...first, name: 'サポート部', source_language: 'ja', translations: {} }, { ...second, name: '経理', source_language: 'ja', translations: { fr: 'Comptabilité' } }],
    steps: [
      { ...s1, label: '依頼受付', source_language: 'ja', translations: {} },
      { ...s2, label: '確認', source_language: 'ja', translations: { fr: 'Vérifier la demande' }, sub_map_id: null, markers: {
        documents: [{ document_id: 'd1', name: '見積書', direction: 'output', medium: null, language: 'ja' }],
        pain_points: [{ pain_point_id: 'p1', code: 'P1', description: '遅い' }], pain_point_languages: { p1: 'ja' } } },
      { ...s3, label: '適合', source_language: 'ja', translations: {} },
      { ...s4, label: '請求', source_language: 'ja', translations: { fr: 'Facture émise' } },
    ],
  };
};
describe('the language of each text of the view in BPMN 2.0 (lot 2, B8)', () => {
  const langOf = (element: Element | null): string | null => element?.getAttribute('lang') ?? null;
  const withLanguage = async (language: string, run: () => Promise<void>): Promise<void> => {
    await i18next.changeLanguage(language);
    try { await run(); } finally { await i18next.changeLanguage('en'); }
  };
  const stepOfCode = (code: string): Element => screen.getAllByTestId('bpmn-node').find((node) => node.getAttribute('data-step') === code) as Element;

  it('a text receives lang only when its language differs from the page', async () => {
    await withLanguage('fr', async () => {
      arrange(memoryStorage(), japanese, {}, shownJapanese());
      await screen.findByTestId('bpmn-drawing', {}, DRAWN);
      // Written in Japanese, shown in French without a translation: the lane, the pool, the step, the label of the flow it leaves, the document, the note.
      expect(langOf(nameOf(frameOf('サポート部')))).toBe('ja');
      expect(langOf(nameOf(frameOf('プロセス管理')))).toBe('ja');
      expect(langOf(stepOfCode('VIS-E001').querySelector('text'))).toBe('ja');
      expect(langOf(stepOfCode('VIS-E003').querySelector('text'))).toBe('ja');
      const labels = [...document.querySelectorAll('.bpmn-edge-label text')];
      expect(Object.fromEntries(labels.map((label) => [label.textContent, langOf(label)]))).toEqual({ 承認: 'ja', oui: null });
      expect(langOf(screen.getByTestId('bpmn-data').querySelector('text'))).toBe('ja');
      expect(langOf(screen.getByTestId('bpmn-note').querySelector('text'))).toBe('ja');
      // Translated into the language of the page: nothing.
      expect(langOf(nameOf(frameOf('Comptabilité')))).toBeNull();
      expect(langOf(stepOfCode('VIS-E002').querySelector('text'))).toBeNull();
      expect(langOf(stepOfCode('VIS-E004').querySelector('text'))).toBeNull();
    });
  });

  it('on a Japanese page a Japanese text carries nothing', async () => {
    await withLanguage('ja', async () => {
      arrange(memoryStorage(), japanese, {}, shownJapanese());
      await screen.findByTestId('bpmn-drawing', {}, DRAWN);
      expect(langOf(nameOf(frameOf('サポート部')))).toBeNull();
      expect(screen.getByTestId('bpmn-drawing').querySelectorAll('[lang]')).toHaveLength(0);
    });
  });

  it('a French map in a French interface carries no lang attribute', async () => {
    await withLanguage('fr', async () => {
      arrange();
      await screen.findByTestId('bpmn-drawing', {}, DRAWN);
      const drawing = screen.getByTestId('bpmn-drawing');
      expect(drawing.querySelectorAll('[lang]')).toHaveLength(0);
      expect(drawing.querySelectorAll('.bpmn-lane-name--vertical')).toHaveLength(0);
    });
  });
});
