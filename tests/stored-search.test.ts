import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import type { Movie } from '../lib/model';
registerHooks({
  resolve(s, c, next) {
    return s === 'server-only'
      ? {
          url: new URL('../node_modules/next/dist/compiled/server-only/empty.js', import.meta.url)
            .href,
          shortCircuit: true,
        }
      : next(s, c);
  },
});
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: 'https://database.example.invalid',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'fixture',
  SUPABASE_SERVICE_ROLE_KEY: 'fixture',
  UPSTASH_REDIS_REST_URL: 'https://redis.example.invalid',
  UPSTASH_REDIS_REST_TOKEN: 'fixture',
  ALIST_KEY_SALT: 'fixture',
  ALIST_ALLOWED_EMAIL: 'fixture@example.invalid',
  ALIST_APP_URL: 'https://fixture.example.invalid',
});
const { searchStored, warmCatalogue } = await import('../lib/data');

const film = (id: string, title: string): Movie => ({
  id,
  title,
  year: '2026',
  poster: '',
  source: `https://www.dvdsreleasedates.com/movies/${id}/film`,
  checkedAt: '2026-10-23T12:00:00Z',
  releases: [],
});
const store = new Map<string, string>();
let commands: string[][] = [];
globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
  const run = ([name, key, value]: string[]) => {
    commands.push([name.toLowerCase(), key]);
    if (name.toLowerCase() === 'get') return store.get(key) ?? null;
    if (name.toLowerCase() === 'expire') return store.has(key) ? 1 : 0;
    if (name.toLowerCase() === 'set')
      store.set(key, typeof value === 'string' ? value : JSON.stringify(value));
    return name.toLowerCase() === 'set' ? 'OK' : 1;
  };
  // The REST client asks for base64 replies.
  const encode = (value: unknown) =>
    typeof value === 'string' && value !== 'OK' ? Buffer.from(value).toString('base64') : value;
  const body = JSON.parse(String(init?.body)) as string[] | string[][];
  const reply = Array.isArray(body[0])
    ? (body as string[][]).map((command) => ({ result: encode(run(command)) }))
    : { result: encode(run(body as string[])) };
  return new Response(JSON.stringify(reply), { headers: { 'content-type': 'application/json' } });
}) as typeof fetch;

let version = 'one',
  catalogueDown = false,
  snapshots = 0;
const listed = [
  film('1', 'The Long Harbour'),
  film('2', 'Harbour'),
  film('3', 'Harbour Lights'),
  film('4', 'Unrelated'),
];
const owned = film('9', 'My Harbour');
const db = createClient('https://database.example.invalid', 'fixture', {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: async (input) => {
      const url = new URL(String(input)),
        name = url.pathname.split('/').at(-1),
        json = (value: unknown, status = 200) =>
          new Response(JSON.stringify(value), {
            status,
            headers: { 'content-type': 'application/json' },
          });
      if (name === 'a_list_source_status')
        return catalogueDown
          ? json({ message: 'down' }, 400)
          : json({ catalogue_version: version });
      if (name === 'a_list_catalogue_snapshot') {
        snapshots++;
        return json({ movies: listed, checkedAt: '2026-10-23T12:00:00Z' });
      }
      if (name === 'a_list_movies') return json([{ id: owned.id, movie: owned }]);
      if (name === 'a_list_library') {
        assert.equal(url.searchParams.get('user_id'), 'eq.owner', 'only the caller’s library');
        return json(
          url.searchParams.has('movie_id')
            ? [{ movie_id: '9', tracked: true, added_at: '2026-10-23T12:00:00Z' }]
            : [
                { movie_id: '9', title: 'My Harbour' },
                { movie_id: '8', title: 'Something Else' },
              ],
        );
      }
      throw new Error(`Unexpected request ${name}`);
    },
  },
});
const ctx = { db, userId: 'owner' };

test('a warmed catalogue is compressed, reused, and rebuilt once per version', async () => {
  await warmCatalogue(ctx);
  assert.equal(snapshots, 1);
  assert.match(store.get('alist:catalogue:v3:one') || '', /^{"gzip":"/);
  commands = [];
  await warmCatalogue(ctx);
  assert.equal(snapshots, 1, 'an unchanged version is kept, not rebuilt');
  assert.deepEqual(commands, [['expire', 'alist:catalogue:v3:one']], 'and is not downloaded');
  version = 'two';
  await warmCatalogue(ctx);
  assert.equal(snapshots, 2, 'a changed film is never hidden by the longer lifetime');
  await searchStored(ctx, 'harbour');
  assert.equal(snapshots, 2, 'visitors read the prepared copy');
});

test('stored search leads with the exact title, then your films, then title starts', async () => {
  const found = await searchStored(ctx, 'harbour');
  assert.deepEqual(
    found.map((movie) => movie.id),
    ['2', '9', '3', '1'],
  );
  assert.deepEqual(
    found.map((movie) => movie.saved),
    [false, true, false, false],
  );
});

test('stored search still finds your own films when the catalogue is unavailable', async () => {
  catalogueDown = true;
  store.clear();
  try {
    assert.deepEqual(
      (await searchStored(ctx, 'harbour')).map((movie) => movie.id),
      ['9'],
    );
  } finally {
    catalogueDown = false;
  }
});
