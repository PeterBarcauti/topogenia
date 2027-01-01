// CaptureDirectPane.tsx
// The direct way of the capture of a whiteboard, in its dialog: whether the AI provider of the settings reads a photo, and why not otherwise; the photos chosen, shown as they will leave (brought down, without the name of their file nor their metadata); the sentence that says what leaves and where to, in server mode through the server of the organisation, before the button that sends; the sending under way with the button that stops it; a file refused or a failure told with what to do next. Nothing leaves before « Envoyer » (capture directe, lot 13). A dialog may ask for its short texts (3.7, lot B): one line before the choice, the whole of what leaves folded under it, a closed way said in one sentence, an answer received said to a screen reader alone; where the photos go and what leaves stays whole above « Envoyer ».

import { useEffect, useRef } from 'react';
import { ImagePlus, Send, Square, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { aside, facts, sentences } from '../../../shared/i18n/assembly.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { destinationOf } from '../../assistant/assistantSettings.ts';
import { PHOTO_ACCEPT, PHOTO_BYTES_MAX, PHOTO_PIXELS_MAX, PHOTO_SIDE_MAX, type ImageEnv } from './captureImage.ts';
import { CaptureQuality } from './CaptureQuality.tsx';
import { useCaptureDirect, type Direct, type DirectFailure, type DirectPlace, type DirectProgress, type DirectStatus, type FileRefusal, type Photo } from './captureDirect.ts';
import type { Sending } from './useSending.ts';

/** The ceiling of the reply under which a large board may be cut short, in tokens. */
const LOW_CEILING = 8192;

/** The failures the capture tells in its own words; the others are told as the panel of the assistant tells them. */
const OWN_FAILURES = new Set(['model_no_images']);

type Text = ReturnType<typeof useTranslation>['t'];

/** Where the photos go, as the panel of the assistant says it, with the model when the settings name one. */
function whereOf(status: DirectStatus, t: Text): string {
  const destination = destinationOf(t, status.connector, status.region);
  return status.model === null || status.model === '' ? destination : aside(destination, status.model, t);
}

/** Why a file is not taken, with what to do. */
function refusalText(refusal: FileRefusal, status: DirectStatus, t: Text): string {
  if (refusal.kind === 'too_many') return t('capture.direct.file.too_many', { max: status.max_images });
  return t(`capture.direct.file.${refusal.kind}`, { name: refusal.name, megabytes: PHOTO_BYTES_MAX / (1024 * 1024), side: PHOTO_SIDE_MAX, megapixels: PHOTO_PIXELS_MAX / 1_000_000 });
}

/** How a sending failed, then that nothing is created and what to do; a refusal of the host in its own words. */
function failureText(failure: DirectFailure, t: Text): string {
  if (failure.code === 'cancelled') return t('capture.direct.failure.cancelled');
  const said = failure.message
    ?? (OWN_FAILURES.has(failure.code ?? '')
      ? t(`capture.direct.failure.${failure.code ?? ''}`)
      : t(`assistant.panel.failures.${failure.code ?? 'other'}`, { defaultValue: t('assistant.panel.failures.other') }));
  return sentences([said, t('capture.direct.failure.next')], t);
}

/** What the model does, and since when. */
function progressText(progress: DirectProgress, t: Text): string {
  const phase = progress.phase === 'writing' && progress.characters > 0
    ? t('assistant.panel.phases.writing_count', { count: progress.characters })
    : t(`assistant.panel.phases.${progress.phase}`, { defaultValue: t('assistant.panel.phases.waiting') });
  return facts([phase, t('assistant.panel.seconds', { count: progress.seconds })], t);
}

/** The photos ready, in the order they will be sent, each as it will leave, with the button that takes it away. */
function Photos({ direct, held }: { direct: Direct; held: boolean }) {
  const { t } = useTranslation();
  return (
    <ul className="capture-photos" data-testid="capture-direct-photos">
      {direct.photos.map((photo, index) => (
        <li key={photo.id}>
          {photo.url !== null && <img src={photo.url} alt="" />}
          <span>{t('capture.direct.photo', { number: index + 1, width: photo.width, height: photo.height })}</span>
          <button type="button" className="icon-button" disabled={held} aria-label={t('capture.direct.remove', { number: index + 1 })}
            title={t('capture.direct.remove', { number: index + 1 })} data-testid={`capture-direct-remove-${String(index + 1)}`} onClick={() => { direct.remove(photo.id); }}>
            <Icon icon={X} size={14} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The way open: the choice of the photos, what will leave and where to, the sending and its end. */
function Open({ direct, status, sending, brief }: { direct: Direct; status: DirectStatus; sending: boolean; brief: boolean }) {
  const { t } = useTranslation();
  const chooser = useRef<HTMLInputElement>(null);
  const where = whereOf(status, t);
  const count = direct.photos.length;
  return (
    <>
      <p className="muted" data-testid="capture-direct-help">{t(brief ? 'capture.brief.help' : 'capture.direct.help', { max: status.max_images })}</p>
      {brief && (
        <details className="capture-more" data-testid="capture-direct-more">
          <summary>{t('capture.brief.details')}</summary>
          <p className="muted">{t('capture.direct.help', { max: status.max_images })}</p>
        </details>
      )}
      {status.max_output_tokens < LOW_CEILING && <p className="message-warning" data-testid="capture-direct-ceiling">{t('capture.direct.low_ceiling')}</p>}
      <div className="file-choice">
        <Button testId="capture-direct-choose" icon={ImagePlus} variant="secondary" disabled={sending || count >= status.max_images}
          onClick={() => chooser.current?.click()}>{t('capture.direct.choose')}</Button>
        <input ref={chooser} type="file" accept={PHOTO_ACCEPT} multiple hidden disabled={sending} aria-label={t('capture.direct.choose')} data-testid="capture-direct-file"
          onChange={(event) => {
            // Emptied once read: the same file chosen again is read again.
            const input = event.target;
            void direct.choose([...(input.files ?? [])]);
            input.value = '';
          }} />
      </div>
      {direct.refusal !== null && <p className="message-error" role="alert" data-testid="capture-direct-refusal">{refusalText(direct.refusal, status, t)}</p>}
      {count > 0 && <Photos direct={direct} held={sending} />}
      <CaptureQuality photos={direct.photos} />
      {count > 0 && direct.progress === null && (
        <>
          <p data-testid="capture-direct-confirm">{t(status.via_server ? 'capture.direct.confirm_server' : 'capture.direct.confirm', { count, destination: where })}</p>
          <div className="file-choice">
            <Button testId="capture-direct-send" icon={Send} variant="secondary" disabled={sending} onClick={() => { void direct.sendAll(); }}>{t('capture.direct.send')}</Button>
          </div>
        </>
      )}
      {direct.progress !== null && (
        <div className="file-choice">
          <span role="status" data-testid="capture-direct-progress">{sentences([t(status.via_server ? 'capture.direct.sending_server' : 'capture.direct.sending', { destination: where }), progressText(direct.progress, t)], t)}</span>
          <Button testId="capture-direct-stop" icon={Square} variant="secondary" onClick={direct.stop}>{t('capture.direct.stop')}</Button>
        </div>
      )}
      {direct.failure !== null && (
        <div className="message-error" role="alert" data-testid="capture-direct-failure">
          <p>{failureText(direct.failure, t)}</p>
          {direct.failure.detail !== null && <p className="muted">{direct.failure.detail}</p>}
        </div>
      )}
      {direct.received && <p role="status" className={brief ? 'said-apart' : undefined} data-testid="capture-direct-received">{t('capture.direct.received')}</p>}
    </>
  );
}

/**
 * The photos the dialog was opened with (those joined to a request of the assistant, 3.7 lot D): taken once, when the
 * direct way is known open, as if the person had chosen them here; nothing leaves before « Envoyer ».
 */
function useOffered(direct: Direct, offered: readonly File[] | undefined): void {
  const waiting = useRef(offered ?? []);
  const { status, choose } = direct;
  useEffect(() => {
    if (status?.available !== true || waiting.current.length === 0) return;
    const files = waiting.current;
    waiting.current = [];
    void choose(files);
  }, [status, choose]);
}

/**
 * The pane. `sending` is the sending of the dialog, shared with « Créer le projet »: while the photos are sent the whole
 * dialog is held, and only « Annuler l'envoi » acts. `onReply` receives the text of the model, read as an answer pasted,
 * and the photos it was read from. `place` is the map and the step of a reading asked from a map (3.7, lot B). `brief`
 * asks for the short texts; `onKnown` is told once whether the way is open, so that a dialog folds its other way.
 */
export function CaptureDirectPane({ sending, onReply, images, photos, place, brief = false, onKnown }: {
  sending: Sending; onReply: (answer: string, read: readonly Photo[]) => void; images?: ImageEnv | undefined; photos?: readonly File[] | undefined; place?: DirectPlace | undefined;
  brief?: boolean | undefined; onKnown?: ((open: boolean) => void) | undefined;
}) {
  const { t } = useTranslation();
  const direct = useCaptureDirect(sending, onReply, images, place);
  useOffered(direct, photos);
  const { status } = direct;
  const known = status !== null ? status.available : direct.closed !== null ? false : null;
  useEffect(() => {
    if (known !== null) onKnown?.(known);
  }, [known, onKnown]);
  const closedKey = brief ? 'capture.brief.closed' : 'capture.direct.closed';
  return (
    <section data-testid="capture-direct">
      <p className="dialog-subtitle">{t('capture.direct.title')}</p>
      {direct.closed !== null && <p className="muted" data-testid="capture-direct-closed">{sentences([direct.closed, t('capture.direct.closed.next')], t)}</p>}
      {status !== null && !status.available && (
        <p className="muted" data-testid="capture-direct-closed">
          {t(`${closedKey}.${status.reason ?? 'no_provider'}`, { classification: t(`classification.${status.classification ?? 'internal'}`, { defaultValue: t('classification.internal') }), defaultValue: t(`${closedKey}.no_provider`) })}
        </p>
      )}
      {status?.available === true && <Open direct={direct} status={status} sending={sending.sending} brief={brief} />}
    </section>
  );
}
