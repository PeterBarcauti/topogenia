// AssistantTranslation.tsx
// « Translate with the assistant », first in the dialog of the translations (ADR 083): the languages of the list, how far each is translated, one chosen and the whole project asked in it by batches, sheets included (lot 13), the automatic translations and those to review written again when asked, the whole project then, which the box says; the version of origin never changes.

import { useId, useState, type KeyboardEvent } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ownName, titleIn } from '../../shared/i18n/languageNames.ts';
import { coverageOf, type ProjectLanguages } from '../../shared/state/processLanguage.ts';
import { Button } from '../../shared/ui/Button.tsx';
import { coverageLine } from './LanguageCoverage.tsx';

export interface AssistantTranslationProps {
  /** The languages of the configuration, in its order. */
  readonly languages: readonly string[];
  readonly coverage: ProjectLanguages;
  /** The language chosen first: the one shown, or the one asked from the banner of the map. */
  readonly preselected?: string | undefined;
  readonly onTranslate: (language: string, scope: 'missing' | 'auto') => void;
}

/** How far an arrow goes in the languages (WAI-ARIA, radio group). */
const ARROWS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** The languages to choose from, one stop of the Tab key: an arrow goes to the next or the one before, around the ends, and chooses it. */
function LanguageRadios({ targets, coverage, chosen, onChoose }: { targets: readonly string[]; coverage: ProjectLanguages; chosen: string | null; onChoose: (code: string) => void }) {
  const { t, i18n } = useTranslation();
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = ARROWS[event.key];
    const next = step === undefined ? undefined : targets[(index + step + targets.length) % targets.length];
    if (step === undefined || next === undefined) return;
    event.preventDefault();
    onChoose(next);
    const beside = event.currentTarget.parentElement?.children[(index + step + targets.length) % targets.length];
    if (beside instanceof HTMLElement) beside.focus();
  };
  return (
    <div className="language-grid language-grid--compact" role="radiogroup" aria-label={t('translations.assistant_languages')}>
      {targets.map((code, index) => (
        <button key={code} type="button" role="radio" aria-checked={code === chosen} tabIndex={code === (chosen ?? targets[0]) ? 0 : -1} className="language-card"
          data-testid={`translations-assistant-${code}`} onClick={() => { onChoose(code); }} onKeyDown={(event) => { move(event, index); }}>
          <span className="language-card-own" lang={code}>{ownName(code)}</span>
          <span className="language-card-in">{titleIn(code, i18n.language)}</span>
          <span className="language-card-meter" aria-hidden="true"><span style={{ width: `${String(coverageOf(coverage, code))}%` }} /></span>
          <span className="language-card-percent">{coverageLine(coverage, code, i18n.language, t)}</span>
        </button>
      ))}
    </div>
  );
}

export function AssistantTranslation({ languages, coverage, preselected, onTranslate }: AssistantTranslationProps) {
  const { t } = useTranslation();
  const hint = useId();
  const targets = languages.filter((code) => code !== coverage.origin);
  const [chosen, setChosen] = useState<string | null>(preselected !== undefined && targets.includes(preselected) ? preselected : null);
  const [again, setAgain] = useState(false);
  return (
    <section className="translation-step translation-assistant" aria-labelledby="translations-assistant" data-testid="translations-assistant">
      <h3 id="translations-assistant" className="dialog-subtitle"><Sparkles size={16} aria-hidden="true" />{t('translations.assistant_title')}</h3>
      <p className="muted">{t('translations.assistant_help', { origin: ownName(coverage.origin) })}</p>
      <LanguageRadios targets={targets} coverage={coverage} chosen={chosen} onChoose={setChosen} />
      <label className="translation-assistant-again">
        <input type="checkbox" checked={again} aria-describedby={again ? hint : undefined} data-testid="translations-assistant-again" onChange={(event) => { setAgain(event.target.checked); }} />
        <span>{t('translations.run.scope_auto')}</span>
      </label>
      {/* A translation stopped goes on by « Resume » in the panel; started again from here with the box, it translates the whole project. */}
      {again && <p id={hint} className="muted" data-testid="translations-assistant-again-hint">{t('translations.run.scope_auto_hint')}</p>}
      <Button testId="translations-assistant-run" icon={Sparkles} variant="primary" disabled={chosen === null}
        onClick={() => { if (chosen !== null) onTranslate(chosen, again ? 'auto' : 'missing'); }}>
        {chosen === null ? t('translations.assistant_choose') : t('translations.assistant_run', { language: ownName(chosen) })}
      </Button>
    </section>
  );
}

/** The target languages of the workbook as boxes to tick: those already translated and the one shown ticked first (ADR 083). */
export function WorkbookLanguages({ languages, origin, chosen, disabled, onChange }: {
  languages: readonly string[]; origin: string; chosen: readonly string[]; disabled: boolean; onChange: (chosen: readonly string[]) => void;
}) {
  const { t } = useTranslation();
  const toggle = (code: string) => {
    onChange(chosen.includes(code) ? chosen.filter((other) => other !== code) : languages.filter((other) => other === code || chosen.includes(other)));
  };
  return (
    <fieldset className="workbook-languages" disabled={disabled} data-testid="translations-languages">
      <legend className="muted">{t('translations.languages')}</legend>
      {languages.filter((code) => code !== origin).map((code) => (
        <label key={code} className={`language-chip${chosen.includes(code) ? ' is-on' : ''}`}>
          <input type="checkbox" checked={chosen.includes(code)} data-testid={`translations-language-${code}`} onChange={() => { toggle(code); }} />
          <span lang={code}>{ownName(code)}</span>
        </label>
      ))}
    </fieldset>
  );
}
