// PmapCreated.tsx
// The project made from a file: what it holds, the addresses that reach another machine, the points to check, the way to its map; shown after the opening of a file with points to check, and after every whiteboard capture (B-1.6-14 to 16, task 13.30).

import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { navigate, paths } from '../../../app/router.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Dialog } from '../../../shared/ui/Dialog.tsx';

export type Opened = Schema<'PmapOpened'>;

export const openMap = (opened: Opened) => {
  navigate(paths.map(opened.root_map_id));
};

/** The project made from a file with points to check or addresses that reach another machine: what it holds, the addresses, the points, the way to its map (B-1.6-14 to 16, pre-audit 68 P3-02). */
export function Created({ opened }: { opened: Opened }) {
  const { t } = useTranslation();
  const footer = <Button testId="pmap-created-open" variant="primary" onClick={() => { openMap(opened); }}>{t('files.open_map')}</Button>;
  return (
    <Dialog title={t('files.created_title')} testId="pmap-created" onClose={() => { openMap(opened); }} footer={footer}>
      <p role="status">{t('files.created_summary', { steps: opened.steps, lanes: opened.lanes, flows: opened.flows, maps: opened.maps })}</p>
      {opened.remote_locations > 0 && <p className="message-warning" data-testid="pmap-created-remote">{t('files.remote_locations', { count: opened.remote_locations })}</p>}
      {opened.uncertainties.length > 0 && (
        <>
          <p className="dialog-subtitle">{t('files.uncertainties')}</p>
          <ul className="uncertainties">{opened.uncertainties.map((text, index) => <li key={index}>{text}</li>)}</ul>
        </>
      )}
    </Dialog>
  );
}
