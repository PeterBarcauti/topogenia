// OtherDocumentsDialog.tsx
// « Autre… »: the outputs of the other steps of the map in a table, to tick the ones the step uses; they show in its inputs as coming from elsewhere (annex B 4); each in the language the maps are shown in (3.6, lot 13).

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type Schema } from '../../../api/client.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { shownText } from '../../../shared/i18n/shownText.ts';
import { useTextLanguage } from '../../../shared/i18n/textLanguage.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';
import { LackMark } from '../../../shared/ui/TextShown.tsx';
import { useSheet } from '../SheetContext.tsx';
import { DocumentName } from './DocumentParts.tsx';
import { NO_USE, tickDocument } from './documentWrites.ts';
import { factSeparator } from '../../../shared/i18n/assembly.ts';

type AvailableOutputs = Schema<'AvailableOutputsView'>;

/** The outputs offered, read once at the opening; a refusal is said, there and in the dialog, and leaves the table empty. */
function useAvailable(): { readonly groups: AvailableOutputs[] | null; readonly refusal: string | null; readonly mark: (documentId: string, used: boolean) => void } {
  const { props } = useSheet();
  const [groups, setGroups] = useState<AvailableOutputs[] | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const { step, notify } = props;
  useEffect(() => {
    let alive = true;
    api.get('/api/steps/{id}/documents/available', { path: { id: step.id } }).then((read) => {
      if (alive) setGroups(read);
    }, (failure: unknown) => {
      if (!alive) return;
      notify(messageOf(failure), 'error');
      setRefusal(messageOf(failure));
      setGroups([]);
    });
    return () => {
      alive = false;
    };
  }, [step.id, notify]);
  const mark = (documentId: string, used: boolean) => {
    setGroups((current) => current?.map((group) => ({
      ...group, documents: group.documents.map((offered) => (offered.document.id === documentId ? { ...offered, used } : offered)),
    })) ?? null);
  };
  return { groups, refusal, mark };
}

/** A tick uses the document with an empty use; an untick stops using it (B-4-64). */
export function OtherDocumentsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const sheet = useSheet();
  const tag = useTextLanguage();
  const { groups, refusal, mark } = useAvailable();
  const language = sheet.props.translation?.language;
  const tick = async (documentId: string, used: boolean) => {
    if (await tickDocument(sheet, documentId, used, NO_USE)) mark(documentId, used);
  };
  const rows = (groups ?? []).filter((group) => group.documents.length > 0);
  return (
    <Dialog title={t('sheet.document.other_title')} testId="other-documents" wide onClose={onClose}
      footer={<Button testId="other-documents-done" variant="primary" onClick={onClose}>{t('app.close')}</Button>}>
      <p className="field-hint">{t('sheet.document.other_help')}</p>
      {groups === null && <p className="field-hint">{t('app.loading')}</p>}
      {refusal !== null && <p className="field-error" role="alert">{refusal}</p>}
      {groups !== null && refusal === null && rows.length === 0 && <p className="sheet-empty" data-testid="other-documents-empty">{t('sheet.document.other_empty')}</p>}
      {rows.length > 0 && (
        <div className="table-scroll">
          <table className="documents-table" data-testid="other-documents-table">
            <thead><tr><th>{t('sheet.document.column_step')}</th><th>{t('sheet.document.column_document')}</th><th>{t('sheet.document.column_used')}</th></tr></thead>
            <tbody>
              {rows.flatMap((group) => {
                const producer = sheet.props.labelOf?.(group.producer.id) ?? shownText(group.producer.label, group.producer.source_language, null, undefined);
                return group.documents.map((offered, index) => {
                  const shown = shownText(offered.document.name, offered.document.source_language, language === undefined ? null : offered.translations[language], language);
                  return (
                    <tr key={offered.document.id}>
                      {index === 0 && (
                        <td rowSpan={group.documents.length} className="code">{group.producer.code}{factSeparator(t)}<bdi lang={tag(producer.language)}>{producer.text}</bdi></td>
                      )}
                      <td><DocumentName document={offered.document} shown={shown} /><LackMark shown={shown} /></td>
                      <td className="cell-check">
                        <input type="checkbox" checked={offered.used} disabled={sheet.documentBusy} aria-label={t('sheet.document.use', { name: shown.text })}
                          data-testid={`other-tick-${offered.document.id}`} onChange={(event) => void tick(offered.document.id, event.target.checked)} />
                      </td>
                    </tr>
                  );
                });
              })}
            </tbody>
          </table>
        </div>
      )}
    </Dialog>
  );
}
