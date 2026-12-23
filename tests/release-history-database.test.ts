import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('date history ignores source-only swaps and hides page-to-announcement flips already stored', async () => {
  const db = new PGlite();
  try {
    await db.exec(
      `create role anon;create role authenticated;create role service_role bypassrls;alter default privileges in schema public grant all on tables to service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
    );
    const dir = new URL('../supabase/migrations/', import.meta.url);
    for (const name of (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort())
      await db.exec(await readFile(new URL(name, dir), 'utf8'));
    await db.exec('set role service_role');
    const page = 'https://whentostream.com/a-film-2026/',
      article = 'https://whentostream.com/a-film-gets-a-date/';
    const release = {
      kind: 'Subscription',
      date: '2099-01-01',
      platform: 'MGM+',
      confidence: 'listed',
      source: page,
      sourceName: 'When To Stream',
      checkedAt: '2026-12-01T00:00:00Z',
      filmImdbId: 'tt7777777',
      filmIdentityMethod: 'corroborated',
      filmIdentitySource: page,
    };
    const movie = {
      id: '123',
      imdbId: 'tt7777777',
      identityVerifiedAt: '2026-12-01T00:00:00Z',
      title: 'A Film',
      year: '2026',
      poster: '',
      source: 'https://www.dvdsreleasedates.com/movies/123/a-film',
      releases: [release],
      checkedAt: '2026-12-01T00:00:00Z',
    };
    await db.query('insert into public.a_list_movies(id,movie) values($1,$2::jsonb)', [
      movie.id,
      JSON.stringify(movie),
    ]);
    const save = (changes: object) =>
      db.query('update public.a_list_movies set movie=$1::jsonb where id=$2', [
        JSON.stringify({ ...movie, releases: [{ ...release, ...changes }] }),
        movie.id,
      ]);
    const history = async () =>
      (
        await db.query<{
          v: { reason: string; previous: { date: string } | null; current: { date: string } }[];
        }>('select public.a_list_release_history_page($1) v', [movie.id])
      ).rows[0].v;
    const stored = async () =>
      (await db.query<{ n: number }>('select count(*)::int n from public.a_list_release_history'))
        .rows[0].n;

    await save({ source: article });
    await save({});
    assert.equal(await stored(), 1, 'Another page with the same date is not a change');
    await save({ source: article, confidence: 'rumored' });
    assert.equal((await history())[0].reason, 'confidence_changed');
    await save({ platform: 'Prime Video' });
    await save({ platform: 'Netflix' });
    assert.equal((await history())[0].reason, 'platform_changed');

    // Rows in the shape the earlier trigger wrote.
    await db.exec('delete from public.a_list_release_history');
    const add = (previous: object | null, current: object | null, reason: string) =>
      db.query(
        "insert into public.a_list_release_history(movie_id,kind,previous,current,reason) values('123','Subscription',$1::jsonb,$2::jsonb,$3)",
        [previous && JSON.stringify(previous), current && JSON.stringify(current), reason],
      );
    const own = {
      date: '2099-01-01',
      platform: 'MGM+',
      confidence: 'listed',
      source: page,
      sourceName: 'When To Stream',
    };
    const news = { ...own, date: '2099-01-20', platform: 'Prime Video', source: article };
    await add(null, own, 'listed');
    for (let i = 0; i < 8; i++) {
      await add(own, { ...own, source: article }, 'source_changed');
      await add(own, news, 'date_changed');
      await add(news, own, 'date_changed');
    }
    assert.deepEqual(
      (await history()).map((entry) => entry.reason),
      ['listed'],
      'Twenty-four swaps cannot push the real entry out of the list',
    );
    const primary = { ...own, sourceName: 'DVDs Release Dates', source: movie.source };
    await add({ ...own, confidence: 'rumored' }, primary, 'source_changed');
    await add(primary, { ...primary, date: '2099-02-01' }, 'date_changed');
    await add({ ...primary, date: '2099-02-01' }, primary, 'date_changed');
    await add(primary, null, 'withdrawn');
    assert.deepEqual(
      (await history()).map((entry) => entry.reason),
      ['withdrawn', 'date_changed', 'date_changed', 'confidence_changed', 'listed'],
      'Real changes stay, including a date that moves and moves back on one page',
    );
  } finally {
    await db.close();
  }
});
