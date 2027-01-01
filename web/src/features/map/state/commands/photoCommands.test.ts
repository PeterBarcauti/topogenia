// photoCommands.test.ts
// The step a photo details and why the command is greyed (3.7, lot B): the one step chosen that can be detailed, never its parent; the parent step of the detail shown when nothing is chosen; no step, the maximal level, a frame open, in that order; the command of the ribbon, for who may change the map only, without a key; the menu of a step carries no line for it, the button of the ribbon being its one entry.

import { menuItemsOf } from '../../../../shared/commands/commands.ts';
import french from '../../../../shared/i18n/fragments/37-lotB-b2.fr.json';
import { i18next } from '../../../../shared/i18n/i18n.ts';
import { memoryStorage, sourceOf } from '../../../../test/editor.tsx';
import { frameOf, MAP_ID, sampleMap, stepOf } from '../../../../test/maps.ts';
import { createMapEditor } from '../editor.ts';
import { contextOf } from './context.ts';
import { KEY_COMMANDS, MAP_COMMANDS, STEP_MENU } from './mapCommands.ts';
import { PHOTO_DEPTH_MAX, photoReason, photoTarget } from './photoCommands.ts';

const PARENT = 'p1';
/** The sample map shown as the detail of the step `p1` of the map above. */
const detail = (overrides: Partial<ReturnType<typeof sampleMap>> = {}) => sampleMap({ parent_step_id: PARENT, depth: 2, ...overrides });
const withGateways = () => sampleMap({ steps: [...sampleMap().steps, stepOf('s5', 'l1', 4, { type: 'parallel' }), stepOf('s6', 'l1', 5, { type: 'inclusive' })] });

async function editorOf(map: ReturnType<typeof sampleMap>, chosen: readonly string[] = []) {
  const editor = createMapEditor({ source: sourceOf(map), storage: memoryStorage(), notify: () => undefined, navigate: () => undefined });
  await editor.store.getState().load(MAP_ID);
  editor.store.setState({ selection: { steps: [...chosen], flows: [] } });
  return editor;
}

beforeAll(() => {
  i18next.addResourceBundle('fr', 'translation', french, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the step a photo details (B3)', () => {
  it('the one step chosen, a task or a decision', () => {
    expect([photoTarget(sampleMap(), ['s2']), photoTarget(sampleMap(), ['s3'])]).toEqual([{ stepId: 's2', parent: false }, { stepId: 's3', parent: false }]);
  });

  it('a step chosen inside a detail is the target itself, never the parent step', () => {
    expect(photoTarget(detail(), ['s2'])).toEqual({ stepId: 's2', parent: false });
  });

  it('no step chosen inside a detail: the parent step of the map shown', () => {
    expect(photoTarget(detail(), [])).toEqual({ stepId: PARENT, parent: true });
  });

  it('none for two steps, a start, an end, a parallel or an inclusive gateway, on the root map and inside a detail, where the parent never stands in', () => {
    for (const map of [withGateways(), { ...withGateways(), parent_step_id: PARENT }])
      expect([['s2', 's3'], ['s1'], ['s4'], ['s5'], ['s6']].map((chosen) => photoTarget(map, chosen))).toEqual([null, null, null, null, null]);
    expect(photoTarget(sampleMap(), [])).toBeNull();
    expect(photoTarget(sampleMap(), ['gone'])).toBeNull();
  });
});

describe('why the command is greyed, in this order (B9)', () => {
  it('no step: nothing chosen on a root map, several steps, a step that takes no detail', () => {
    expect([photoReason(sampleMap(), []), photoReason(sampleMap(), ['s2', 's3']), photoReason(sampleMap(), ['s1']), photoReason(detail(), ['s1'])]).toEqual(['no_step', 'no_step', 'no_step', 'no_step']);
  });

  it('the maximal level: a step chosen on a map at level 12, not one level above', () => {
    expect(PHOTO_DEPTH_MAX).toBe(12);
    expect([photoReason(detail({ depth: 12 }), ['s2']), photoReason(detail({ depth: 11 }), ['s2'])]).toEqual(['max_depth', null]);
  });

  it('nothing chosen on a detail at level 12 aims its parent step, one level above: not greyed', () => {
    expect(photoReason(detail({ depth: 12 }), [])).toBeNull();
  });

  it('a frame open on the detail shown, the target being its parent step; a step chosen on that map is not held by the frame', () => {
    const framed = detail({ dissolution: frameOf(['s3']) });
    expect([photoReason(framed, []), photoReason(framed, ['s2'])]).toEqual(['frame_open', null]);
  });

  it('no step is told before the maximal level, and the maximal level before the frame', () => {
    const deepest = detail({ depth: 12, dissolution: frameOf(['s3']) });
    expect([photoReason(deepest, ['s1']), photoReason(deepest, ['s2']), photoReason(deepest, [])]).toEqual(['no_step', 'max_depth', 'frame_open']);
  });

  it('none otherwise', () => {
    expect([photoReason(sampleMap(), ['s2']), photoReason(detail(), [])]).toEqual([null, null]);
  });
});

/** The sample map whose step `s2` has a detail. */
const macro = (changes: Parameters<typeof sampleMap>[0] = {}) => {
  const map = sampleMap(changes);
  return { ...map, steps: map.steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'sub', sub_map_empty: false } : step)) };
};

describe('the command of the ribbon, the one entry', () => {
  const command = (id: string) => MAP_COMMANDS.find((candidate) => candidate.id === id);
  const lines = async (map: ReturnType<typeof sampleMap>, stepId: string) => {
    const context = contextOf(await editorOf(map), { kind: 'step', stepId });
    return context === null ? [] : menuItemsOf(MAP_COMMANDS, STEP_MENU, context).map((item) => item.id);
  };

  it('« photo.detail » opens the dialog on the step chosen, and on the parent step from inside a detail; greyed it opens nothing', async () => {
    const chosen = await editorOf(sampleMap(), ['s2']);
    const inside = await editorOf(detail());
    const none = await editorOf(sampleMap());
    for (const editor of [chosen, inside, none]) {
      const context = contextOf(editor);
      if (context !== null && command('photo.detail')?.enabled(context) === true) command('photo.detail')?.run(context);
    }
    expect([chosen, inside, none].map((editor) => editor.floating.getState().floating)).toEqual([{ kind: 'photo-detail', stepId: 's2' }, { kind: 'photo-detail', stepId: PARENT }, null]);
  });

  it('it is offered neither to a reader nor to a contributor', async () => {
    for (const role of ['reader', 'contributor'] as const) {
      const map = macro({ rights: { structure: false, role } });
      const context = contextOf(await editorOf(map, ['s2']));
      expect(context !== null && command('photo.detail')?.visible?.(context)).toBe(false);
      expect(context !== null && command('photo.detail')?.enabled(context)).toBe(false);
    }
  });

  it('the menu of a step carries no line for it, with or without a detail: the button of the ribbon is its one entry, and no command of a menu is left', async () => {
    const menus = [await lines(sampleMap(), 's2'), await lines(macro(), 's2')];
    expect(menus.map((ids) => [ids.includes('step.detail') || ids.includes('step.replace-detail'), ids.filter((id) => id.includes('photo'))])).toEqual([[true, []], [true, []]]);
    expect(MAP_COMMANDS.map((candidate) => candidate.id).filter((id) => id.includes('photo'))).toEqual(['photo.detail']);
    expect(i18next.exists('photo_detail.menu')).toBe(false);
  });

  it('no key runs the command (B9: no shortcut in 3.7)', () => {
    expect(command('photo.detail')?.shortcuts).toBeUndefined();
    expect(KEY_COMMANDS.map((candidate) => candidate.id).filter((id) => id.includes('photo'))).toEqual([]);
  });
});
