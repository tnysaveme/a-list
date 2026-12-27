import type { SupabaseClient } from '@supabase/supabase-js';
import { checked } from './db-result';
import { imdbId, verifiedIdentityId } from './film-identity';

type Row = { id: string; imdbId: string | null; identityVerifiedAt: string | null };

/**
 * A film saved under its IMDb number can later be absorbed by the main source's record of it
 * (`a_list_merge_duplicate_films`). Open tabs, Undo and cached searches may still hold the old
 * number, so this names the record each one is stored under now.
 */
export async function currentIds(
  db: SupabaseClient,
  ids: string[],
  signal: AbortSignal = AbortSignal.timeout(3000),
): Promise<Map<string, string>> {
  const current = new Map(ids.map((id) => [id, id])),
    movable = [...new Set(ids.filter(imdbId))];
  if (!movable.length) return current;
  const list = `(${movable.join(',')})`;
  const rows = (checked(
    await db
      .from('a_list_movies')
      .select('id,imdbId:movie->>imdbId,identityVerifiedAt:movie->>identityVerifiedAt')
      .or(`id.in.${list},movie->>imdbId.in.${list}`)
      .abortSignal(signal),
  ) || []) as Row[];
  const stored = new Set(rows.map((row) => row.id));
  for (const row of rows) {
    const identity = verifiedIdentityId({
      id: row.id,
      title: '',
      imdbId: row.imdbId || undefined,
      identityVerifiedAt: row.identityVerifiedAt || undefined,
    });
    if (identity && current.has(identity) && !stored.has(identity)) current.set(identity, row.id);
  }
  return current;
}
