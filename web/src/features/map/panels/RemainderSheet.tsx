// RemainderSheet.tsx
// The sheet of the dissolved step in its remainder, read only, as the viewer may see it: its fields, its duration with its bounds and its lead time as the sheet read shows them, its procedure, its free text, the rules it cites as pills, without definition (annex B 2.9, B-8.1-18; lot 4); its texts in the language the map is shown in, or marked with their own (3.6, lot 13).

import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { isShownElsewhere, shownText, type ShownText } from '../../../shared/i18n/shownText.ts';
import { useTextLanguage } from '../../../shared/i18n/textLanguage.ts';
import { LackMark, TextShown } from '../../../shared/ui/TextShown.tsx';
import { durationText, leadTimeText } from '../../sheet/model/durationText.ts';
import { shownTools } from '../../sheet/model/translated.ts';
import { useRules } from '../../rules/useRules.ts';
import { RulePills } from '../../sheet/RulePills.tsx';
import { factSeparator } from '../../../shared/i18n/assembly.ts';

/** The key facts of the sheet, as the language of the interface writes them, nothing for an empty one, the duration and the lead time written by the same code as the sheet read (Makigami M5; audit 3.1 V3, U8). */
function useFacts(content: Schema<'SheetContent'> | null): [string, string][] {
  const { t, i18n } = useTranslation();
  if (content === null) return [];
  const facts: [string, string | null][] = [
    ['frequency', content.frequency === null ? null : t(`map.frequencies.${content.frequency}`)], ['duration', durationText(content, t, i18n.language)], ['lead_time', leadTimeText(content, t, i18n.language)],
  ];
  return facts.filter((fact): fact is [string, string] => fact[1] !== null && fact[1].trim() !== '');
}

/** The fields the person typed, not empty, each in the texts it shows: one, or the tools one by one where some may lack a translation. */
function typedFields(sheet: Schema<'RemainderSheetView'>, translation: Schema<'SheetTranslationView'> | undefined, language: string | undefined): [string, readonly ShownText[]][] {
  const { content, language: source } = sheet;
  const fields = (['actor', 'purpose', 'tools'] as const).map((name): [string, readonly ShownText[]] => {
    const text = content[name]?.trim() ?? '';
    if (text === '') return [name, []];
    return [name, name === 'tools' && isShownElsewhere(source, language) ? shownTools(text, source, translation?.tools, language).map((tool) => tool.shown) : [shownText(text, source, translation?.[name], language)]];
  });
  return fields.filter(([, texts]) => texts.length > 0);
}

/** A field typed: its language declared once when it holds one text, by each otherwise. */
function TypedField({ name, texts }: { name: string; texts: readonly ShownText[] }) {
  const { t } = useTranslation();
  const tag = useTextLanguage();
  const [first] = texts;
  return (
    <div>
      <dt>{t(`frame.fields.${name}`)}</dt>
      {texts.length === 1 && first !== undefined
        ? <dd lang={tag(first.language)}><bdi>{first.text}</bdi><LackMark shown={first} /></dd>
        : <dd>{texts.map((shown, index) => <Fragment key={index}>{index > 0 && factSeparator(t)}<TextShown shown={shown} /><LackMark shown={shown} /></Fragment>)}</dd>}
    </div>
  );
}

/** The procedure, each operation with its tool: the list declares the language of the sheet read in its own, each text its own otherwise. */
function Procedure({ sheet, translation, language }: { sheet: Schema<'RemainderSheetView'>; translation: Schema<'SheetTranslationView'> | undefined; language: string | undefined }) {
  const { t } = useTranslation();
  const tag = useTextLanguage();
  const elsewhere = isShownElsewhere(sheet.language, language);
  const piece = (text: string, given: Schema<'TextTranslationView'> | null | undefined) => {
    const shown = shownText(text, sheet.language, given, language);
    return elsewhere ? <><TextShown shown={shown} /><LackMark shown={shown} /></> : <bdi>{text}</bdi>;
  };
  return (
    <ol lang={elsewhere ? undefined : tag(sheet.language)}>
      {sheet.content.procedure.map((task, index) => (
        <li key={index}>
          {piece(task.text, translation?.procedure[index]?.text)}
          {task.tool !== null && <>{factSeparator(t)}{piece(task.tool, translation?.procedure[index]?.tool)}</>}
        </li>
      ))}
    </ol>
  );
}

/** Nothing when the viewer may see no content of it (spec 5.6 point 1: a reader without validated version sees an empty sheet). */
export function RemainderSheet({ sheet, projectId = null, language }: { sheet: Schema<'RemainderSheetView'> | null; projectId?: string | null; language?: string }) {
  const { t } = useTranslation();
  const tag = useTextLanguage();
  // The pills in the state of the rule set read (lot 4), without definition: the frozen sheet is read only.
  const { view } = useRules((sheet?.content.rule_ids ?? []).length > 0 ? projectId : null, language);
  const known = (id: string) => { const rule = view?.rules.find((candidate) => candidate.id === id); return rule === undefined ? undefined : { id, title: rule.title.text, status: rule.status }; };
  const content = sheet?.content ?? null;
  const facts = useFacts(content);
  if (sheet === null || content === null) return null;
  const translation = isShownElsewhere(sheet.language, language) ? sheet.translations?.[language] : undefined;
  const typed = typedFields(sheet, translation, language);
  const written = content.free_text?.trim() ?? '';
  const freeText = shownText(written, sheet.language, translation?.free_text, language);
  const rules = content.rule_ids ?? [];
  if (typed.length + facts.length + content.procedure.length + rules.length === 0 && written === '') return null;
  return (
    <section className="remainder-section remainder-sheet" data-testid="remainder-sheet">
      <h3>{t('frame.sheet')}</h3>
      {typed.length + facts.length > 0 && (
        <dl>
          {typed.map(([name, texts]) => <TypedField key={name} name={name} texts={texts} />)}
          {facts.map(([name, text]) => (
            <div key={name}>
              <dt>{t(`frame.fields.${name}`)}</dt>
              <dd className={name === 'duration' ? 'duration-value' : undefined}>{text}</dd>
            </div>
          ))}
        </dl>
      )}
      {content.procedure.length > 0 && (
        <>
          <h4>{t('frame.procedure')}</h4>
          <Procedure sheet={sheet} translation={translation} language={language} />
        </>
      )}
      {written !== '' && <><LackMark shown={freeText} /><p className="remainder-free-text" lang={tag(freeText.language)} dir="auto">{freeText.text}</p></>}
      {rules.length > 0 && (
        <div className="remainder-rules" data-testid="remainder-rules">
          <h4>{t('sheet.rules')}</h4>
          <RulePills ids={rules} known={known} />
        </div>
      )}
    </section>
  );
}
