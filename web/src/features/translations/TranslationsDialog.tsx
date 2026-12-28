// TranslationsDialog.tsx
// The translations of a project: by the assistant into one language of the list (ADR 083), or by an Excel workbook in three steps: download the texts of the part of the project and of the languages chosen with the glossary, have them completed or correct them, bring the workbook back and read the report (annex B 5, ADR 065; lot 13, cadrage 6.2).

import { useRef, useState, type ChangeEvent } from 'react';
import { ClipboardCopy, FileDown, FileUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui/Button.tsx';
import { Dialog } from '../../shared/ui/Dialog.tsx';
import { WORKBOOK_TYPE } from '../../shared/download.ts';
import { isTranslatedInto, type ProjectLanguages } from '../../shared/state/processLanguage.ts';
import { AssistantTranslation, WorkbookLanguages } from './AssistantTranslation.tsx';
import { ContentChoice, GlossaryField, ScopeChoice, StatusLine } from './DialogParts.tsx';
import { ImportReport, RowFaults } from './ImportReport.tsx';
import { CoverageTable } from './LanguageCoverage.tsx';
import { OriginLanguageChoice, OriginLanguageConfirm, translatedOf, useCommentGaps, useOriginChange } from './OriginLanguage.tsx';
import { useGlossary, type Status } from './useGlossary.ts';
import { useWorkbook, type DownloadChoice } from './useWorkbook.ts';

export interface TranslationsDialogProps {
  readonly project: { readonly id: string; readonly code: string };
  /** The configured languages, among which the workbook and the assistant translate. */
  readonly languages: readonly string[];
  /** The language of origin of the project and how far each language is written (ADR 083). */
  readonly coverage: ProjectLanguages;
  /** The language shown, chosen first; the one asked from the banner of the map, if any. */
  readonly preselected?: string | undefined;
  /** Asks the assistant for the whole process in a language; none hides the choice. */
  readonly onAssistant?: ((language: string, scope: 'missing' | 'auto') => void) | undefined;
  /** Reads the map again once translations are saved (B-5-24: 1.x `projet.recharger()`). */
  readonly onImported: () => void;
  /** What follows a change of the language of origin (ADR 100); none hides the choice. */
  readonly onOriginChanged?: ((language: string) => void) | undefined;
  readonly onClose: () => void;
}

/** The languages ticked first for the workbook: those already translated, be it on a sheet or a note alone, and the one shown (ADR 083). */
function firstTargets(languages: readonly string[], coverage: ProjectLanguages, preselected: string | undefined): string[] {
  return languages.filter((code) => code !== coverage.origin && (isTranslatedInto(coverage, code) || code === preselected));
}

/** A dialog wide: the assistant first, then the workbook in three steps (B-5-02), for who may translate the project (B-5-01). */
export function TranslationsDialog({ project, languages, coverage, preselected, onAssistant, onImported, onOriginChanged, onClose }: TranslationsDialogProps) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<DownloadChoice>({ scope: 'missing', content: 'all' });
  const [status, setStatus] = useState<Status | null>(null);
  // The language asked as the new language of origin, while its confirmation is shown in place of the dialog.
  const [asked, setAsked] = useState<string | null>(null);
  // What lacks is read again after an import and after a refused change: the comments here, the map by the screen.
  const [round, setRound] = useState(0);
  const reread = () => {
    setRound((current) => current + 1);
    onImported();
  };
  const gaps = useCommentGaps(project.id, onOriginChanged === undefined ? [] : translatedOf(languages, coverage), round);
  const origin = useOriginChange(project.id, setStatus, (language) => onOriginChanged?.(language), reread);
  const [targets, setTargets] = useState<readonly string[]>(() => firstTargets(languages, coverage, preselected));
  const glossary = useGlossary(project.id, setStatus);
  // The columns of the workbook: the language of origin and the languages ticked, in the order of the configuration.
  const columns = languages.filter((code) => code === coverage.origin || targets.includes(code));
  const steps = useWorkbook({ project, languages: columns, glossary, onStatus: setStatus, onImported: reread });
  const chooser = useRef<HTMLInputElement>(null);
  const chosen = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file !== undefined) void steps.importWorkbook(file);
  };
  const footer = <Button testId="translations-done" variant="secondary" onClick={onClose}>{t('app.close')}</Button>;
  if (asked !== null) {
    return (
      <OriginLanguageConfirm language={asked} origin={coverage.origin} busy={origin.busy} onCancel={() => { setAsked(null); }}
        onConfirm={() => void origin.change(asked).then(() => { setAsked(null); })} />
    );
  }
  return (
    <Dialog title={t('translations.title')} testId="translations" onClose={onClose} footer={footer} wide>
      {onAssistant !== undefined && <AssistantTranslation languages={languages} coverage={coverage} preselected={preselected} onTranslate={onAssistant} />}
      <h3 className="dialog-subtitle translation-workbook">{t('translations.workbook_title')}</h3>
      <p className="muted">{t('translations.help')}</p>
      <section className="translation-step" aria-labelledby="translations-step1">
        <h3 id="translations-step1" className="dialog-subtitle">{t('translations.step1')}</h3>
        <WorkbookLanguages languages={languages} origin={coverage.origin} chosen={targets} disabled={steps.busy} onChange={setTargets} />
        <CoverageTable coverage={coverage} languages={targets} />
        <ContentChoice content={choice.content} disabled={steps.busy} onChange={(content) => { setChoice({ ...choice, content }); }} />
        <ScopeChoice scope={choice.scope} disabled={steps.busy} onChange={(scope) => { setChoice({ ...choice, scope }); }} />
        <GlossaryField glossary={glossary} busy={steps.busy} />
        <Button testId="translations-download" icon={FileDown} variant="primary" disabled={steps.busy || targets.length === 0} onClick={() => void steps.downloadWorkbook(choice)}>
          {t('translations.download')}
        </Button>
      </section>
      <section className="translation-step" aria-labelledby="translations-step2">
        <h3 id="translations-step2" className="dialog-subtitle">{t('translations.step2')}</h3>
        <p className="muted">{t('translations.step2_help', { sheet: t('translations.sheet_instruction') })}</p>
        <p className="muted">{t('translations.corrections_help')}</p>
        {choice.scope !== 'missing' && targets.some((code) => (coverage.stale?.[code] ?? 0) > 0) && <p className="muted" data-testid="translations-review-help">{t('translations.review_help')}</p>}
        <Button testId="translations-copy" icon={ClipboardCopy} variant="secondary" onClick={() => { steps.copyInstruction(choice); }}>{t('translations.copy_instruction')}</Button>
      </section>
      <section className="translation-step" aria-labelledby="translations-step3">
        <h3 id="translations-step3" className="dialog-subtitle">{t('translations.step3')}</h3>
        <Button testId="translations-import" icon={FileUp} variant="secondary" disabled={steps.busy} onClick={() => chooser.current?.click()}>
          {t('translations.import')}
        </Button>
        <input ref={chooser} type="file" accept={`.xlsx,${WORKBOOK_TYPE}`} hidden aria-label={t('translations.import')} data-testid="translations-file" onChange={chosen} />
      </section>
      {onOriginChanged !== undefined && <OriginLanguageChoice languages={languages} coverage={coverage} gaps={gaps} onMake={setAsked} />}
      {status !== null && <StatusLine status={status} />}
      {steps.rowErrors.length > 0 && <RowFaults faults={steps.rowErrors} />}
      {steps.report !== null && <ImportReport {...steps.report} />}
    </Dialog>
  );
}
