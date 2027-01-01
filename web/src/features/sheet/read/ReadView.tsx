// ReadView.tsx
// The sheet for who may not fill it: its latest validated version, in the sections of the form, folded when it opens (essai J10): the key facts, only the fields filled; the documents used; the procedure numbered; the documents produced; the pain points of the step without a document (R10); the tools as pills, always in sight; the rules applied as pills (lot 4); the free text (annex B 4); each text typed in the language the maps are shown in, or marked with its own (3.6, lot 13).

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { formatDate } from '../../../shared/i18n/formatDate.ts';
import { useTextLanguage } from '../../../shared/i18n/textLanguage.ts';
import { TextShown } from '../../../shared/ui/TextShown.tsx';
import { StepImages } from '../documents/DocumentImages.tsx';
import { InputList } from '../documents/InputList.tsx';
import { OutputList } from '../documents/OutputList.tsx';
import { hasStepPainPoints, StepPainPoints } from '../documents/StepPainPoints.tsx';
import { FoldAll, FoldSection } from '../FoldSection.tsx';
import { inputGroups } from '../model/documents.ts';
import { durationText, factsText, leadTimeText } from '../model/durationText.ts';
import type { SheetTexts } from '../model/translated.ts';
import { Responsible } from '../Responsible.tsx';
import { SHEET_SECTIONS, useSheet, type SheetSection } from '../SheetContext.tsx';
import { SheetRules } from '../SheetRules.tsx';
import { ShownToolPills } from '../ToolPills.tsx';
import { hasMarks, TextMarks } from '../translation/TextMarks.tsx';
import { useSheetTexts } from '../translation/useSheetTexts.ts';
import { factSeparator } from '../../../shared/i18n/assembly.ts';

type SheetContent = Schema<'SheetContent'>;

/** A field the person typed, in the language shown, and what follows it: its marks, or the few words that say the actor follows its lane. */
function TypedField({ name, texts }: { name: 'actor' | 'purpose'; texts: SheetTexts }) {
  const { t } = useTranslation();
  const { view } = useSheet();
  const tag = useTextLanguage();
  const text = texts.field(name);
  if (text.shown.text === '') return null;
  const label = t(`sheet.${name}`);
  const follows = name === 'actor' && texts.followsLane && view.can_translate === true && texts.elsewhere;
  return (
    <div data-testid={`sheet-read-${name}`}>
      <dt>{label}</dt>
      <dd lang={tag(text.shown.language)}><bdi>{text.shown.text}</bdi></dd>
      {hasMarks(text) && <dd><TextMarks text={text} label={label} /></dd>}
      {follows && <dd className="field-hint">{t('sheet.translated.follows_lane')}</dd>}
    </div>
  );
}

/** The key facts filled, each under its name, the numbers as the language of the interface writes them; nothing for an empty one (B-4-58). */
function Fields({ content, texts }: { content: SheetContent; texts: SheetTexts }) {
  const { t, i18n } = useTranslation();
  const counted: readonly (readonly [string, string | null])[] = [
    ['frequency', content.frequency === null ? null : t(`map.frequencies.${content.frequency}`)], ['duration', durationText(content, t, i18n.language)],
    ['lead_time', leadTimeText(content, t, i18n.language)],
  ];
  return (
    <dl className="sheet-read-fields">
      <TypedField name="actor" texts={texts} />
      <TypedField name="purpose" texts={texts} />
      {counted.filter(([, value]) => value !== null && value !== '').map(([name, value]) => (
        <div key={name} data-testid={`sheet-read-${name}`}>
          <dt>{t(`sheet.${name}`)}</dt>
          <dd className={name === 'duration' ? 'duration-value' : undefined}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The procedure numbered, the tool and the nature muted, the checks in green (B-4-59); the text and the tool in the language shown, each with its marks, the nature a word of the interface. */
function ReadProcedure({ procedure, texts }: { procedure: SheetContent['procedure']; texts: SheetTexts }) {
  const { t } = useTranslation();
  return (
    <ol className="procedure-read" data-testid="sheet-read-procedure">
      {procedure.map((task, index) => {
        const [text, tool] = [texts.operation(index), texts.operationTool(index)];
        return (
          <li key={index} className={task.nature === 'check' ? 'is-check' : undefined}>
            <TextShown shown={text.shown} />
            <TextMarks text={text} label={t('sheet.operation.text', { n: index + 1 })} />
            {(tool !== null || task.nature !== null) && (
              <span className="field-hint">
                {tool !== null && <>{factSeparator(t)}<TextShown shown={tool.shown} /><TextMarks text={tool} label={tool.name} /></>}
                {task.nature !== null && `${factSeparator(t)}${t(`sheet.natures.${task.nature}`)}`}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** The inputs the step uses, the only ones a reader sees (B-4-77). */
const usedInputs = (view: Schema<'SheetView'>): number => inputGroups(view.inputs, false).length;

/** A list of documents in its section; the documents stay visible without a validated version (B-4-61), only the inputs used (B-4-77). */
function ReadDocuments({ section }: { section: 'inputs' | 'outputs' }) {
  const { t } = useTranslation();
  const { view } = useSheet();
  const count = section === 'inputs' ? usedInputs(view) : view.outputs.length;
  return (
    <FoldSection section={section} title={t(`sheet.${section}`)} summary={count === 0 ? t('sheet.empty') : t('sheet.documents', { count })}>
      {section === 'inputs' ? <InputList /> : <OutputList />}
    </FoldSection>
  );
}

/**
 * « Version validée le… par… », or « Aucune fiche validée… » (B-4-60). The sheet read only of a member who sees its draft
 * (the view in BPMN 2.0, ADR 106) shows that draft, said as a draft, never as the version validated before it, nor as no
 * sheet at all (audit of the copy 64, P1-03); one with nothing changed since its validation is that version. A notice may
 * lead it, for who reads it out of its language.
 */
export function ReadView({ notice }: { notice?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { view, nameOf } = useSheet();
  const texts = useSheetTexts();
  const lang = useTextLanguage();
  const rules = view.content.rule_ids ?? [];
  // A sheet never filled is no draft to show: it says it has no validated sheet yet; one that cites only a rule is (lot 4).
  const draft = view.is_draft && view.status !== 'validated' && (view.status !== 'empty' || rules.length > 0);
  const validated = draft ? null : view.validated;
  const shown = draft || validated !== null;
  const content = view.content;
  const freeText = texts.field('free_text');
  const tools = texts.tools();
  // The key facts in the head of their section: the frequency, the duration and the lead time, else the bounds of the duration, else the actor.
  const numbers = factsText(content, t, i18n.language) ?? durationText(content, t, i18n.language);
  const actor = texts.field('actor').shown;
  const facts = numbers ?? actor.text;
  const known = facts !== '' || (content.purpose ?? '') !== '';
  // The sections drawn, those « Tout déplier » acts on: the documents without a validated version too (B-4-61), both
  // lists when the step uses or produces one; the tools and the free text do not fold here.
  const documents = usedInputs(view) > 0 || view.outputs.length > 0;
  const drawn: Partial<Record<SheetSection, boolean>> = {
    facts: shown && known, inputs: documents, procedure: shown && content.procedure.length > 0, outputs: documents, pain_points: hasStepPainPoints(view),
  };
  const sections = SHEET_SECTIONS.filter((section) => drawn[section] === true);
  return (
    <div className="side-panel-body sheet-body sheet-read" data-testid="sheet-read">
      {notice}
      <Responsible />
      {draft && <p className="field-hint" data-testid="sheet-read-draft">{t('sheet.read_draft')}</p>}
      {!shown && <p className="sheet-empty" data-testid="sheet-read-empty">{t('sheet.read_empty')}</p>}
      {validated !== null && (
        <p className="field-hint" data-testid="sheet-read-validated">
          {t('sheet.read_validated', { date: formatDate(validated.validated_at, i18n.language), name: nameOf(validated.validated_by) })}
        </p>
      )}
      {sections.length > 0 && <FoldAll sections={sections} />}
      {drawn.facts === true && (
        <FoldSection section="facts" title={t('sheet.facts')} summary={numbers !== null || actor.text === '' ? facts : <TextShown shown={actor} />}>
          <Fields content={content} texts={texts} />
        </FoldSection>
      )}
      {documents && <ReadDocuments section="inputs" />}
      {drawn.procedure === true && (
        <FoldSection section="procedure" title={t('sheet.procedure')} summary={t('sheet.operations', { count: content.procedure.length })}>
          <ReadProcedure procedure={content.procedure} texts={texts} />
        </FoldSection>
      )}
      {documents && <ReadDocuments section="outputs" />}
      <StepImages />
      <StepPainPoints />
      {shown && tools.length > 0 && (
        <div className="sheet-read-tools" data-testid="sheet-read-tools">
          <strong>{t('sheet.tools')}</strong>
          <ShownToolPills tools={tools} />
        </div>
      )}
      {shown && rules.length > 0 && (
        <div className="sheet-read-tools sheet-read-rules" data-testid="sheet-read-rules">
          <strong>{t('sheet.rules')}</strong>
          <SheetRules ids={rules} editable={false} />
        </div>
      )}
      {shown && freeText.shown.text !== '' && (
        <div className="sheet-read-free" data-testid="sheet-read-free">
          <strong>{t('sheet.mode_free')}</strong>
          <TextMarks text={freeText} label={t('sheet.free_title')} />
          <p lang={lang(freeText.shown.language)} dir="auto">{freeText.shown.text}</p>
        </div>
      )}
    </div>
  );
}
