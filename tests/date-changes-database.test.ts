import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import type { DateChanges } from '../lib/date-changes';

const first = '11111111-1111-4111-8111-111111111111',
  second = '22222222-2222-4222-8222-222222222222';
const migration = '20261225160517_date_changes.sql';
type Value = { date: string; confidence?: string; platform?: string } | null;

test('the date summary shows each caller what moved overall since they last dismissed it', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
      alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
      alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
      create schema auth;create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;$$;
      grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
    const dir = new URL('../supabase/migrations/', import.meta.url);
    const names = (await readdir(dir)).filter((name) => name.endsWith('.sql')).sort();
    for (const name of names) {
      // The first account exists before the summary does.
      if (name === migration)
        await db.exec(
          `insert into auth.users values('${first}'),('${second}');insert into public.a_list_accounts(id) values('${first}');`,
        );
      await db.exec(await readFile(new URL(name, dir), 'utf8'));
    }
    await db.exec(`insert into public.a_list_accounts(id) values('${second}');`);
    const admin = (sql: string) => db.exec(`reset role;${sql}`);
    const as = async <T>(sql: string, user = first) => {
      await admin(
        `select set_config('request.jwt.claim.sub','${user}',false);set role authenticated;`,
      );
      return (await db.query<{ value: T }>(`select ${sql} as value`)).rows[0]?.value;
    };
    const read = (user = first) => as<DateChanges>('public.a_list_date_changes()', user);
    const lines = async (user = first) =>
      (await read(user)).films.flatMap(({ movie, changes }) =>
        changes.map(
          ({ previous, current }) =>
            `${movie.id} ${previous ? `${previous.date} ${previous.confidence}` : 'none'} > ${current ? `${current.date} ${current.confidence}` : 'none'}`,
        ),
      );
    const seen = async (user = first) => {
      await admin('');
      return (
        await db.query<{ age: number }>(
          `select extract(epoch from now()-date_changes_seen_at)::float age from public.a_list_accounts where id='${user}'`,
        )
      ).rows[0].age;
    };
    const day = 86_400;
    assert.ok(Math.abs((await seen()) - 7 * day) < 60, 'an existing account opens with a week');
    assert.ok((await seen(second)) < 60, 'a new account starts from today');

    const ids = ['101', '102', '103', '104', '105', '106', '107', '108', '109', '110', '111'];
    await admin('alter table public.a_list_movies disable trigger user;');
    for (const id of ids)
      await db.query('insert into public.a_list_movies(id,movie) values($1,$2)', [
        id,
        JSON.stringify({
          id,
          title: `Film ${id}`,
          year: '2026',
          poster: '',
          source: `https://www.dvdsreleasedates.com/movies/${id}/a-film`,
          releases: [],
          ...(id === '110' ? { mediaType: 'series' } : {}),
        }),
      ]);
    for (const user of [first, second])
      await admin(
        `insert into public.a_list_library(user_id,movie_id,movie,tracked,added_at)
         select '${user}',id,movie,true,now()-interval '60 days' from public.a_list_movies where id<>'111';`,
      );
    const change = async (
      id: string,
      hoursAgo: number,
      previous: Value,
      current: Value,
      kind = 'Digital',
    ) => {
      const value = (v: Value) =>
        v && JSON.stringify({ confidence: 'listed', sourceName: 'When To Stream', ...v });
      await admin('');
      await db.query(
        `insert into public.a_list_release_history(movie_id,kind,previous,current,reason,changed_at)
         values($1,$2,$3::jsonb,$4::jsonb,'date_changed',now()-make_interval(hours=>$5))`,
        [id, kind, value(previous), value(current), hoursAgo],
      );
    };
    const a = { date: '2099-01-01' },
      b = { date: '2099-01-05' },
      c = { date: '2099-01-09' };
    const unsure = { ...a, confidence: 'rumored' };

    // Several moves read as one, and there-and-back reads as none.
    await change('101', 90, a, b);
    await change('101', 80, b, c);
    for (let hour = 70; hour > 60; hour -= 2) {
      await change('102', hour, a, unsure);
      await change('102', hour - 1, unsure, a);
    }
    // Source and service swaps are not dates.
    await change('103', 50, a, { ...a, platform: 'MUBI' });
    // A first date, a confirmation and a withdrawal.
    await change('104', 40, null, b);
    await change('105', 39, unsure, a);
    await change('106', 38, a, null);
    // Dates that had passed and still have; but a first date that has passed is news.
    await change('107', 37, { date: '2020-01-01' }, { date: '2020-01-02' });
    await change('107', 36, { date: '2020-02-01' }, null, 'PVOD');
    await change('108', 35, null, { date: '2020-01-01' });
    // An estimate nobody sees in the app counts as no date.
    await change('109', 34, null, { date: '2099-05-01', confidence: 'estimated' });
    // Series, unsaved films, and changes before the window.
    await change('110', 33, null, a);
    await change('111', 32, null, a);
    await change('103', 24 * 8, a, b, 'Subscription');
    const expected = [
      '108 none > 2020-01-01 listed',
      '106 2099-01-01 listed > none',
      '105 2099-01-01 rumored > 2099-01-01 listed',
      '104 none > 2099-01-05 listed',
      '101 2099-01-01 listed > 2099-01-09 listed',
    ];
    assert.deepEqual(await lines(), expected);
    assert.deepEqual(await lines(second), [], 'nothing from before this account began');

    // The same answer travels with every library read.
    const view = await as<{ dateChanges: DateChanges; revision: string }>(
      "public.a_list_library_view('added','watched',0,25,false)",
    );
    assert.deepEqual(view.dateChanges, await read());
    assert.equal(view.dateChanges.films[0].movie.saved, true);

    // Films saved later, watched or downloaded.
    await admin(
      `update public.a_list_library set added_at=now()-interval '1 hour' where movie_id='108' and user_id='${first}';
       update public.a_list_library set watched_at=now() where movie_id='106' and user_id='${first}';
       update public.a_list_library set downloaded_at=now() where movie_id='105' and user_id='${first}';`,
    );
    assert.deepEqual(await lines(), expected.slice(3));

    // Dismissing covers what was shown, and only for the caller.
    const { through } = await read();
    assert.match(through!, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/);
    await change('104', 2, b, c);
    const revision = await as<string>('public.a_list_library_revision()');
    await as(`public.a_list_dismiss_date_changes('${through}')`);
    assert.deepEqual(await lines(), ['104 2099-01-05 listed > 2099-01-09 listed']);
    assert.ok((await seen(second)) < 60);
    assert.equal(await as('public.a_list_library_revision()'), revision, 'the lists are unchanged');
    await as("public.a_list_dismiss_date_changes('2020-01-01T00:00:00Z')");
    assert.equal((await lines()).length, 1, 'an old page cannot bring changes back');
    await as("public.a_list_dismiss_date_changes('2999-01-01T00:00:00Z')");
    assert.deepEqual(await read(), { through: null, films: [] });
    assert.ok((await seen()) >= 0, 'never later than now');

    // Undismissed changes end after thirty days.
    await admin(
      `update public.a_list_accounts set date_changes_seen_at=now()-interval '90 days' where id='${first}'`,
    );
    await change('102', 24 * 31, a, c);
    await change('109', 24 * 29, a, c, 'PVOD');
    assert.ok((await lines()).includes('109 2099-01-01 listed > 2099-01-09 listed'));
    assert.ok(!(await lines()).some((line) => line.startsWith('102')));

    for (const call of ['a_list_date_changes()', 'a_list_dismiss_date_changes(now())']) {
      await admin('set role anon;');
      await assert.rejects(db.query(`select public.${call}`), /permission denied/);
    }
  } finally {
    await db.close();
  }
});
