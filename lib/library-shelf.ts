import { applyLibraryBatch } from './library-batch';
import type { Movie } from './model';

/** Each saved film sits on one shelf. Only To Watch feeds the release calendar. */
export type Shelf = 'watchlist' | 'downloaded' | 'watched';
export type ShelfMark = Exclude<Shelf, 'watchlist'>;
export type ShelfDates = { watchedAt: string | null; downloadedAt: string | null };
export type ShelfChange = { mark: ShelfMark; on: boolean };
export type Stamps = Record<string, string | null>;
export type LibraryState = {
  membership: Record<string, boolean>;
  watched: Stamps;
  downloaded: Stamps;
};

export const markDate = { watched: 'watchedAt', downloaded: 'downloadedAt' } as const;
export const shelfAction = ({ mark, on }: ShelfChange) =>
  mark === 'watched' ? (on ? 'watch' : 'unwatch') : on ? 'download' : 'undownload';

/** Watched wins, so a film that was downloaded first returns to Downloaded when unwatched. */
export const shelfOf = (dates: Partial<ShelfDates>): Shelf =>
  dates.watchedAt ? 'watched' : dates.downloadedAt ? 'downloaded' : 'watchlist';
export const shelfForFilter = (filter: string): Shelf =>
  filter === 'watched' || filter === 'downloaded' ? filter : 'watchlist';

/** Personal state in one place: tracking always follows the shelf. Omitted dates are kept. */
export function withShelf<T extends Pick<Movie, 'watchedAt' | 'downloadedAt'>>(
  movie: T,
  saved: boolean,
  dates: Partial<ShelfDates> = {},
): T & ShelfDates & { saved: boolean; tracked: boolean } {
  const watchedAt =
      (saved && (dates.watchedAt === undefined ? movie.watchedAt : dates.watchedAt)) || null,
    downloadedAt =
      (saved && (dates.downloadedAt === undefined ? movie.downloadedAt : dates.downloadedAt)) ||
      null;
  return {
    ...movie,
    saved,
    watchedAt,
    downloadedAt,
    tracked: saved && !watchedAt && !downloadedAt,
  };
}

/** Rejects a response that does not account for every requested film. */
export function completeState(state: LibraryState, ids: string[]) {
  if (
    ids.some(
      (id) =>
        typeof state.membership?.[id] !== 'boolean' ||
        !state.watched ||
        !Object.hasOwn(state.watched, id) ||
        !state.downloaded ||
        !Object.hasOwn(state.downloaded, id),
    )
  )
    throw new Error('Incomplete library state');
  return state;
}
export const shelfDates = (state: LibraryState, id: string): ShelfDates => ({
  watchedAt: state.watched[id] || null,
  downloadedAt: state.downloaded[id] || null,
});

/** A lost response is reconciled with account state before claiming a change. */
export async function applyShelfBatch(
  { mark, on }: ShelfChange,
  ids: string[],
  io: {
    read: (ids: string[]) => Promise<LibraryState>;
    write: (ids: string[]) => Promise<LibraryState>;
  },
) {
  const dates: Record<string, ShelfDates> = {};
  const saved: Record<string, boolean> = {};
  const record = (state: LibraryState, chunk: string[]) => {
    completeState(state, chunk);
    for (const id of chunk) {
      dates[id] = shelfDates(state, id);
      saved[id] = state.membership[id];
    }
  };
  const marked = (id: string) => !!dates[id]?.[markDate[mark]];
  const result = await applyLibraryBatch(on ? 'add' : 'remove', ids, {
    read: async (chunk) => {
      record(await io.read(chunk), chunk);
      if (chunk.some((id) => !saved[id])) throw new Error('Film is no longer saved');
      return Object.fromEntries(chunk.map((id) => [id, marked(id)]));
    },
    write: async (_action, chunk) => record(await io.write(chunk), chunk),
  });
  const completedIds = result.completedIds.filter((id) => saved[id] && marked(id) === on);
  const remainingIds = result.requestedIds.filter((id) => !completedIds.includes(id));
  return {
    ...result,
    completedIds,
    changedIds: result.changedIds.filter((id) => completedIds.includes(id)),
    remainingIds,
    ...(remainingIds.length
      ? { error: result.error || 'The film is no longer saved in your library.' }
      : {}),
    shelf: Object.fromEntries(completedIds.map((id) => [id, dates[id]])) as Record<
      string,
      ShelfDates
    >,
  };
}
