import { verifiedReleases, type Movie } from './model';

/**
 * When A-List reads data again. Every trigger goes through these rules:
 *
 * 1. A list keeps the revision the server read it at. Library revisions cover only the
 *    caller's own films, shelf and settings; Discover revisions cover every film.
 * 2. Each minute, and on returning to the app, one small check compares revisions.
 *    Only a different revision, or a new release-market day, reloads the open list.
 * 3. A change made here reloads the library once. That answer carries the new revision.
 * 4. Opening a film reloads the library only when its place in the list may have changed.
 *    A saved film outside the loaded range asks for the revision first.
 * 5. The offline copy is downloaded only when its revision differs from the library's.
 */

/** A list shown again within this time needs no request. */
export const collectionFreshMs = 60_000;

export type Revisions = { library: string; catalogue: string };
export const validRevision = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);

/** Coalesce simultaneous browser events and skip recently refreshed views. */
export function refreshGate(
  work: () => Promise<void>,
  {
    now = Date.now,
    minAgeMs = collectionFreshMs,
    freshAt = now(),
  }: { now?: () => number; minAgeMs?: number; freshAt?: number } = {},
) {
  let lastSuccess = freshAt,
    pending: Promise<void> | null = null;
  return () => {
    if (pending) return pending;
    if (now() - lastSuccess < minAgeMs) return Promise.resolve();
    pending = Promise.resolve()
      .then(work)
      .then(() => {
        lastSuccess = now();
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  };
}

/** What a list offers to be checked: the revision it shows, and how to confirm or reload it. */
export type CheckedList = {
  /** Null when the list must be read again whatever the server's revision is. */
  known: () => string | null;
  confirm: () => void;
  refresh: (signal?: AbortSignal) => Promise<boolean>;
};

/** Failures and edits made during the check stay retryable, because only a list read moves `known`. */
export async function checkList(
  list: CheckedList,
  read: () => Promise<string>,
  signal?: AbortSignal,
) {
  const revision = await read();
  if (!validRevision(revision)) throw new Error('Invalid collection revision');
  if (revision === list.known()) return list.confirm();
  if (!(await list.refresh(signal))) throw new Error('Refresh did not complete');
}

const time = (value: string | null | undefined) => (value ? Date.parse(value) : 0);
const listing = (movie: Movie) =>
  JSON.stringify([
    movie.title,
    movie.theatrical || '',
    verifiedReleases(movie)
      .map((r) => [r.date, r.kind, r.confidence, r.platform || ''].join('|'))
      .sort(),
  ]);
/** Whether a film's place in a list, or the totals above it, may differ between two reads. */
export const listingChanged = (shown: Movie, latest: Movie) =>
  time(shown.watchedAt) !== time(latest.watchedAt) ||
  time(shown.downloadedAt) !== time(latest.downloadedAt) ||
  listing(shown) !== listing(latest);

/** The last library revision the server confirmed, and when. */
export type ConfirmedRevision = { revision: string; at: number };
