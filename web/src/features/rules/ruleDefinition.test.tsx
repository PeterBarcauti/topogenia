// ruleDefinition.test.tsx
// The definition of a rule, the same in the panel and in the sheet: its texts in plain text (tags shown as they are, line breaks, tabs and leading spaces kept), each in its language, the fields left out by the source omitted.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { i18next, loadLanguage } from '../../shared/i18n/i18n.ts';
import type { Rule } from './model/rulesTypes.ts';
import { RuleDefinition } from './RuleDefinition.tsx';

/** The sheet of the rules without its comments, and the start of the interface that imports it. */
const SHEET = readFileSync(join(import.meta.dirname, '..', '..', 'styles', 'rules.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const MAIN = readFileSync(join(import.meta.dirname, '..', '..', 'main.tsx'), 'utf8');

const FULL: Rule = {
  id: 'PRET-001', status: 'approved', title: { language: 'fr', text: 'Prêt d’une <b>œuvre</b>' },
  text: { language: 'fr', text: '  Toute sortie demande un constat.\n\tSigné par les deux parties.\n<script>x</script>' },
  example: { language: 'en', text: 'A loan to another museum: one report before, one after.' },
  source_version: 2, approved_by: 'Conservation', approved_on: '2026-11-25', updated_on: '2026-11-26', url: 'https://localhost/regles/PRET-001',
  steps: [],
};

const BARE: Rule = {
  ...FULL, id: 'PRET-002', status: 'proposed', title: { language: 'und', text: 'Retour' }, text: { language: 'und', text: 'Le retour se constate.' },
  example: null, source_version: null, approved_by: null, approved_on: null, updated_on: null, url: null,
};

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the definition of a rule', () => {
  it('the texts are plain text, tags shown as they are, line breaks and leading spaces kept', () => {
    const { container } = render(<RuleDefinition rule={FULL} />);
    const text = screen.getByTestId('rule-text');
    expect(text.textContent).toBe(FULL.text.text);
    expect(text).toHaveClass('rule-as-written');
    expect(screen.getByTestId('rule-title').textContent).toBe('Prêt d’une <b>œuvre</b>');
    expect(container.querySelector('b, script')).toBeNull();
    expect([screen.getByTestId('rule-example'), screen.getByTestId('rule-title')].map((part) => part.classList.contains('rule-as-written'))).toEqual([true, true]);
  });

  it('the texts kept as written are so by the style sheet of the rules, which the interface loads', () => {
    const declared = [...SHEET.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((match) => (match[1] ?? '').split(',').map((part) => part.trim()).includes('.rule-as-written'))
      .map((match) => (match[2] ?? '').trim());
    expect(declared.some((body) => /(?:^|;)\s*white-space:\s*pre-wrap\s*(?:;|$)/.test(body))).toBe(true);
    expect(MAIN).toContain("import './styles/rules.css';");
  });

  it('shows the number, the state, the version, who approved and when, the update, the example and the address', () => {
    render(<RuleDefinition rule={FULL} />);
    const definition = screen.getByTestId('rule-definition');
    expect(screen.getByTestId('rule-id').textContent).toBe('PRET-001');
    expect(screen.getByTestId('rule-status')).toHaveTextContent('Approuvée');
    expect(definition).toHaveTextContent('Version 2');
    expect(definition).toHaveTextContent('Approuvée par Conservation le 25/11/2026');
    expect(definition).toHaveTextContent('Modifiée le 26/11/2026');
    expect(definition).toHaveTextContent('Exemple');
    expect(screen.getByRole('link', { name: FULL.url ?? '' })).toBeInTheDocument();
  });

  it('each text carries its language, und carries none', () => {
    const { unmount } = render(<RuleDefinition rule={FULL} />);
    expect(['rule-title', 'rule-text', 'rule-example'].map((id) => screen.getByTestId(id).getAttribute('lang'))).toEqual(['fr', 'fr', 'en']);
    unmount();
    render(<RuleDefinition rule={BARE} />);
    expect(['rule-title', 'rule-text'].map((id) => screen.getByTestId(id).hasAttribute('lang'))).toEqual([false, false]);
  });

  it('the fields that are null are left out', () => {
    render(<RuleDefinition rule={BARE} />);
    const definition = screen.getByTestId('rule-definition');
    expect(screen.getByTestId('rule-status')).toHaveTextContent('Proposée');
    for (const absent of ['Version', 'Approuvée', 'Modifiée', 'Exemple', 'Adresse']) expect(definition).not.toHaveTextContent(absent);
    expect([screen.queryByTestId('rule-example'), screen.queryByTestId('rule-address')]).toEqual([null, null]);
  });

  it('an approval without a day or without a name says what it has', () => {
    const { unmount } = render(<RuleDefinition rule={{ ...BARE, approved_on: '2026-11-25' }} />);
    expect(screen.getByTestId('rule-definition')).toHaveTextContent('Approuvée le 25/11/2026');
    unmount();
    render(<RuleDefinition rule={{ ...BARE, approved_by: 'Conservation' }} />);
    expect(screen.getByTestId('rule-definition')).toHaveTextContent('Approuvée par Conservation');
  });

  it('the head may be left to the row that shows it already', () => {
    render(<RuleDefinition rule={FULL} head={false} />);
    expect([screen.queryByTestId('rule-id'), screen.queryByTestId('rule-title')]).toEqual([null, null]);
    expect(screen.getByTestId('rule-text')).toBeInTheDocument();
  });

  it('a retired rule says it', async () => {
    await i18next.changeLanguage('en');
    render(<RuleDefinition rule={{ ...BARE, status: 'retired' }} />);
    expect(screen.getByTestId('rule-status')).toHaveTextContent('Retired');
  });
});

describe('the facts of the source of a rule, by the language of the screen (task 2.22, reprise c)', () => {
  afterEach(async () => {
    await i18next.changeLanguage('fr');
  });

  /** The line of the facts under the head of the rule: version, approval, update. */
  const factsOf = (container: HTMLElement) => container.querySelector('.rule-facts')?.textContent;

  it('a middle dot between spaces in French, as the 3.5 wrote it', () => {
    const { container } = render(<RuleDefinition rule={FULL} />);
    expect(factsOf(container)).toBe('Version 2 · Approuvée par Conservation le 25/11/2026 · Modifiée le 26/11/2026');
  });

  it('the Japanese middle dot without a space in Japanese', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    const { container } = render(<RuleDefinition rule={FULL} />);
    expect(factsOf(container)).toBe('バージョン 2・2026/11/25 に Conservation が承認・2026/11/26 に変更');
  });
});
