import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import type { LibraryPage } from '../lib/pagination';

test('downloaded films keep their own shelf, stay out of the calendar, and survive being watched', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid; $$;
      grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;`);
    const root = new URL('../supabase/migrations/', import.meta.url);
    for (const file of (await readdir(root)).filter((name) => name.endsWith('.sql')).sort())
      await db.exec(await readFile(new URL(file, root), 'utf8'));
    const owner = '11111111-1111-4111-8111-111111111111',
      other = '22222222-2222-4222-8222-222222222222';
    const movie = {
      id: '901',
      title: 'Downloaded Film',
      year: '2026',
      poster: '',
      source: 'https://example.invalid',
      releases: [
        {
          kind: 'Digital',
          confidence: 'listed',
          date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
          source: 'https://example.invalid',
          sourceName: 'Fixture',
        },
      ],
    };
    await db.query('insert into public.a_list_movies(id,movie) values($1,$2::jsonb)', [
      '901',
      JSON.stringify(movie),
    ]);
    for (const id of [owner, other]) {
      await db.query('insert into auth.users(id) values($1)', [id]);
      await db.query('insert into public.a_list_accounts(id) values($1)', [id]);
      await db.query(
        'insert into public.a_list_library(user_id,movie_id,movie) values($1,$2,$3::jsonb)',
        [id, '901', JSON.stringify(movie)],
      );
    }
    const token = (
      await db.query<{ feed_token: string }>(
        'select feed_token from public.a_list_accounts where id=$1',
        [owner],
      )
    ).rows[0].feed_token;
    await db.exec('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
    const page = async (filter = 'all') =>
      (
        await db.query<{ page: LibraryPage }>(
          "select public.a_list_library_page('added',$1,0,25,false) page",
          [filter],
        )
      ).rows[0].page;
    const feed = async () =>
      (
        await db.query<{ feed: { movies: { id: string }[] } }>(
          'select public.a_list_calendar_feed($1) feed',
          [token],
        )
      ).rows[0].feed;
    const mark = (column: 'watched_at' | 'downloaded_at', value: string | null) =>
      db.query(`update public.a_list_library set ${column}=$1 where user_id=auth.uid()`, [value]);
    const state = async () =>
      (await db.query<{ value: unknown }>('select public.a_list_calendar_state($1) value', [token]))
        .rows[0].value;
    assert.equal((await feed()).movies.length, 1);
    const before = await state();

    await mark('downloaded_at', '2026-12-22T12:00:00Z');
    const waiting = await page(),
      downloaded = await page('downloaded');
    assert.equal(waiting.total, 1);
    assert.equal(waiting.downloadedTotal, 1);
    assert.equal(waiting.watchedTotal, 0);
    assert.equal(waiting.filteredTotal, 0);
    assert.equal(waiting.trackedCount, 0);
    assert.equal(waiting.listedEvents, 0);
    assert.equal(waiting.upcoming, null);
    assert.deepEqual(waiting.weekReleases, []);
    assert.equal(downloaded.filteredTotal, 1);
    assert.equal(downloaded.movies[0].tracked, false);
    assert.equal(downloaded.movies[0].watchedAt, null);
    const stamp = downloaded.movies[0].downloadedAt;
    assert.ok(stamp);
    assert.equal((await page('watched')).filteredTotal, 0);
    assert.equal((await feed()).movies.length, 0);
    assert.notDeepEqual(await state(), before, 'subscribed calendars see the change');

    const exported = (
      await db.query<{ value: { library: { downloadedAt: string; calendarTracking: boolean }[] } }>(
        'select public.a_list_export_library() value',
      )
    ).rows[0].value;
    assert.equal(exported.library[0].downloadedAt, stamp);
    assert.equal(exported.library[0].calendarTracking, false);

    // A repeat save from an older client cannot put the film back on the calendar.
    await db.query(
      'insert into public.a_list_library(user_id,movie_id,movie,tracked) values($1,$2,$3::jsonb,true) on conflict(user_id,movie_id) do update set tracked=excluded.tracked',
      [owner, '901', JSON.stringify(movie)],
    );
    assert.equal((await page('downloaded')).movies[0].downloadedAt, stamp);
    assert.equal((await feed()).movies.length, 0);

    await mark('watched_at', '2026-12-23T12:00:00Z');
    assert.equal((await page('downloaded')).filteredTotal, 0);
    assert.equal((await page()).downloadedTotal, 0);
    assert.equal((await page('watched')).movies[0].downloadedAt, stamp);
    await mark('watched_at', null);
    assert.equal((await page('downloaded')).filteredTotal, 1, 'unwatching returns to Downloaded');
    assert.equal((await feed()).movies.length, 0, 'unwatching a downloaded film adds no events');

    await mark('downloaded_at', null);
    assert.equal((await page()).filteredTotal, 1);
    assert.equal((await page()).downloadedTotal, 0);
    assert.equal((await feed()).movies.length, 1, 'moving to To Watch restores its events');

    await mark('downloaded_at', stamp);
    await db.query('delete from public.a_list_library where user_id=auth.uid()');
    await db.query(
      'insert into public.a_list_library(user_id,movie_id,movie,downloaded_at,tracked) values($1,$2,$3::jsonb,$4,true)',
      [owner, '901', JSON.stringify(movie), stamp],
    );
    assert.equal((await page('downloaded')).movies[0].downloadedAt, stamp, 'Undo keeps the date');
    assert.equal((await feed()).movies.length, 0);

    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [other]);
    assert.equal((await page()).movies[0].downloadedAt, null);
    assert.equal((await page('downloaded')).filteredTotal, 0);
    await db.exec('reset role');
    const access = (
      await db.query<{ allowed: boolean }>(
        "select has_function_privilege('anon','public.a_list_library_page(text,text,integer,integer,boolean)','execute') allowed",
      )
    ).rows[0];
    assert.equal(access.allowed, false);
    await db.exec('set role anon');
    await assert.rejects(
      db.query("select public.a_list_library_page('added','downloaded',0,25,false)"),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});
