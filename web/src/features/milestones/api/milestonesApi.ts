// milestonesApi.ts
// The routes of the milestones, of the comparison of two states and of the export with its milestones (contract D, ADR 130): their types are those of the generated contract, their calls go through the typed client of the API; the names the screens and the presentation import stay the same.

import { api, type Schema } from '../../../api/client.ts';

/** The current state of the project, as a side of a comparison. */
export const CURRENT_STATE = 'current';

/** A state of the project: the current one, or the identifier of one of its milestones. */
export type StateRef = typeof CURRENT_STATE | (string & Record<never, never>);

/** A milestone (contract 1.1). */
export type MilestoneView = Schema<'MilestoneView'>;

/** Whether « before and after » is offered, and why not (contract 1.2): `not_a_target_state`, `target_without_origin`. */
export type BeforeAfter = Schema<'BeforeAfterView'>;

/** The milestones of a project and the usage of their bounds (contract 1.2). */
export type MilestonesView = Schema<'MilestonesView'>;

/** A side of a comparison (contract 1.3). */
export type StateSideView = Schema<'StateSideView'>;

/** The kinds of object compared, in the order of the host (contract 1.4). */
export type StateObject = Schema<'StateObject'>;

export type ChangeNature = Schema<'ChangeNature'>;

/** The key of a change, the same on both sides, without the prefix of a project (contract 1.5). */
export type ChangeKey = Schema<'ChangeKey'>;

/** A map by its designation: the number of its parent step, nothing for the root map (contract 1.5). */
export type MapRef = Schema<'MapRef'>;

/** A change as one side writes it (contract 1.5). */
export type ChangeSide = Schema<'ChangeSide'>;

/** A change between the two states (contract 1.4). */
export type StateChange = Schema<'StateChange'>;

export type ChangeCount = Schema<'ChangeCount'>;

/** The differences of two states, 2 000 at most, the counts whole (contract 1.4). */
export type StateDifference = Schema<'StateDifference'>;

/** The reply of a comparison (contract 1.8). */
export type StateComparisonView = Schema<'StateComparisonView'>;

/** The map of a side, read only; its identifiers change at every call (contract 1.9). */
export type StateMapView = Schema<'StateMapView'>;

/** The name and the note of a milestone set or renamed; a note null is none (contract 2.2, 2.3; the body of the rename has the same shape). */
export type MilestoneBody = Schema<'SetMilestoneBody'>;

/** The new project a milestone is opened as (contract 2.5). */
export type OpenMilestoneBody = Schema<'OpenMilestoneBody'>;

/** The body of the export: `with_milestones` always sent by the interface (contract 2.8, ADR 127). */
export type ExportBody = Schema<'ExportPackageBody'> & { readonly with_milestones: boolean };

const cancelled = (signal: AbortSignal | undefined) => (signal === undefined ? {} : { signal });

/** The milestones of a project (route 1). */
export const listMilestones = (projectId: string, signal?: AbortSignal): Promise<MilestonesView> =>
  api.get('/api/projects/{id}/milestones', { path: { id: projectId }, ...cancelled(signal) });

/** Sets a milestone (route 2): the list, the new one last. */
export const setMilestone = (projectId: string, body: MilestoneBody): Promise<MilestonesView> =>
  api.post('/api/projects/{id}/milestones', { path: { id: projectId }, body });

/** Renames a milestone with its version as If-Match (route 3). */
export const renameMilestone = (projectId: string, milestone: Pick<MilestoneView, 'id' | 'version'>, body: Schema<'RenameMilestoneBody'>): Promise<MilestonesView> =>
  api.put('/api/projects/{id}/milestones/{milestoneId}', { path: { id: projectId, milestoneId: milestone.id }, body, version: milestone.version });

/** Deletes a milestone with its version as If-Match (route 4). */
export const deleteMilestone = (projectId: string, milestone: Pick<MilestoneView, 'id' | 'version'>): Promise<MilestonesView> =>
  api.delete('/api/projects/{id}/milestones/{milestoneId}', { path: { id: projectId, milestoneId: milestone.id }, version: milestone.version });

/** Opens a milestone as a new project, for an administrator (route 5). */
export const openMilestone = (projectId: string, milestoneId: string, body: OpenMilestoneBody): Promise<Schema<'ImportedProject'>> =>
  api.post('/api/projects/{id}/milestones/{milestoneId}/open', { path: { id: projectId, milestoneId }, body });

/**
 * Compares two states (route 6); the indicators are asked unless told otherwise. The host reads `indicators` as a text
 * (`true` or `false`, contract 7), so that a value it refuses comes back as `VALEUR_INVALIDE` on its field.
 */
export const compareStates = (
  projectId: string, before: StateRef, after: StateRef, { indicators = true, signal }: { indicators?: boolean; signal?: AbortSignal } = {},
): Promise<StateComparisonView> =>
  api.get('/api/projects/{id}/comparison', { path: { id: projectId }, query: { before, after, indicators: String(indicators) }, ...cancelled(signal) });

/**
 * The map of a side (route 7): the root map without a parent step, else the map that details that step; the host reads
 * `parent_step` as a text (contract 7), the number written without a sign.
 */
export const stateMap = (projectId: string, state: StateRef, parentStep: number | null, signal?: AbortSignal): Promise<StateMapView> =>
  api.get('/api/projects/{id}/comparison/map', {
    path: { id: projectId }, query: { state, ...(parentStep === null ? {} : { parent_step: String(parentStep) }) }, ...cancelled(signal),
  });

/** What a package made with these options would leave out, counted before it is made (3.6, lot 13, cadrage 6.3). */
export const packageLeftOut = (projectId: string, body: ExportBody, signal: AbortSignal): Promise<Schema<'ExportLeftOutView'>> =>
  api.post('/api/projects/{id}/export/left-out', { path: { id: projectId }, body, signal });

/** Exports the project as a package (route modified): the archive. */
export const exportProject = (projectId: string, body: ExportBody): Promise<Blob> =>
  api.post('/api/projects/{id}/export', { path: { id: projectId }, body });
