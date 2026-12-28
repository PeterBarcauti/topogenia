// textLanguages.test.tsx
// The language each name of the home page declares (B8): a project name and a project in the trash take their own language only when it differs from the page.

import { render, screen } from '@testing-library/react';
import type { Schema } from '../../api/client.ts';
import { i18next } from '../../shared/i18n/i18n.ts';
import { TrashSection } from './TrashSection.tsx';
import { ProjectList } from './ProjectList.tsx';
import type { ProjectItem } from './focus.ts';

const project = (code: string, source: string, translations: Record<string, string> = {}, overrides: Partial<ProjectItem> = {}): ProjectItem => ({
  id: `p-${code}`, code, name: `Projet ${code}`, source_language: source, name_translations: translations, description: null, classification: 'internal', root_map_id: `m-${code}`,
  role: 'contributor', step_count: 2, map_count: 1, ...overrides,
});

const trashed = (code: string, language: string | null): Schema<'TrashItem'> => ({
  id: `t-${code}`, code, name: `Ancien ${code}`, deleted_at: '2026-10-20T10:00:00Z', deleted_by: null, purge_at: '2026-11-19T10:00:00Z', step_count: 1, source_language: language,
});

const langOf = (element: Element | null) => element?.getAttribute('lang') ?? null;
const nameOf = (code: string) => screen.getByTestId(`project-${code}-open`);

describe('a project name', () => {
  it('takes the language of the translation shown, else its language of origin: a translation shown is in the page language, so only the origin declares', async () => {
    await i18next.changeLanguage('en');
    render(<ProjectList projects={[project('TRAD', 'fr', { en: 'Visits' }), project('ORIG', 'ja'), project('SAME', 'en')]} onDelete={() => undefined} />);
    expect([nameOf('TRAD'), nameOf('ORIG'), nameOf('SAME')].map(langOf)).toEqual([null, 'ja', null]);
  });

  it('declares nothing when the page speaks its language, whatever the case', async () => {
    await i18next.changeLanguage('fr');
    render(<ProjectList projects={[project('FR', 'fr'), project('UP', 'FR', {}, { description: 'Une description' })]} onDelete={() => undefined} />);
    expect(document.body.querySelector('[lang]')).toBeNull();
  });

  it('its description is written in its language of origin', async () => {
    await i18next.changeLanguage('fr');
    render(<ProjectList projects={[project('JA', 'ja', {}, { description: '説明' })]} onDelete={() => undefined} />);
    expect(langOf(screen.getByText('説明'))).toBe('ja');
  });
});

describe('a project in the trash', () => {
  it('declares its language', async () => {
    await i18next.changeLanguage('fr');
    render(<TrashSection trash={{ retention_days: 30, projects: [trashed('JA', 'ja'), trashed('FR', 'fr'), trashed('NONE', null)] }} isAdmin={false} onChange={() => undefined} />);
    expect([screen.getByTestId('trash-JA'), screen.getByTestId('trash-FR'), screen.getByTestId('trash-NONE')].map((row) => langOf(row.querySelector('b')))).toEqual(['ja', null, null]);
  });
});
