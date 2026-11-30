// SharingStatus.tsx
// The status of a project linked to its shared file, in the bar of the editor (ADR 129 point 14): the name of the file, the time of the last exchange, then « modified » and « changed elsewhere »; its tooltip says that Ctrl+S saves it. A component of presentation: the caller gives what it shows.

import { useTranslation } from 'react-i18next';
import { formatDate, localDay } from '../../../shared/i18n/formatDate.ts';

export interface SharingStatusProps {
  /** The name of the file, as its handle gives it. */
  readonly fileName: string;
  /** The time of the last exchange with the file, in universal time (`Z`). */
  readonly savedAt: string;
  /** The project changed since that exchange: the file is behind. */
  readonly modified: boolean;
  /** The stamp of the file is no longer the one of that exchange: a hint, the content hash decides at the next save. */
  readonly changedElsewhere: boolean;
  /** Now, to tell a time of today from one of another day. */
  readonly now?: Date;
}

/**
 * The text of the last exchange: its hour and minutes in the language of the interface and the local time of the browser,
 * with its day when it is not today (a project opened the day after its last save).
 */
function savedLabel(props: SharingStatusProps, language: string): { key: string; values: Record<string, string> } {
  const at = new Date(props.savedAt);
  const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }).format(at);
  if (localDay(at) === localDay(props.now ?? new Date())) return { key: 'sharing.status_saved', values: { file: props.fileName, time } };
  return { key: 'sharing.status_saved_on', values: { file: props.fileName, date: formatDate(props.savedAt, language), time } };
}

export function SharingStatus(props: SharingStatusProps) {
  const { t, i18n } = useTranslation();
  const saved = savedLabel(props, i18n.language);
  return (
    <span className="sharing-status muted" role="status" data-testid="sharing-status" title={t('sharing.status_help')}>
      <span data-testid="sharing-status-saved">{t(saved.key, saved.values)}</span>
      {props.modified && <span data-testid="sharing-status-modified">{` · ${t('sharing.status_modified')}`}</span>}
      {props.changedElsewhere && <span className="message-warning" data-testid="sharing-status-changed">{` · ${t('sharing.status_changed_elsewhere')}`}</span>}
    </span>
  );
}
