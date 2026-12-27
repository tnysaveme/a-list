import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { readLibraryState, writeLibrary } from '../lib/library-mutations';
import { currentIds } from '../lib/film-ids';

type Film = { id: string; imdbId: string | null; identityVerifiedAt: string | null };
const verified = '2026-12-01T00:00:00Z';
function fixture(films: Film[], saved: string[] = []) {
  const calls: { method: string; table: string; url: URL; body: unknown }[] = [];
  const db = createClient('https://library.test', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input)),
          method = init?.method || 'GET',
          table = url.pathname.split('/').at(-1)!;
        calls.push({ method, table, url, body: init?.body && JSON.parse(String(init.body)) });
        if (method !== 'GET') return new Response(null, { status: 204 });
        const list = (key: string) => (url.searchParams.get(key) || '').slice(4, -1).split(',');
        if (table === 'a_list_library')
          return Response.json(
            saved
              .filter((id) => list('movie_id').includes(id))
              .map((id) => ({ movie_id: id, watched_at: verified, downloaded_at: null })),
          );
        if (url.searchParams.has('or')) return Response.json(films);
        return Response.json(
          films
            .filter((film) => list('id').includes(film.id))
            .map((film) => ({ id: film.id, movie: { ...film, title: 'A Film' } })),
        );
      },
    },
  });
  return { db, calls };
}
const joined = { id: '101', imdbId: 'tt0000101', identityVerifiedAt: verified };

test('an IMDb number leads to the record that absorbed it, and to nothing uncertain', async () => {
  const { db, calls } = fixture([
    joined,
    { id: '102', imdbId: 'tt0000102', identityVerifiedAt: null },
    { id: '103', imdbId: 'tt0000103', identityVerifiedAt: verified },
    { id: 'tt0000103', imdbId: null, identityVerifiedAt: null },
  ]);
  assert.deepEqual(
    [...(await currentIds(db, ['7', 'tt0000101', 'tt0000102', 'tt0000103', 'tt0000104']))],
    [
      ['7', '7'],
      ['tt0000101', '101'],
      ['tt0000102', 'tt0000102'],
      ['tt0000103', 'tt0000103'],
      ['tt0000104', 'tt0000104'],
    ],
  );
  await currentIds(db, ['7', '8']);
  assert.equal(calls.length, 1, 'ordinary numbers need no lookup');
});

test('a tab that still holds the old number changes and reads the joined film', async () => {
  const { db, calls } = fixture([joined], ['101']);
  await writeLibrary(db, 'owner', 'remove', ['tt0000101']);
  assert.equal(calls.at(-1)!.url.searchParams.get('movie_id'), 'in.(101)');
  await writeLibrary(db, 'owner', 'add', ['tt0000101'], { watchedAt: { tt0000101: verified } });
  const [row] = calls.at(-1)!.body as { movie_id: string; watched_at: string }[];
  assert.equal(row.movie_id, '101');
  assert.equal(row.watched_at, verified, 'Undo keeps its original date');
  assert.deepEqual(await readLibraryState(db, 'owner', ['tt0000101']), {
    membership: { tt0000101: true },
    watched: { tt0000101: verified },
    downloaded: { tt0000101: null },
  });
});
