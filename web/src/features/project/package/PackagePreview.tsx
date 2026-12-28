// PackagePreview.tsx
// What the preview of a package says before anything is written: counts, the languages left out (ADR 129 point 12), the addresses that reach another machine (audit CYB-02), people, code, what the import settles (spec 7.3, ADR 052).

import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { listed, sentences } from '../../../shared/i18n/assembly.ts';
import { nameIn } from '../../../shared/i18n/languageNames.ts';

export type Preview = Schema<'ImportPreview'>;

/** The key of the text of the code a new project would take. */
const CODE_TEXT: Readonly<Record<Schema<'CodeState'>, string>> = { free: 'package.code_free', taken: 'package.code_taken', in_trash: 'package.code_in_trash' };

/** The comments of presentation of the package and those the import leaves out (F-146), absent from a reply of an older host. */
type CommentCounts = { readonly presentation_comments?: number; readonly ignored_comments?: number };

/**
 * The addresses of its documents that reach another machine (audit CYB-02): all of them for a new project, those the
 * project does not carry yet for a replacement; absent from a reply of an older host.
 */
type RemoteCount = { readonly remote_locations?: number };

/**
 * The languages of the package that this installation does not configure, by their names in the language of the interface:
 * their texts are left out of a new project as of a replacement, so they are named before it is asked. Nothing without
 * any, nor from a reply of an older host. A shared file refuses them before this preview is shown (ADR 129 point 12).
 */
function LanguagesLeftOut({ languages }: { readonly languages: readonly string[] | undefined }) {
  const { t, i18n } = useTranslation();
  if (languages === undefined || languages.length === 0) return null;
  return (
    <p className="message-warning" data-testid="package-preview-languages">
      {t('files.insert_dropped', { languages: listed(languages.map((code) => nameIn(code, i18n.language)), t) })}
    </p>
  );
}

export function PackagePreview({ preview, replacing }: { preview: Preview; replacing: boolean }) {
  const { t } = useTranslation();
  const { counts, settlement } = preview;
  const released = settlement.released_lanes + settlement.released_steps > 0;
  const { presentation_comments: comments = 0, ignored_comments: ignored = 0 } = counts as typeof counts & CommentCounts;
  const { remote_locations: remote = 0 } = preview as Preview & RemoteCount;
  return (
    <section className="package-preview" aria-labelledby="package-preview-title" data-testid="package-preview">
      <h3 id="package-preview-title">{t('package.preview', { code: preview.package_code })}</h3>
      <p>{t('package.counts', { ...counts })}</p>
      <LanguagesLeftOut languages={preview.ignored_languages} />
      {remote > 0 && (
        <p className="message-warning" data-testid="package-preview-remote">
          {t(replacing ? 'package.remote_locations_new' : 'files.remote_locations', { count: remote })}
        </p>
      )}
      {comments > 0 && (
        <p data-testid="package-preview-comments">
          {ignored > 0 ? t('package.comments_ignored', { total: comments, count: ignored }) : t('package.comments', { total: comments })}
        </p>
      )}
      {/* A package without the people still carries the names written in the project (CONF-02): said with it, here and in the previews of a shared file. */}
      {!preview.with_people && <p data-testid="package-preview-no-people">{sentences([t('package.no_people'), t('package.people_kept')], t)}</p>}
      <p>{t('package.members_count', { count: preview.members })}</p>
      {preview.unknown_logins.length > 0 && <p>{t('package.unknown_logins', { logins: preview.unknown_logins.join(', ') })}</p>}
      {settlement.importer_added && <p>{t('package.importer_added')}</p>}
      {released && <p className="message-warning">{t('package.released', { lanes: settlement.released_lanes, steps: settlement.released_steps })}</p>}
      {replacing
        ? preview.trash_code !== null && <p data-testid="package-preview-trash">{t('package.trash_code', { code: preview.trash_code })}</p>
        : <p className={preview.code_state === 'free' ? '' : 'message-error'} data-testid="package-preview-code">{t(CODE_TEXT[preview.code_state], { code: preview.project_code })}</p>}
      {replacing && preview.classification != null && (
        <p className={preview.classification.changed ? 'message-warning' : ''} data-testid="package-preview-classification">
          {t('package.classification_after', { classification: t(`classification.${preview.classification.kept}`) })}
        </p>
      )}
    </section>
  );
}
