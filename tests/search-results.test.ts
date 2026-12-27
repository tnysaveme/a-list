import test from 'node:test';
import assert from 'node:assert/strict';
import { keepShown, searchMatches, searchReleaseSummary } from '../lib/search-results';
import { parseDetail } from '../lib/sources';
import type { Movie } from '../lib/model';
import { titleMatcher } from '../lib/title-match';
const summary = (movie: Movie, today: string) => {
  const text = searchReleaseSummary(movie, today);
  assert.doesNotMatch(text, / \d/, 'a date stays on one line');
  return text.replaceAll('\u00a0', ' ');
};
const stale: Movie = {
  id: '12409',
  title: 'The Devil Wears Prada 2',
  year: '2026',
  poster: '',
  source: 'https://www.dvdsreleasedates.com/movies/12409/the-devil-wears-prada-2',
  theatrical: '2026-05-01',
  checkedAt: '2026-10-23T12:00:00Z',
  releases: [],
};
const fresh = parseDetail(
  '<h2>The Devil Wears Prada 2 DVD and Blu-ray release date was set for July 28, 2026 and available on Digital HD from Amazon Video and iTunes on June 30, 2026.</h2>',
  stale,
  '2026-10-23T20:50:00Z',
);
test('fresh Prada search result replaces the stale catalogue entry without losing search ranking', () => {
  const other = { ...stale, id: '2379', title: 'The Devil Wears Prada' };
  const found = searchMatches([stale], [fresh, other], 'prada', '2026-10-23');
  assert.deepEqual(
    found.map((m) => m.id),
    ['12409', '2379'],
  );
  assert.equal(found[0].releases[0].date, '2026-06-30');
  assert.equal(summary(found[0], '2026-10-23'), 'Available · Jun 30, 2026');
});
test('a newer search response can withdraw a date; merging does not resurrect stale releases', () => {
  const found = searchMatches([fresh], [stale], 'prada', '2026-10-23');
  assert.equal(found.length, 1);
  assert.equal(found[0].releases.length, 0);
  assert.equal(
    summary(found[0], '2026-10-23'),
    'TBA · Opened in Theatres May 1',
    'A cinema date never replaces TBA',
  );
  assert.equal(summary({ ...found[0], theatrical: undefined }, '2026-10-23'), 'TBA');
});
test('search labels distinguish subscription, future dates, and unconfirmed reports', () => {
  const subscription = {
    ...fresh,
    releases: [
      {
        ...fresh.releases[0],
        kind: 'Subscription' as const,
        date: '2026-07-29',
        platform: 'Disney+ / Hulu',
      },
    ],
  };
  assert.equal(summary(subscription, '2026-10-23'), 'Disney+ / Hulu · Available · Jul 29, 2026');
  assert.equal(summary(subscription, '2026-07-01'), 'Disney+ / Hulu · Coming Soon · Jul 29, 2026');
  const rumor = { ...fresh, releases: [{ ...fresh.releases[0], confidence: 'rumored' as const }] };
  assert.equal(summary(rumor, '2026-10-23'), 'Unconfirmed · Jun 30, 2026');
  assert.doesNotMatch(summary(rumor, '2026-10-23'), /Available/);
});

test('identified series cannot re-enter movie search through catalogue fallback, remote results or empty-query suggestions', () => {
  const series: Movie = { ...stale, id: '44', mediaType: 'series', theatrical: '2099-01-01' };
  assert.deepEqual(
    searchMatches([series, stale], [series, fresh], 'prada', '2026-10-25').map((movie) => movie.id),
    [fresh.id],
  );
  assert.deepEqual(searchMatches([series], [], '', '2026-10-25'), []);
  assert.deepEqual(
    searchMatches([stale], [], 'prada', '2026-10-25').map((movie) => movie.id),
    [stale.id],
  );
});

test('loaded library films match before the server responds and keep their place afterwards', () => {
  const saved = { ...stale, id: '1', title: 'Pradaland', saved: true };
  const other = { ...stale, id: '2', title: 'Prada Nights' };
  const ids = (results: Movie[]) =>
    searchMatches([other], results, 'prada', '2026-10-23', [saved]).map((movie) => movie.id);
  assert.deepEqual(ids([]), ['1', '2']);
  // The response supplies current metadata without moving or duplicating the saved film.
  assert.deepEqual(ids([other, fresh, { ...saved, year: '2025' }]), ['1', '2', fresh.id]);
  assert.equal(
    searchMatches([other], [{ ...saved, year: '2025' }], 'prada', '2026-10-23', [saved])[0].year,
    '2025',
  );
});
test('an exact title outranks a saved partial match', () => {
  const saved = { ...stale, id: '1', title: 'Anaconda Returns', saved: true };
  const exact = { ...stale, id: '2', title: 'Anaconda' };
  assert.deepEqual(
    searchMatches([], [exact], 'anaconda', '2026-10-23', [saved]).map((movie) => movie.id),
    ['2', '1'],
  );
});
test('title search ignores accents, punctuation and word breaks without matching unrelated words', () => {
  const finds = (query: string, title: string) => titleMatcher(query)(title);
  for (const query of ['spiderman', 'spider man', 'Spider-Man', 'spider'])
    assert.ok(finds(query, 'Spider-Man: Brand New Day'), query);
  assert.ok(finds('amelie', 'Amélie'));
  assert.ok(finds('freddys', "Five Nights at Freddy's 2"));
  assert.ok(finds('wall e', 'WALL·E'));
  assert.ok(finds('千と', '千と千尋の神隠し'));
  // Joined words must begin at a word, so letters spanning two words do not match.
  assert.ok(!finds('emen', 'The Menu'));
  assert.ok(!finds('!!!', 'The Menu'));
});

test('a list someone has acted on keeps its order while details, saves and later films arrive', () => {
  const film = (id: string, title: string, saved = false): Movie => ({
    ...stale,
    id,
    title,
    saved,
  });
  const shown = searchMatches(
    [],
    [film('1', 'Prada One'), film('2', 'Prada Two')],
    'prada',
    '2026-10-23',
  );
  // Saving ranks the second film first, and a later response adds a third.
  const next = searchMatches(
    [],
    [film('1', 'Prada One'), film('2', 'Prada Two', true), film('3', 'Prada Three')],
    'prada',
    '2026-10-23',
  );
  assert.equal(next[0].id, '2');
  const kept = keepShown(next, shown);
  assert.deepEqual(
    kept.map((movie) => movie.id),
    ['1', '2', '3'],
  );
  assert.equal(kept[1].saved, true);
  // A removed film that no list holds any more stays where it was.
  assert.deepEqual(
    keepShown([film('1', 'Prada One')], shown).map((movie) => movie.id),
    ['1', '2'],
  );
});
