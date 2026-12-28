// StepBadges.test.tsx
// What is pinned on a step: the gauge of its sheet by state and completeness, the warning of the layout and its tooltip (annex B 2.10).

import { screen, within } from '@testing-library/react';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { showMap } from '../../../test/editor.tsx';
import { sampleMap, sheetOf } from '../../../test/maps.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the gauge of the sheet (B-2.10-20 to B-2.10-25)', () => {
  it('is absent when the sheet is empty', async () => {
    await showMap(sampleMap());
    expect(screen.queryAllByTestId('step-gauge')).toHaveLength(0);
  });

  it('is as wide as the completeness, 4 % at least, in the class of the state of the sheet', async () => {
    const map = sampleMap();
    const sheets = new Map([['s1', sheetOf({ status: 'draft', completeness: 1 })], ['s2', sheetOf({ status: 'validated', completeness: 100 })], ['s4', sheetOf({ status: 'needs_review', completeness: 60 })]]);
    await showMap({ ...map, steps: map.steps.map((step) => ({ ...step, sheet: sheets.get(step.id) ?? step.sheet })) });
    const fill = (code: string) => within(screen.getByTestId(`step-${code}`)).getByTestId('step-gauge').firstElementChild as HTMLElement;
    expect([fill('VIS-E001').className, fill('VIS-E001').style.width]).toEqual(['gauge--draft', '4%']);
    expect([fill('VIS-E002').className, fill('VIS-E002').style.width]).toEqual(['gauge--validated', '100%']);
    expect([fill('VIS-E004').className, fill('VIS-E004').style.width]).toEqual(['gauge--needs_review', '60%']);
    expect(within(screen.getByTestId('step-VIS-E004')).getByTestId('step-gauge')).toHaveAttribute('title', 'Fiche à revoir, complétée à 60 %');
  });

  it('on a gateway, runs along the lower contour of the diamond, from the left point by the bottom point, as long as the completeness (R14)', async () => {
    const map = sampleMap();
    await showMap({ ...map, steps: map.steps.map((step) => (step.id === 's3' ? { ...step, sheet: sheetOf({ status: 'validated', completeness: 50 }) } : step)) });
    const gauge = within(screen.getByTestId('step-VIS-E003')).getByTestId('step-gauge');
    const line = within(gauge).getByTestId('step-gauge-contour');
    expect(gauge).toHaveClass('step-gauge--contour');
    expect(gauge).toHaveAttribute('title', 'Fiche validée, complétée à 50 %');
    expect([line.getAttribute('class'), line.getAttribute('points'), line.getAttribute('pathLength'), line.getAttribute('stroke-dasharray')])
      .toEqual(['gauge--validated', '1,32 85,63 169,32', '100', '50 100']);
    expect(within(screen.getByTestId('step-VIS-E002')).queryByTestId('step-gauge-contour')).toBeNull();
  });

  it('in English, a validated sheet is said « validated », as the sheet says it (audit 3.2 UX-MOY-06)', async () => {
    await i18next.changeLanguage('en');
    const map = sampleMap();
    await showMap({ ...map, steps: map.steps.map((step) => (step.id === 's2' ? { ...step, sheet: sheetOf({ status: 'validated', completeness: 80 }) } : step)) });
    expect(within(screen.getByTestId('step-VIS-E002')).getByTestId('step-gauge')).toHaveAttribute('title', 'Sheet validated, 80 % complete');
  });
});

describe('the warnings of the layout (B-2.10-16 to B-2.10-19)', () => {
  it('pin a « ! » on the step, its warnings in the tooltip, one a line', async () => {
    await showMap(sampleMap({ warnings: [{ step_id: 's1', code: 'DEBUT_LIEN_ENTRANT' }, { step_id: 's4', code: 'FIN_LIEN_SORTANT' }, { step_id: 's4', code: 'ETAPE_ISOLEE' }] }));
    const start = within(screen.getByTestId('step-VIS-E001')).getByTestId('step-warning');
    expect(start).toHaveTextContent('!');
    expect(start).toHaveAttribute('title', 'Une étape de début n’a normalement pas de flèche entrante.');
    const end = within(screen.getByTestId('step-VIS-E004')).getByTestId('step-warning');
    expect(end.getAttribute('title')?.split('\n')).toEqual([
      'Une étape de fin n’a normalement pas de flèche sortante.',
      'Cette étape n’est reliée à aucune autre : tracer les flèches qui la relient au processus.',
    ]);
    // A screen reader hears the warnings one sentence after the other (task 2.22).
    expect(end).toHaveAttribute('aria-label',
      'Une étape de fin n’a normalement pas de flèche sortante. Cette étape n’est reliée à aucune autre : tracer les flèches qui la relient au processus.');
    expect(within(screen.getByTestId('step-VIS-E002')).queryByTestId('step-warning')).toBeNull();
  });

  it('in Japanese, the sentences heard one after the other without a space (task 2.22)', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    await showMap(sampleMap({ warnings: [{ step_id: 's4', code: 'FIN_LIEN_SORTANT' }, { step_id: 's4', code: 'ETAPE_ISOLEE' }] }));
    expect(within(screen.getByTestId('step-VIS-E004')).getByTestId('step-warning')).toHaveAttribute('aria-label',
      '終了ステップには、通常、出ていく矢印はありません。このステップはほかのどのステップともつながっていません。プロセスにつなぐ矢印を引いてください。');
  });
});
