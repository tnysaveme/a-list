import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const first = '11111111-1111-4111-8111-111111111111',
  second = '22222222-2222-4222-8222-222222222222';
const verified = '2026-12-01T00:00:00Z';
const release = (kind: string, date: string) => ({
  kind,
  date,
  confidence: 'listed',
  source: 'https://www.dvdsreleasedates.com/movies/1/a-film',
  sourceName: 'DVDs Release Dates',
  checkedAt: verified,
});
const film = (id: string, imdbId: string, extra: object = {}) => ({
  id,
  imdbId,
  title: 'A Film',
  year: '2026',
  poster: '',
  source: 'https://www.dvdsreleasedates.com/movies/1/a-film',
  checkedAt: verified,
  releases: [],
  ...(id.startsWith('tt') ? {} : { identityVerifiedAt: verified }),
  ...extra,
});

test('a film stored under two numbers becomes one, keeping every save', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
      alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
      alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
      alter default privileges in schema public grant all on sequences to anon,authenticated,service_role;
      create schema auth;create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;$$;
      grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
    const dir = new URL('../supabase/migrations/', import.meta.url);
    for (const name of (await readdir(dir)).filter((name) => name.endsWith('.sql')).sort())
      await db.exec(await readFile(new URL(name, dir), 'utf8'));
    await db.exec(
      `insert into auth.users values('${first}'),('${second}');insert into public.a_list_accounts(id) values('${first}'),('${second}') on conflict do nothing;`,
    );
    const add = (movie: ReturnType<typeof film>) =>
      db.query('insert into public.a_list_movies(id,movie) values($1,$2)', [
        movie.id,
        JSON.stringify(movie),
      ]);
    const save = (user: string, id: string, added: string, watched?: string, downloaded?: string) =>
      db.query(
        `insert into public.a_list_library(user_id,movie_id,movie,added_at,watched_at,downloaded_at)
         select $1,id,movie,$3,$4,$5 from public.a_list_movies where id=$2`,
        [user, id, added, watched ?? null, downloaded ?? null],
      );
    const rows = async <T>(sql: string) => (await db.query<T>(sql)).rows;
    const merge = async () => {
      await db.exec('set role service_role');
      const [{ n }] = await rows<{ n: number }>(
        'select public.a_list_merge_duplicate_films() as n',
      );
      await db.exec('reset role');
      return n;
    };

    // Saved copy fills gaps; the main record's own values win.
    await add(film('101', 'tt0000101', { theatrical: '2026-11-20' }));
    await add(
      film('tt0000101', 'tt0000101', {
        overview: 'A story.',
        overviewSource: 'Wikidata',
        discoveredFrom: 'When To Stream',
        title: 'A Film (Copy)',
        releaseCheckedAt: '2026-12-20T00:00:00Z',
        releases: [release('Digital', '2027-01-05')],
      }),
    );
    // Both saved by one person, with the copy older and watched.
    await add(
      film('102', 'tt0000102', {
        overview: 'Own words.',
        releaseCheckedAt: '2026-12-20T00:00:00Z',
      }),
    );
    await add(
      film('tt0000102', 'tt0000102', {
        overview: 'Other words.',
        releaseCheckedAt: '2026-12-01T00:00:00Z',
        releases: [release('Digital', '2026-12-05')],
      }),
    );
    // Left alone: no copy, an unverified claim, two main records, and a series against a film.
    await add(film('tt0000103', 'tt0000103'));
    await add(film('104', 'tt0000104', { identityVerifiedAt: undefined }));
    await add(film('tt0000104', 'tt0000104'));
    await add(film('105', 'tt0000105'));
    await add(film('106', 'tt0000105'));
    await add(film('tt0000105', 'tt0000105'));
    await add(film('107', 'tt0000107', { mediaType: 'movie' }));
    await add(film('tt0000107', 'tt0000107', { mediaType: 'series' }));

    await save(first, 'tt0000101', '2026-11-01T00:00:00Z');
    await save(second, 'tt0000101', '2026-11-02T00:00:00Z', undefined, '2026-11-03T00:00:00Z');
    await save(first, '102', '2026-11-10T00:00:00Z');
    await save(first, 'tt0000102', '2026-11-05T00:00:00Z', '2026-11-06T00:00:00Z');
    await save(first, 'tt0000103', '2026-11-05T00:00:00Z');
    await db.exec(`insert into public.a_list_release_candidates(source_id,profile,fingerprint,reports,suggestions,status,approved_imdb_id,movie_id)
      values('55','{"sourceFilmId":"55"}','${'a'.repeat(64)}','[]','[]','approved','tt0000101','tt0000101');
      insert into public.a_list_wts_profiles(source_id,source,title,film_year,modified_at,movie_id)
      values('55','https://whentostream.com/a-film/','A Film','2026',now(),'tt0000101');
      update public.a_list_source_status set catalogue=(select jsonb_agg(movie order by id) from public.a_list_movies
       where id in('102','103','tt0000101','tt0000102','tt0000103'));
      update public.a_list_movies set refresh_after=now()+interval '6 hours';`);
    const revision = async (user: string) =>
      (
        await rows<{ v: string }>(
          `select calendar_revision::text v from public.a_list_accounts where id='${user}'`,
        )
      )[0].v;
    const before = await revision(first);
    const [{ v: version }] = await rows<{ v: string }>(
      'select catalogue_version v from public.a_list_source_status',
    );

    assert.equal(await merge(), 2);

    assert.deepEqual(
      (await rows<{ id: string }>('select id from public.a_list_movies order by id')).map(
        (row) => row.id,
      ),
      [
        '101',
        '102',
        '104',
        '105',
        '106',
        '107',
        'tt0000103',
        'tt0000104',
        'tt0000105',
        'tt0000107',
      ],
    );
    const movie = async (id: string) =>
      (
        await rows<{ movie: Record<string, unknown> }>(
          `select movie from public.a_list_movies where id='${id}'`,
        )
      )[0].movie;
    const one = await movie('101');
    assert.equal(one.title, 'A Film');
    assert.equal(one.theatrical, '2026-11-20');
    assert.equal(one.overview, 'A story.');
    assert.equal(one.overviewSource, 'Wikidata');
    assert.equal(one.discoveredFrom, 'When To Stream');
    assert.equal((one.releases as { date: string }[])[0].date, '2027-01-05');
    const two = await movie('102');
    assert.equal(two.overview, 'Own words.');
    assert.deepEqual(two.releases, [], 'a later withdrawal is not undone by an older copy');

    const day = (column: string) => `to_char(${column} at time zone 'UTC','MM-DD')`;
    assert.deepEqual(
      await rows(
        `select right(user_id::text,1) as who,movie_id,tracked,${day('added_at')} added,${day('watched_at')} watched,${day('downloaded_at')} downloaded,movie->>'id' as copy
         from public.a_list_library order by user_id,movie_id`,
      ),
      [
        {
          who: '1',
          movie_id: '101',
          tracked: true,
          added: '11-01',
          watched: null,
          downloaded: null,
          copy: '101',
        },
        {
          who: '1',
          movie_id: '102',
          tracked: false,
          added: '11-05',
          watched: '11-06',
          downloaded: null,
          copy: '102',
        },
        {
          who: '1',
          movie_id: 'tt0000103',
          tracked: true,
          added: '11-05',
          watched: null,
          downloaded: null,
          copy: 'tt0000103',
        },
        {
          who: '2',
          movie_id: '101',
          tracked: false,
          added: '11-02',
          watched: null,
          downloaded: '11-03',
          copy: '101',
        },
      ],
    );
    assert.notEqual(await revision(first), before, 'calendars rebuild');
    assert.deepEqual(
      await rows(
        `select c.movie_id candidate,p.movie_id profile from public.a_list_release_candidates c join public.a_list_wts_profiles p using(source_id)`,
      ),
      [{ candidate: '101', profile: '101' }],
    );
    const [status] = await rows<{ ids: string[]; version: string }>(
      `select array(select e->>'id' from jsonb_array_elements(catalogue) with ordinality x(e,n) order by n) ids,catalogue_version as version from public.a_list_source_status`,
    );
    assert.deepEqual(status.ids, ['102', '101', 'tt0000103'], 'Discover lists each film once');
    assert.notEqual(status.version, version);
    assert.deepEqual(
      await rows(
        `select movie_id,count(*)::int n from public.a_list_release_history where movie_id in('101','102') group by 1`,
      ),
      [{ movie_id: '101', n: 1 }],
      'the copy’s own history moves across, and merging adds nothing to it',
    );
    assert.deepEqual(
      (
        await rows<{ id: string }>(
          'select id from public.a_list_movies where refresh_after<=now() order by id',
        )
      ).map((row) => row.id),
      ['101', '102'],
      'saved films are checked again at once',
    );
    assert.equal(await merge(), 0, 'a second run has nothing to do');

    await db.exec('set role authenticated');
    await assert.rejects(rows('select public.a_list_merge_duplicate_films()'), /permission denied/);
  } finally {
    await db.close();
  }
});
