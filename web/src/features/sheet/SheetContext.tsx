// SheetContext.tsx
// What the parts of the sheet panel share: the step and the project given by the map, the sheet read, the draft typed, the queue of its saving, the writes of the documents.

import { createContext, useContext } from 'react';
import type { Schema } from '../../api/client.ts';
import type { ShownText } from '../../shared/i18n/shownText.ts';
import type { Notifier } from '../../shared/ui/toasts.ts';
import type { LinkedImage } from '../map/documents/imageApi.ts';
import type { SheetMarks } from '../map/state/sheetMarks.ts';
import type { SheetDraft } from './model/draft.ts';
import type { AutoSave } from './state/autoSave.ts';

type SheetView = Schema<'SheetView'>;

/** The step whose sheet is open, as the map shows it: its code, its label and the name of its lane in the language shown. */
export interface SheetStep {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  readonly laneName: string;
  /** The name of the lane as it was entered: an actor that bears it follows its translations (3.6, lot 13); none where the map does not say. */
  readonly laneSourceName?: string | undefined;
  /** The language the label and the name of the lane are written in as shown (ADR 083), for the head to declare; none where the map does not say. */
  readonly labelLanguage?: string | null | undefined;
  readonly laneLanguage?: string | null | undefined;
  readonly assigneeUserId: string | null;
}

/** The project read by the map: its members, to name the people, and the label of its sharing group (B-4-69). */
export interface SheetProject {
  readonly members: readonly Schema<'MemberView'>[];
  readonly sharingGroupLabel: string | null;
}

/**
 * The sections that fold, in the order of the sheet (AR-91, essai J10): the key facts, the inputs, the procedure, the
 * outputs, the pain points of the step without a document (R10, drawn only when there is one), the tools.
 */
export type SheetSection = 'facts' | 'inputs' | 'procedure' | 'outputs' | 'pain_points' | 'tools' | 'rules';

/** The sections in the order they are drawn; the rules applied last (lot 4). */
export const SHEET_SECTIONS: readonly SheetSection[] = ['facts', 'inputs', 'procedure', 'outputs', 'pain_points', 'tools', 'rules'];

export interface SheetPanelProps {
  readonly step: SheetStep;
  /** The sheet read only whatever the rights of the person: the view in BPMN 2.0 changes nothing (ADR 106). */
  readonly readOnly?: boolean;
  /** Null while it is read, or when it could not be. */
  readonly project: SheetProject | null;
  /** The code of a step of the map, null for a step the map does not show. */
  readonly codeOf: (stepId: string) => string | null;
  readonly folded: Readonly<Record<SheetSection, boolean>>;
  readonly onFold: (section: SheetSection, folded: boolean) => void;
  /** Folds every section, or unfolds them all: the choice is kept for the sheets opened next, while the map stays open (essai J10). */
  readonly onFoldAll: (folded: boolean) => void;
  readonly onClose: () => void;
  /** The gauge of the step on the map, from each sheet read, without reading the map (B-4-50). */
  readonly onSummary: (summary: Schema<'SheetSummary'>) => void;
  /** The documents changed the flows, the pictograms and the gauges of other steps: the map is read again. */
  readonly onMapChanged: () => void;
  /** Gives the sheet to a person, or to nobody in particular; true once the map took it (B-4-15). */
  readonly onAssign: (userId: string | null) => Promise<boolean>;
  readonly notify: Notifier;
  /** The application runs on the computer of the user (desktop mode): the line of a document offers to show its folder (ADR 104); elsewhere the host has no such route. */
  readonly desktop?: boolean | undefined;
  /**
   * Opens the sheet of a step that receives a document of this one, its inputs unfolded for that opening, the caret in
   * the pain point of that document (F-118: a pain point is noted where it is suffered); none where the sheet stands alone.
   */
  readonly onReport?: ((stepId: string, documentId: string) => void) | undefined;
  /**
   * The document whose pain point takes the caret as the sheet is drawn, asked from the outputs of its producer; none
   * otherwise. Asked, the sheet opens on its form, where the field is, even when the free text is its only content (R4-01).
   */
  readonly painFocus?: string | null | undefined;
  /** The sheet is drawn, the caret given or no field there to take it: the request is forgotten (R4-10). */
  readonly onPainFocused?: (() => void) | undefined;
  /** The rule set the pills are read against (lot 4): its project, and the load offered to the facilitator; none where the sheet stands alone. */
  readonly rules?: SheetRulesLink | undefined;
  /**
   * The marks of the sheets of the map whose typing was lost (ADR 144): set and dropped by the panel of the step, read as
   * its sheet is read to open a marked step on its free text; none where the sheet stands alone, which opens as in 3.5.
   */
  readonly marks?: SheetMarks | undefined;
  /**
   * Asks the AI to sort the notes into the sections of the sheet, given the saving of the sheet to wait for first (ADR 144
   * point 1); none where the sheet stands alone, without the panel of the assistant of a map.
   */
  readonly onSortNotes?: ((save: AutoSave) => Promise<void>) | undefined;
  /** The language the maps of the project are shown in, for the texts of the sheet (3.6, lot 13); none where the sheet stands alone, which shows as it was written. */
  readonly translation?: SheetTranslationLink | undefined;
  /** The label of a step of the map in the language shown, null for a step the map does not show. */
  readonly labelOf?: ((stepId: string) => ShownText | null) | undefined;
  /** The images the map shows under the step, and what may be done with them (3.7, lot A); none where the sheet stands alone, which shows no image. */
  readonly images?: SheetImagesLink | undefined;
}

/**
 * What the map gives the sheet of its images (3.7, lot A, task A.9): those it shows under the step, the ones of the
 * documents the step receives included; whether the person may link them (the right on the structure, never in the view
 * in BPMN 2.0); the image the reading window shows under this step; and the gestures, each done by the map.
 */
export interface SheetImagesLink {
  readonly shown: readonly LinkedImage[];
  readonly write: boolean;
  /** The image read under this step, null when none is. */
  readonly read: string | null;
  /** Opens the reading window on an image. */
  readonly onRead: (imageId: string) => void;
  /** Links an image of the step to a document the step holds, or takes it back from its document (null), the image left under the step: the words of the refusal, null once done. */
  readonly onLink: (imageId: string, documentId: string | null) => Promise<string | null>;
  /** Asks for a new image for a document the step holds. */
  readonly onAdd: (documentId: string) => void;
}

/** What the map gives the sheet of its translations: the language shown, the one of the project, which its names of tools are written in, the languages a translation is typed in and those given a field at once, the way to another language. */
export interface SheetTranslationLink {
  readonly projectId: string;
  readonly language: string;
  readonly origin?: string | undefined;
  readonly languages: readonly string[];
  readonly preferred: readonly string[];
  readonly onShow: (language: string) => void;
}

/** What the map gives the sheet of its rule set: the project, whether the person may load a rules file, and how. */
export interface SheetRulesLink {
  readonly projectId: string;
  readonly canLoad: boolean;
  readonly onLoad: () => void;
}

export interface SheetValue {
  readonly props: SheetPanelProps;
  readonly view: SheetView;
  readonly draft: SheetDraft;
  /** The typing changed: shown at once, saved by the queue. */
  readonly edit: (draft: SheetDraft) => void;
  /** A sheet received: shown, its version kept, its gauge given to the map; the typing is left alone. */
  readonly apply: (view: SheetView) => void;
  readonly save: AutoSave;
  /**
   * A write of the documents, one at a time: it leaves once the one before is answered, its sheet applied, then the map
   * read again; false when refused, the message notified unless it is taken by `refused`.
   */
  readonly runDocument: (call: () => Promise<SheetView>, refused?: (message: string) => void) => Promise<boolean>;
  /** A write of the documents asked and not answered yet: the ticks and the buttons of the documents wait. */
  readonly documentBusy: boolean;
  /**
   * The sheet last received, drawn or not yet: a write that waited for another one reads its version there when it
   * leaves, the version that one gave back (audit 3.1 V3, U1).
   */
  readonly received: () => SheetView;
  /** The name of a person, « un ancien membre » for one who left the project. */
  readonly nameOf: (userId: string) => string;
  /** The message of the host that refused the rules of the sheet, said under their field until they change (lot 4). */
  readonly rulesRefusal: string | null;
}

/** The rights of a sheet read only. */
export const NO_RIGHT: Schema<'SheetPermissions'> = { fill: false, validate: false, request_clarification: false, assign: false };

/** The same sheet with nothing to fill nor to report: what is drawn in it reads its rights there; the translations keep theirs. */
export const asRead = (value: SheetValue): SheetValue => ({ ...value, props: { ...value.props, onReport: undefined }, view: { ...value.view, permissions: NO_RIGHT } });

export const SheetContext = createContext<SheetValue | null>(null);

/**
 * Whether the map opens the sheet of a step, to note a pain point there (F-118): not for an event or a gateway that
 * joins, which holds no sheet whatever it used before its type changed (R4-11), nor for a sheet the person may not fill
 * (audit 3.2). Given by the map from above the panel; every step where the sheet stands alone.
 */
export const ReportTargets = createContext<(stepId: string) => boolean>(() => true);

export function useSheet(): SheetValue {
  const value = useContext(SheetContext);
  if (value === null) throw new Error('useSheet outside SheetContext.');
  return value;
}
