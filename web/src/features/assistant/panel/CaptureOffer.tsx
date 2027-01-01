// CaptureOffer.tsx
// The offer of the capture of a whiteboard under the files of the field of the assistant: shown when an image is joined to the conversation, with the practice « create » or with no practice where only a creation can be asked, a plain rule decided in the page without asking a model; its button opens the capture with the images joined, which keeps the notes written outside the boxes as notes of the map (3.7, lot D).

import { Camera } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { extensionOf, type FileLabel, type JoinedFile } from './attachments.ts';
import type { Intent } from './assistantStore.ts';

/** The media type of an image joined, by the extension of its name: the capture reads the bytes, and refuses in its own words a format it does not take. */
const MEDIA: Readonly<Record<string, string>> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };

/**
 * The rule of the offer, the one the host follows to give the instruction of an image: at least one image joined to the
 * conversation, and either the practice « create », or no practice chosen where nothing but a creation can be asked
 * (`creates`: a project yet to create, a map without a step). Nothing else is read, and no model is asked.
 */
export function offersCapture(intent: Intent | null, files: readonly FileLabel[], creates = false): boolean {
  return (intent === 'create' || (creates && (intent === null || intent === 'free'))) && files.some((file) => file.kind === 'image');
}

/** The images joined to the request, as the files the capture takes: their bytes read back from the base64 the panel keeps, under their names. */
export function photosOf(files: readonly JoinedFile[]): File[] {
  return files.filter((file) => file.kind === 'image').map((file) => {
    const bytes = Uint8Array.from(atob(file.data), (character) => character.charCodeAt(0));
    return new File([bytes], file.name, { type: MEDIA[extensionOf(file.name)] ?? '' });
  });
}

export interface CaptureOfferProps {
  readonly intent: Intent | null;
  /** The files of the conversation: those of its former requests, then those joined to the next one. */
  readonly files: readonly JoinedFile[];
  /** Nothing but a creation can be asked here: a project yet to create, a map without a step. */
  readonly creates: boolean;
  readonly disabled: boolean;
  readonly onOpen: (photos: File[]) => void;
}

/** The line of the offer and its button; nothing when the rule does not hold. */
export function CaptureOffer({ intent, files, creates, disabled, onOpen }: CaptureOfferProps) {
  const { t } = useTranslation();
  if (!offersCapture(intent, files, creates)) return null;
  return (
    <div className="composer-hint composer-offer" data-testid="assistant-capture-offer">
      <span>{t('assistant.panel.capture_offer.text')}</span>
      <button type="button" className="reply-action" data-testid="assistant-capture-open" disabled={disabled} onClick={() => { onOpen(photosOf(files)); }}>
        <Icon icon={Camera} size={14} />{t('assistant.panel.capture_offer.open')}
      </button>
    </div>
  );
}
