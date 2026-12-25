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
 * 6. A list read earlier today is shown at once when it is opened again. If a minute has passed
 *    it is then checked like the open list (rule 2); after a change made here it is read again.
 * 7. Once the page is idle, the lists one tap away are read ahead: once per visit, and again when
 *    a change clears them. Data Saver turns this off.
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
  /** What the list still needs now that it is on screen. */
  due: () => ListDue;
};

export type ListDue = 'nothing' | 'check' | 'read';
/**
 * A list without a revision is always read before it is shown, so it is never due.
 * `at` is zero after a change made here that may have moved the list's films. */
export function listDue(
  list: { revision: string | null; at: number; day: string },
  confirmed: ConfirmedRevision | null,
  today: string,
  now = Date.now(),
): ListDue {
  if (!list.revision) return 'nothing';
  if (!list.at || list.day !== today) return 'read';
  const same = confirmed?.revision === list.revision;
  // The server has already named a newer revision than the one this list was read at.
  if (confirmed && !same && confirmed.at > list.at) return 'read';
  const at = same ? Math.max(list.at, confirmed.at) : list.at;
  return now - at < collectionFreshMs ? 'nothing' : 'check';
}

/** Brings a list that was shown from memory up to date behind the scenes. */
export async function catchUp(
  list: CheckedList,
  read: () => Promise<string>,
  signal?: AbortSignal,
) {
  const due = list.due();
  if (due === 'check') await checkList(list, read, signal);
  else if (due === 'read') await list.refresh(signal);
}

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
