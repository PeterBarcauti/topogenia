// stepMarks.test.tsx
// The marks « to check » of the steps on the canvas (3.7, E.3): the one of a card at its upper right corner, its warning at the left one, the one of a decision on the upper right side of its diamond, off the code written above its box.

import { screen } from '@testing-library/react';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { showEditor } from '../../../test/editor.tsx';
import { sampleMap } from '../../../test/maps.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { estimateMeasure } from '../model/textSize.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the marks « to check » of the steps on the canvas (3.7, E.3)', () => {
  it('the mark of a task stands at its upper right corner, the mark of a decision off its code', async () => {
    const map = sampleMap();
    const marked = { ...map, steps: map.steps.map((step) => ({ ...step, needs_review: step.id === 's2' || step.id === 's3' })) };
    await showEditor(marked);
    const boxes = new Map(layoutMap(marked, 'fr', estimateMeasure).steps.map((figure) => [figure.step.id, figure.box]));
    const placeOf = (id: string) => screen.getByTestId(`review-${id}`).parentElement?.style.transform;
    const [task, decision] = [boxes.get('s2'), boxes.get('s3')];
    expect(placeOf('s2')).toBe(`translate(${String((task?.x ?? 0) + (task?.width ?? 0))}px, ${String(task?.y)}px)`);
    expect(placeOf('s3')).toBe(`translate(${String((decision?.x ?? 0) + 127.5)}px, ${String((decision?.y ?? 0) + 16)}px)`);
  });
});
