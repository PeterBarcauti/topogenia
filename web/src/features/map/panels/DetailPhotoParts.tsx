// DetailPhotoParts.tsx
// The preview of « Détailler depuis une photo » (3.7, lot B), as the host gave it: the warning that a reading can be wrong, said where there is something read to check, the step aimed with its code, the counts, each lane read with the lane of the map it will be the copy of or said new, marked « à vérifier » by a sign and words, a board that is no process said, then what the writing replaces, and the points to check the answer flags.

import { useId } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { factSeparator } from '../../../shared/i18n/assembly.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { ReportLink } from '../../assistant/panel/ReportLink.tsx';
import { replacedCount } from './detailPhotoForm.ts';
import type { PhotoDetailPreview, PhotoLaneMatch } from './photoDetailContract.ts';

/** A notice that does not rest on its colour: a sign, then its words. */
function Notice({ testId, children }: { testId: string; children: string }) {
  return (
    <p className="photo-notice" data-testid={testId}>
      <Icon icon={TriangleAlert} size={16} />
      <span>{children}</span>
    </p>
  );
}

/** A lane read: the lane of the map it will be the copy of, or said new; then its mark, when it is to check. */
function Lane({ match }: { match: PhotoLaneMatch }) {
  const { t } = useTranslation();
  return (
    <li>
      {match.matched_name === null ? t('photo_detail.lane_new', { name: match.name }) : t('photo_detail.lane_matched', { name: match.name, matched: match.matched_name })}
      {match.needs_review && (
        <>
          {factSeparator(t)}
          <span className="photo-review"><Icon icon={TriangleAlert} size={14} />{t('photo_detail.lane_review')}</span>
        </>
      )}
    </li>
  );
}

/**
 * What the host would write. `process` is false for an answer that says the board is no process: said above what is
 * replaced, so that a detail is never replaced by notes without the person having read it. `direct` is true for an
 * answer the application asked a model for, which can be reported to the publisher (ADR 088).
 */
export function PhotoPreview({ preview, process, direct }: { preview: PhotoDetailPreview; process: boolean; direct: boolean }) {
  const { t } = useTranslation();
  const lanesId = useId();
  return (
    <div className="photo-preview" data-testid="photo-detail-preview">
      <p className="dialog-subtitle file-choice">{t('capture.preview')}{direct && <ReportLink />}</p>
      <p className="message-warning" data-testid="photo-detail-warning">{t('photo_detail.warning')}</p>
      <p data-testid="photo-detail-target">{t('photo_detail.target', { code: preview.step.code, label: preview.step.label })}</p>
      <p role="status">{t('files.insert_counts', { steps: preview.steps, lanes: preview.lanes, flows: preview.flows, maps: preview.maps, sheets: preview.sheets })}</p>
      {preview.lane_matches.length > 0 && (
        <>
          <p className="dialog-subtitle" id={lanesId}>{t('photo_detail.lanes')}</p>
          <ul className="photo-lanes" aria-labelledby={lanesId} data-testid="photo-detail-lanes">
            {preview.lane_matches.map((match, index) => <Lane key={index} match={match} />)}
          </ul>
        </>
      )}
      {!process && <Notice testId="photo-detail-not-process">{t('capture.not_process')}</Notice>}
      {replacedCount(preview) > 0 && <Notice testId="photo-detail-replaced">{t('photo_detail.replaced', { ...preview.replaced })}</Notice>}
      {preview.uncertainties.length > 0 && (
        <>
          <p className="dialog-subtitle">{t('capture.uncertainties')}</p>
          <ul className="uncertainties">{preview.uncertainties.map((text, index) => <li key={index}>{text}</li>)}</ul>
        </>
      )}
    </div>
  );
}
