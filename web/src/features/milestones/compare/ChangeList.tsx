// ChangeList.tsx
// The list of the differences in the panel of the comparison (contract 4.2, ADR 130): one folding group by kind, in the order received, with its counts; one line by change, a button named by its code and its nature, which shows the element on its side and on its map.

import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listed } from '../../../shared/i18n/assembly.ts';
import { useTextLanguage } from '../../../shared/i18n/textLanguage.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import type { ChangeNature, ChangeSide } from '../api/milestonesApi.ts';
import type { ChangeGroup, ChangeLine } from '../model/differences.ts';

/** What a line shows on a map: a step (that of the object), a lane, or a flow by its two steps; null for the project and the root map. */
export type ShowTarget =
  | { readonly kind: 'step'; readonly number: number }
  | { readonly kind: 'lane'; readonly number: number }
  | { readonly kind: 'flow'; readonly number: number; readonly target: number };

/** The element of a map a line shows, on its side. */
export function targetOf(line: ChangeLine): ShowTarget | null {
  const { key, object } = line.change;
  if (object === 'lane') return key.number === null ? null : { kind: 'lane', number: key.number };
  if (object === 'flow') return key.number === null || key.target === null ? null : { kind: 'flow', number: key.number, target: key.target };
  const written: ChangeSide | null = line.change[line.side];
  return written?.step === null || written?.step === undefined ? null : { kind: 'step', number: written.step };
}

/** The counts of a group in words, each written by its language: « 1 Ajout, 2 Modification », « 追加 1 件、変更 2 件 ». */
function countsText(group: ChangeGroup, t: (key: string, values?: Record<string, unknown>) => string): string {
  return listed(group.counts.map((count) => t(`comparison.count.${count.nature}`, { number: count.count })), t);
}

/** The name of the code of a line: that of its side, and « from … to … » for a flow or a use; the kind of object without a code. */
function codeName(line: ChangeLine, t: (key: string, options?: Record<string, unknown>) => string): string {
  if (line.code === null) return t(`comparison.object.${line.change.object}`);
  return line.targetCode === null ? line.code : t('comparison.codes', { from: line.code, to: line.targetCode });
}

/** The language of origin of each side of the comparison: the one the text of a line is written in (B8). */
export interface SideLanguages {
  readonly before: string;
  readonly after: string;
}

/** One change: its nature, its code, its text and the fields changed, in words. */
function Line({ line, language, onShow }: { line: ChangeLine; language: string; onShow: (line: ChangeLine) => void }) {
  const { t } = useTranslation();
  const tag = useTextLanguage();
  const nature = t(`comparison.nature.${line.nature}`);
  const fields = listed(line.change.fields.map((field) => t(`comparison.field.${field}`)), t);
  return (
    <li>
      <button type="button" className={`comparison-line comparison-line--${line.nature}`} data-testid={`comparison-line-${String(line.index)}`}
        aria-label={t('comparison.show', { code: codeName(line, t), nature })} onClick={() => { onShow(line); }}>
        <span className="comparison-line-nature">{nature}</span>
        {line.code !== null && (
          <span className="comparison-line-code">
            {line.code}
            {line.targetCode !== null && <><Icon icon={ArrowRight} size={12} />{line.targetCode}</>}
          </span>
        )}
        <span className="comparison-line-text" lang={tag(language)}>{line.text}</span>
        {fields !== '' && <span className="comparison-line-fields">{fields}</span>}
      </button>
    </li>
  );
}

/** A group of a kind: folded beyond the first one, its lines drawn only while it is open (2 000 lines at most). */
function Group({ group, first, languages, onShow }: { group: ChangeGroup; first: boolean; languages: SideLanguages | undefined; onShow: (line: ChangeLine) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(first);
  return (
    <details className="comparison-group" open={open} data-testid={`comparison-group-${group.object}`}
      onToggle={(event) => { setOpen(event.currentTarget.open); }}>
      <summary className="comparison-group-title">
        <span>{t(`comparison.object.${group.object}`)}</span>
        <span className="comparison-group-counts" data-testid={`comparison-counts-${group.object}`}>{countsText(group, t)}</span>
      </summary>
      {open && <ul className="comparison-lines">{group.lines.map((line) => <Line key={line.index} line={line} language={languages?.[line.side] ?? ''} onShow={onShow} />)}</ul>}
    </details>
  );
}

/** The groups of the list, in the order of the host; the text of a line declares the language of origin of its side, when it is given. */
export function ChangeList({ groups, languages, onShow }: { groups: readonly ChangeGroup[]; languages?: SideLanguages; onShow: (line: ChangeLine) => void }) {
  return <div className="comparison-list" data-testid="comparison-list">{groups.map((group, index) => <Group key={group.object} group={group} first={index === 0} languages={languages} onShow={onShow} />)}</div>;
}

/** The natures in the order the legend gives them. */
export const NATURES: readonly ChangeNature[] = ['added', 'changed', 'removed'];
