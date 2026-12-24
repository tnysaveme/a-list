import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const first = '11111111-1111-4111-8111-111111111111',
  second = '22222222-2222-4222-8222-222222222222';
const source = 'https://www.dvdsreleasedates.com/movies/123/a-film';
const film = (id: string) => ({
  id,
  title: `Film ${id}`,
  year: '2026',
  source,
  poster: '',
  checkedAt: '2026-10-29T00:00:00Z',
  releases: [
    {
      kind: 'Digital',
      date: '2099-01-01',
      confidence: 'listed',
      source,
      sourceName: 'DVDs Release Dates',
    },
  ],
});

test('a library revision follows only the caller’s films, shelf and settings', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
      alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
      alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
      create schema auth;create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;$$;
      grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
    const dir = new URL('../supabase/migrations/', import.meta.url);
    for (const name of (await readdir(dir)).filter((name) => name.endsWith('.sql')).sort())
      await db.exec(await readFile(new URL(name, dir), 'utf8'));
    await db.exec(`insert into auth.users values('${first}'),('${second}');
      insert into public.a_list_accounts(id) values('${first}'),('${second}');`);
    for (const id of ['123', '124', '125'])
      await db.query('insert into public.a_list_movies(id,movie) values($1,$2)', [
        id,
        JSON.stringify(film(id)),
      ]);
    const admin = (sql: string) => db.exec(`reset role;${sql}`);
    const call = async <T>(sql: string, user = first) => {
      await admin(
        `select set_config('request.jwt.claim.sub','${user}',false);set role authenticated;`,
      );
      return (await db.query<{ value: T }>(`select ${sql} as value`)).rows[0]?.value;
    };
    type Revisions = { library: string; catalogue: string; catalogueVersion: string };
    const revisions = (user = first) =>
      call<Revisions>('public.a_list_collection_revisions()', user);
    const edit = (id: string, path: string, value: string) =>
      admin(
        `update public.a_list_movies set movie=jsonb_set(movie,'${path}','"${value}"') where id='${id}';`,
      );
    await admin(
      `insert into public.a_list_library(user_id,movie_id,movie,tracked) select '${first}',id,movie,true from public.a_list_movies where id in ('123','124');`,
    );

    let current = (await revisions())!;
    assert.match(current.library, /^[a-f0-9]{32}$/);
    assert.match(current.catalogue, /^[a-f0-9]{32}$/);
    assert.deepEqual(await revisions(), current, 'an unchanged library keeps its revision');

    // A film nobody here saved moves Discover, never this library.
    await edit('125', '{releases,0,date}', '2099-03-01');
    let next = (await revisions())!;
    assert.equal(next.library, current.library);
    assert.notEqual(next.catalogue, current.catalogue);
    current = next;

    await edit('123', '{checkedAt}', '2099-01-01T00:00:00Z');
    assert.equal((await revisions())!.library, current.library, 'a source check is not a change');

    const others = (await revisions(second))!.library;
    for (const change of [
      () => edit('123', '{releases,0,date}', '2099-02-01'),
      () => edit('124', '{poster}', 'https://example.invalid/new.jpg'),
      () => edit('124', '{rating}', 'PG'),
      () => edit('124', '{theatrical}', '2098-12-01'),
      () => admin(`update public.a_list_library set watched_at=now() where movie_id='123';`),
      () => admin(`update public.a_list_accounts set include_rumors=false where id='${first}';`),
      () => admin(`delete from public.a_list_library where movie_id='124';`),
    ]) {
      await change();
      next = (await revisions())!;
      assert.notEqual(next.library, current.library, String(change));
      current = next;
    }
    assert.equal((await revisions(second))!.library, others, 'other accounts are unaffected');

    // Every reader agrees on the same revision, so no list looks out of date to another check.
    const page = (await call<{ revision: string; total: number; movies: unknown[] }>(
      "public.a_list_library_view('added','watched',0,25,false)",
    ))!;
    assert.equal(page.revision, current.library);
    assert.equal(page.total, 1);
    assert.equal(page.movies.length, 1);

    const copy = (await call<{ revision: string; library: { movieId: string }[] }>(
      'public.a_list_offline_library()',
    ))!;
    assert.equal(copy.revision, current.library);
    assert.deepEqual(
      copy.library.map((row) => row.movieId),
      ['123'],
    );
    assert.deepEqual(await call(`public.a_list_offline_library('${copy.revision}')`), {
      revision: copy.revision,
    });
    assert.ok(
      (await call<object>(`public.a_list_offline_library('${'0'.repeat(32)}')`))!.hasOwnProperty(
        'library',
      ),
    );

    await admin('set role anon');
    for (const fn of [
      'a_list_library_revision()',
      'a_list_collection_revisions()',
      'a_list_library_view()',
      'a_list_offline_library()',
    ])
      await assert.rejects(db.query(`select public.${fn}`), /permission denied/);
  } finally {
    await db.close();
  }
});
