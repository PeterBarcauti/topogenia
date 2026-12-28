// DocumentParts.tsx
// The parts of a document line: the icon of its medium (F-104), its name (a link that opens a new tab and names its host on hover, or its path on hover), the link to an address a project writes (a document, a rule), what is said under it (its medium first, Makigami M3, then its path or the host of its link, audit CYB-02), a pain point with its code, its status and its time lost, its action plan under it (annex B 4, plan 3.1); the name of a document, the description and the action of a pain point in the language the maps are shown in (3.6, lot 13).

import { AppWindow, File, FileSpreadsheet, FileText, Flame, Mail, Pencil, ScrollText, Shapes, X, type LucideIcon } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { facts, factSeparator, labelled } from '../../../shared/i18n/assembly.ts';
import { formatDay } from '../../../shared/i18n/formatDate.ts';
import type { ShownText } from '../../../shared/i18n/shownText.ts';
import { sentenceAround } from '../../../shared/i18n/taggedValue.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { TextShown } from '../../../shared/ui/TextShown.tsx';
import { webAddressOf, type Medium } from '../model/documents.ts';
import type { SheetText } from '../model/translated.ts';
import { useSheet } from '../SheetContext.tsx';
import { TextMarks } from '../translation/TextMarks.tsx';
import { useSheetTexts } from '../translation/useSheetTexts.ts';

type Document = Schema<'Document'>;

/** The icon of each medium of a document (F-104): in the sheet only, never on the diagram. */
const MEDIUM_ICONS: Readonly<Record<Medium, LucideIcon>> = {
  paper: ScrollText, email: Mail, spreadsheet: FileSpreadsheet, file: File, software: AppWindow, other: Shapes,
};

/** The icon at the head of a document line: its medium, named on hover, or the plain document while the medium is not given. */
export function DocumentIcon({ document }: { document: Document }) {
  const { t } = useTranslation();
  const medium = document.medium ?? null;
  if (medium === null) return <Icon icon={FileText} size={14} />;
  const label = t(`sheet.document.media.${medium}`);
  return (
    <span className="document-medium" role="img" aria-label={label} title={label} data-testid={`document-medium-${document.id}`}>
      <Icon icon={MEDIUM_ICONS[medium]} size={14} />
    </span>
  );
}

/**
 * The host a click on a web address opens, as the browser reads it (audit CYB-02): never the text before an at sign, a
 * numeric host in its four numbers, a name of another script in its form xn--; the address itself when the browser cannot
 * read it.
 */
function hostOf(address: string): string {
  try {
    return new URL(address).host;
  } catch {
    return address;
  }
}

/**
 * The name of a document in the language shown, its marks left to the line that shows it (they hold buttons, which no label
 * may); its identifier when a command beside it is named after the document too. A link names on hover the host it opens.
 */
export function DocumentName({ document, id, shown }: { document: Document; id?: string; shown: ShownText }) {
  const { t } = useTranslation();
  const address = webAddressOf(document);
  const name = <TextShown shown={shown} />;
  return address === null
    ? <span id={id} className="document-name" title={document.location ?? undefined}>{name}</span>
    : <AddressLink address={address} id={id} className="document-name" title={t('sheet.document.open_on', { host: hostOf(address) })} testId={`document-link-${document.id}`}>{name}</AddressLink>;
}

interface AddressLinkProps {
  readonly address: string;
  readonly children: ReactNode;
  readonly id?: string | undefined;
  readonly className?: string;
  readonly title?: string;
  readonly testId?: string;
}

/** A link to an address a project writes (a document, a rule), the only one of the screens: opened by the browser in a new tab on a click, which is given neither the window of the application nor where it comes from; the screen opens nothing itself. */
export function AddressLink({ address, children, id, className, title, testId }: AddressLinkProps) {
  return <a id={id} className={className} href={address} target="_blank" rel="noopener noreferrer" title={title} data-testid={testId}>{children}</a>;
}

/** The place of a document said under its name: its path, the host its link opens (audit CYB-02), nothing without either. */
function placeOf(document: Document): string | null {
  if (document.location !== null && document.location_type === 'path') return document.location;
  const address = webAddressOf(document);
  return address === null ? null : hostOf(address);
}

/** What is said under a document: the parts given first, its medium, then its path or the host of its link, its sharing and who declared it. */
export function useDocumentDetails(): (document: Document, ...before: (string | null)[]) => string {
  const { t } = useTranslation();
  const { nameOf } = useSheet();
  return (document, ...before) => facts([
    ...before,
    document.medium == null ? null : t(`sheet.document.media.${document.medium}`),
    placeOf(document),
    document.share_confirmed ? t('sheet.document.shared_short') : null,
    t('sheet.document.declared_by', { name: nameOf(document.created_by) }),
  ].filter((part): part is string => part !== null && part !== ''), t);
}

const given = (text: string | null | undefined): text is string => text != null && text !== '';

/**
 * The action plan of a pain point, on a line under it when one of its parts is given (Makigami M7; audit 3.1 V3, U3):
 * the action in the language shown, who carries it, the day it is due as the language of the interface writes it.
 */
function ActionPlanLine({ painPoint, text }: { painPoint: Schema<'PainPoint'>; text: SheetText }) {
  const { t, i18n } = useTranslation();
  const { action, owner, due_date: due } = painPoint;
  const parts: readonly (readonly [string, ReactNode])[] = [
    ...(given(action) ? [['action', <>
      {sentenceAround((value) => t('sheet.pain_point.plan_action', { action: value }), <TextShown shown={text.shown} />)}
      <TextMarks text={text} label={facts([painPoint.code, t('sheet.pain_point.action')], t)} />
    </>] as const] : []),
    ...(given(owner) ? [['owner', t('sheet.pain_point.plan_owner', { owner })] as const] : []),
    ...(given(due) ? [['due', t('sheet.pain_point.plan_due', { date: formatDay(due, i18n.language) })] as const] : []),
  ];
  if (parts.length === 0) return null;
  return (
    <p className="document-pain-plan" data-testid={`pain-point-plan-${painPoint.id}`}>
      {parts.map(([name, part], index) => <Fragment key={name}>{index > 0 && factSeparator(t)}{part}</Fragment>)}
    </p>
  );
}

/** A pain point: its code, its status among the seven, its description and the time it costs (B-4-77, B-4-80, B-4-81), its action plan under it. */
export function PainPointLine({ painPoint }: { painPoint: Schema<'PainPoint'> }) {
  const { t } = useTranslation();
  const { description, action } = useSheetTexts().painPoint(painPoint);
  return (
    <>
      <p className="document-pain" data-testid={`pain-point-${painPoint.id}`}>
        <Icon icon={Flame} size={12} />
        <strong>{painPoint.code}</strong>{factSeparator(t)}
        {sentenceAround((value) => labelled(t(`sheet.pain_point.statuses.${painPoint.status}`), value, t), <TextShown shown={description.shown} />)}
        <TextMarks text={description} label={painPoint.code} />
        {painPoint.lost_hours_per_month !== null && <>{factSeparator(t)}{t('sheet.pain_point.lost_short', { hours: painPoint.lost_hours_per_month })}</>}
      </p>
      <ActionPlanLine painPoint={painPoint} text={action} />
    </>
  );
}

/** Edit and remove a document declared by the step (B-4-70: Lucide icons in place of the characters of the 1.x), in the group of the commands of its line. */
export function DocumentButtons({ name, busy, onEdit, onRemove, testId }: { name: string; busy: boolean; onEdit: () => void; onRemove: () => void; testId: string }) {
  const { t } = useTranslation();
  return (
    <>
      <button type="button" className="icon-button" aria-label={t('sheet.document.edit', { name })} title={t('sheet.document.edit', { name })} disabled={busy}
        data-testid={`${testId}-edit`} onClick={onEdit}>
        <Icon icon={Pencil} size={14} />
      </button>
      <button type="button" className="icon-button" aria-label={t('sheet.document.remove', { name })} title={t('sheet.document.remove', { name })} disabled={busy}
        data-testid={`${testId}-remove`} onClick={onRemove}>
        <Icon icon={X} size={14} />
      </button>
    </>
  );
}
