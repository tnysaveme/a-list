import { validThrough } from './date-changes';
import { validMovieId } from './model';
export class InvalidRequest extends Error {}
export function settingsInput(body: Record<string, unknown>): boolean {
  if (typeof body.includeRumors !== 'boolean')
    throw new InvalidRequest('Choose whether to include unconfirmed dates.');
  return body.includeRumors;
}
export function dateChangesInput(body: Record<string, unknown>): string {
  if (!validThrough(body.through)) throw new InvalidRequest('Invalid date summary.');
  return body.through;
}
const libraryActions = [
  'add',
  'remove',
  'track',
  'watch',
  'unwatch',
  'download',
  'undownload',
] as const;
/** Undo may return original dates, only for the films it is adding back. */
function restoredDates(value: unknown, action: unknown, ids: string[]) {
  if (value === undefined) return undefined;
  if (action !== 'add' || !value || typeof value !== 'object' || Array.isArray(value))
    throw new InvalidRequest('Invalid library-state restoration');
  const entries = Object.entries(value);
  if (
    entries.length > ids.length ||
    entries.some(
      ([id, stamp]) =>
        !ids.includes(id) ||
        (stamp !== null &&
          (typeof stamp !== 'string' ||
            stamp.length > 64 ||
            !/^\d{4}-\d{2}-\d{2}T/.test(stamp) ||
            !Number.isFinite(Date.parse(stamp)))),
    )
  )
    throw new InvalidRequest('Invalid library-state restoration');
  return Object.fromEntries(
    entries.map(([id, stamp]) => [
      id,
      stamp === null ? null : new Date(stamp as string).toISOString(),
    ]),
  );
}
export function libraryInput(body: Record<string, unknown>) {
  const action = libraryActions.find((name) => name === body.action);
  if (!action) throw new InvalidRequest('Unknown library action');
  if (
    !Array.isArray(body.ids) ||
    !body.ids.length ||
    body.ids.length > 100 ||
    body.ids.some((id) => typeof id !== 'string' || !validMovieId(id))
  )
    throw new InvalidRequest('Choose between 1 and 100 valid films.');
  const watchedAt = restoredDates(body.watchedAt, action, body.ids),
    downloadedAt = restoredDates(body.downloadedAt, action, body.ids);
  return {
    action,
    ids: [...new Set(body.ids)] as string[],
    ...(watchedAt ? { watchedAt } : {}),
    ...(downloadedAt ? { downloadedAt } : {}),
  };
}
