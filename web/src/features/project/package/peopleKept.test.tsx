// peopleKept.test.tsx
// What the option « without the people » leaves in a package, said on the screen (neutral audit of the 3.5, CONF-02): under the box of the export, tied to it, and in the preview of a package exported without the people (import, replacement, shared file).

import { render, screen } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { milestonesOf } from '../../../test/milestones.ts';
import { ExportPackageDialog } from './ExportPackageDialog.tsx';
import { PackagePreview } from './PackagePreview.tsx';

const KEPT = 'Seuls les comptes des membres et les auteurs sont retirés ; les noms écrits dans le projet restent : responsable d’une action, acteur, '
  + 'brouillons et versions des fiches, chemins des documents (parfois un nom de compte Windows), jalons joints.';

const preview = (withPeople: boolean): Schema<'ImportPreview'> => ({
  package_code: 'CONGES', project_code: 'CONGES', code_state: 'free', with_people: withPeople,
  counts: { maps: 1, lanes: 2, steps: 3, flows: 2, sheets: 1, documents: 1, pain_points: 1, translations: 0 },
  unknown_logins: [], members: 0, settlement: { importer_added: false, released_lanes: 0, released_steps: 0 }, trash_code: null,
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('what « without the people » leaves (CONF-02)', () => {
  it('is said under the box of the export, and tied to it: the families of names that stay, then how to keep the team', () => {
    fakeApi({ 'GET /api/projects/p-conges/milestones': { json: milestonesOf({ milestones: [], count: 0, content_bytes: 0 }) } });
    render(<KeyboardProvider><ExportPackageDialog project={{ id: 'p-conges', code: 'CONGES', name: 'Congés' }} onClose={vi.fn()} /></KeyboardProvider>);

    const box = screen.getByRole('checkbox', { name: 'Sans les membres ni les auteurs' });
    expect(box).toHaveAccessibleDescription(`${KEPT} Décocher pour garder l’équipe et les auteurs.`);
    expect(screen.getByText(`${KEPT} Décocher pour garder l’équipe et les auteurs.`)).toBeVisible();
  });

  it('is said in the preview of a package exported without the people, beside the line that says so, and not for one with them', () => {
    const { unmount } = render(<PackagePreview preview={preview(false)} replacing={false} />);
    expect(screen.getByTestId('package-preview-no-people')).toHaveTextContent(`Le paquet a été exporté sans les personnes. ${KEPT}`);
    expect(screen.getByTestId('package-preview-no-people')).toBeVisible();
    unmount();

    render(<PackagePreview preview={preview(true)} replacing />);
    expect(screen.queryByTestId('package-preview-no-people')).toBeNull();
    expect(screen.queryByText(KEPT, { exact: false })).toBeNull();
  });
});

describe('what « without the people » leaves, in Japanese (task 2.22)', () => {
  it('joins its sentences without a space, under the box and in the preview', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    const kept = i18next.t('package.people_kept');
    fakeApi({ 'GET /api/projects/p-conges/milestones': { json: milestonesOf({ milestones: [], count: 0, content_bytes: 0 }) } });
    const { unmount } = render(<KeyboardProvider><ExportPackageDialog project={{ id: 'p-conges', code: 'CONGES', name: 'Congés' }} onClose={vi.fn()} /></KeyboardProvider>);
    expect(kept.endsWith('はそのまま残ります。')).toBe(true);
    expect(screen.getByText(`${kept}チームと作成者を残す場合は、チェックを外してください。`)).toBeVisible();
    unmount();
    render(<PackagePreview preview={preview(false)} replacing={false} />);
    expect(screen.getByTestId('package-preview-no-people').textContent).toBe(`このパッケージは、人の情報を含めずにエクスポートされています。${kept}`);
  });
});
