// decisions.ts
// The rules of decision of the shared file, as pure functions (ADR 129 points 5, 7, 9 and 12): what saving does by what changed, what stops a save before it decides, what opening a file does and what relinking a project does; the languages left out are judged before anything else.

import type { FilePreview, OpenOutcome, RelinkOutcome, SaveOutcome } from './model.ts';

/** What the rules read of the preview of a file: the code it holds, the state of that code here, its hash and the languages left out. */
export type FileFacts = Pick<FilePreview, 'packageCode' | 'codeState' | 'contentSha256' | 'ignoredLanguages'>;

/** What the projects here say of the code a file holds, as the caller found it in the projects and the links of the browser. */
export interface LocalProject {
  /** A living project of that code exists here. */
  readonly exists: boolean;
  /** A project of that code is in the trash. */
  readonly inTrash: boolean;
  /** The project of that code is linked to this very file (judged by the browser, never by a name). */
  readonly linkedHere: boolean;
  /** The hash of the file is the one of the last exchange of the link. */
  readonly sameHash: boolean;
  /** The name of the other file the project is linked to, or `null` when it is linked to none (or to this one). */
  readonly otherFile: string | null;
  /** The project changed since the last exchange of the link. */
  readonly localChanged: boolean;
}

/** What stops a save, or a relink, before any decision: the languages left out first, then a file of another project. */
export type Refusal =
  | { readonly kind: 'refuse_languages'; readonly languages: readonly string[] }
  | { readonly kind: 'other_project'; readonly fileCode: string };

type LanguagesRefused = Extract<Refusal, { kind: 'refuse_languages' }>;

const languagesRefused = (file: FileFacts): LanguagesRefused | null =>
  file.ignoredLanguages.length > 0 ? { kind: 'refuse_languages', languages: [...file.ignoredLanguages] } : null;

/** The table of ADR 129 point 5: by whether the project changed and whether the file changed since the last exchange. */
export function saveOutcome(localChanged: boolean, fileChanged: boolean): SaveOutcome {
  if (localChanged) return fileChanged ? 'conflict' : 'write';
  return fileChanged ? 'offer_reload' : 'nothing';
}

/**
 * What stops « Save » once the file is read and previewed, before the table (ADR 129 point 5, step 5): a file that holds
 * languages left out here (writing over it would erase their texts from the file of all, reloading it would lose them),
 * then a file of another project (a code is never rewritten). `null`: the decision goes on.
 */
export function saveRefusal(file: FileFacts, projectCode: string): Refusal | null {
  return languagesRefused(file) ?? (file.packageCode === projectCode ? null : { kind: 'other_project', fileCode: file.packageCode });
}

/**
 * The table of ADR 129 point 7, after the languages: the first outcome that holds. A file is imported only when its code
 * is free both for the host and for the projects here, so that no import ever takes another code.
 */
export function openOutcome(file: FileFacts, local: LocalProject): OpenOutcome {
  const refused = languagesRefused(file);
  if (refused !== null) return refused;
  const inTrash = local.inTrash || file.codeState === 'in_trash';
  const exists = local.exists || file.codeState === 'taken';
  if (!exists && !inTrash) return { kind: 'import_and_link' };
  if (exists && local.linkedHere) {
    if (local.sameHash) return { kind: 'open' };
    return local.localChanged ? { kind: 'conflict' } : { kind: 'reload' };
  }
  if (exists) return { kind: 'ask_link_and_replace', otherFile: local.otherFile };
  return { kind: 'restore_or_erase_first' };
}

/** The order of ADR 129 point 9: the languages left out, a file of another project, then the same content or not. */
export function relinkOutcome(file: FileFacts, projectCode: string, projectHash: string): RelinkOutcome {
  const refused = saveRefusal(file, projectCode);
  if (refused !== null) return refused;
  return file.contentSha256 === projectHash ? { kind: 'same' } : { kind: 'differs' };
}
