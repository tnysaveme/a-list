import type { SupabaseClient } from '@supabase/supabase-js';
import { checked } from './db-result';
import { currentIds } from './film-ids';
import type { LibraryState, Stamps } from './library-shelf';

export class MovieOnlyError extends Error {
  constructor() {
    super('A-List tracks movies only. TV series cannot be saved or tracked.');
    this.name = 'MovieOnlyError';
  }
}

/** Undo only: original dates to put back with a restored film. */
export type RestoredDates = { watchedAt?: Stamps; downloadedAt?: Stamps };
const marks = {
  watch: ['watched_at', true],
  unwatch: ['watched_at', false],
  download: ['downloaded_at', true],
  undownload: ['downloaded_at', false],
} as const;
export const isShelfAction = (action: string): action is keyof typeof marks =>
  Object.hasOwn(marks, action);

export async function writeLibrary(
  db: SupabaseClient,
  userId: string,
  action: string,
  requested: string[],
  restored: RestoredDates = {},
) {
  const current = await currentIds(db, requested),
    ids = [...new Set(current.values())];
  const original = (stamps: Stamps | undefined, id: string) => {
    const from = requested.find((key) => current.get(key) === id && stamps && key in stamps);
    return from === undefined ? undefined : stamps![from];
  };
  if (action === 'remove') {
    checked(await db.from('a_list_library').delete().eq('user_id', userId).in('movie_id', ids));
  } else if (isShelfAction(action)) {
    const [column, on] = marks[action];
    let update = db
      .from('a_list_library')
      .update({ [column]: on ? new Date().toISOString() : null })
      .eq('user_id', userId)
      .in('movie_id', ids);
    // Retrying a confirmed/lost response must preserve the first timestamp.
    if (on) update = update.is(column, null);
    checked(await update);
  } else if (action === 'add' || action === 'track') {
    const rows = checked(await db.from('a_list_movies').select('id,movie').in('id', ids)) || [];
    if (rows.length !== ids.length) throw new Error('Film not found');
    // Validate the entire batch before changing any memberships or tracking flags.
    if (rows.some((row) => row.movie.mediaType === 'series')) throw new MovieOnlyError();
    if (action === 'track') {
      // Older clients may still send this after saving. Calendar membership is automatic.
      checked(
        await db
          .from('a_list_library')
          .update({ tracked: true })
          .eq('user_id', userId)
          .in('movie_id', ids),
      );
    } else {
      // Merge repeat saves to repair legacy membership, preserving the original added_at.
      checked(
        await db.from('a_list_library').upsert(
          rows.map((r) => {
            const watchedAt = original(restored.watchedAt, r.id),
              downloadedAt = original(restored.downloadedAt, r.id);
            return {
              user_id: userId,
              movie_id: r.id,
              movie: r.movie,
              tracked: true,
              ...(watchedAt !== undefined ? { watched_at: watchedAt } : {}),
              ...(downloadedAt !== undefined ? { downloaded_at: downloadedAt } : {}),
            };
          }),
          { onConflict: 'user_id,movie_id' },
        ),
      );
    }
  } else throw new Error('Unknown library action');
}

export async function readLibraryState(
  db: SupabaseClient,
  userId: string,
  ids: string[],
): Promise<LibraryState> {
  const current = await currentIds(db, ids);
  const rows =
    checked(
      await db
        .from('a_list_library')
        .select('movie_id,watched_at,downloaded_at')
        .eq('user_id', userId)
        .in('movie_id', [...new Set(current.values())]),
    ) || [];
  const stored = new Map(rows.map((row) => [row.movie_id, row]));
  // Answers use the numbers that were asked about.
  const saved = new Map(
    ids.flatMap((id) => {
      const row = stored.get(current.get(id)!);
      return row ? [[id, row] as const] : [];
    }),
  );
  const stamps = (column: 'watched_at' | 'downloaded_at'): Stamps =>
    Object.fromEntries(ids.map((id) => [id, saved.get(id)?.[column] || null]));
  return {
    membership: Object.fromEntries(ids.map((id) => [id, saved.has(id)])),
    watched: stamps('watched_at'),
    downloaded: stamps('downloaded_at'),
  };
}
