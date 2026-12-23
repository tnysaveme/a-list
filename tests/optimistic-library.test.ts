import test from 'node:test';
import assert from 'node:assert/strict';
import { moveTotals, placeFilms, type LibraryMove } from '../lib/optimistic-library';
import type { LibraryPage } from '../lib/pagination';
import type { Movie } from '../lib/model';

const film = (id: string) => ({ id, title: id }) as Movie;
const release = { kind: 'Digital', date: '2026-12-25' } as never;
const page = {
  movies: [],
  total: 10,
  watchedTotal: 2,
  downloadedTotal: 1,
  filteredTotal: 7,
  trackedCount: 7,
  knownCount: 7,
  listedEvents: 7,
  rumoredEvents: 0,
  upcoming: film('a'),
  upcomingRelease: release,
  weekReleases: [
    { movie: film('a'), release },
    { movie: film('b'), release },
  ],
  nextOffset: null,
} as LibraryPage;
const move = (id: string, from: LibraryMove['from'], to: LibraryMove['to'], shown = -1) =>
  ({ id, from, to, shown }) as LibraryMove;

test('moves keep every shelf total in step and leave the confirmed page alone', () => {
  const next = moveTotals(page, [move('a', 'watchlist', 'downloaded'), move('c', 'watched', null)]);
  assert.equal(next.total, 9);
  assert.equal(next.downloadedTotal, 2);
  assert.equal(next.watchedTotal, 1);
  assert.equal(next.trackedCount, 6);
  assert.equal(next.filteredTotal, 5);
  assert.deepEqual(
    next.weekReleases?.map((entry) => entry.movie.id),
    ['b'],
  );
  assert.equal(next.upcoming?.id, 'b');
  assert.equal(page.total, 10);
  assert.equal(moveTotals(page, []), page);
});

test('an added film joins To Watch, and unchanged or empty shelves never drift', () => {
  const added = moveTotals(page, [move('z', null, 'watchlist', 0)]);
  assert.equal(added.total, 11);
  assert.equal(added.trackedCount, 8);
  assert.equal(added.filteredTotal, 7);
  const same = moveTotals(page, [move('a', 'watchlist', 'watchlist', 0), move('q', null, null, 0)]);
  assert.deepEqual(same, page);
  assert.equal(moveTotals({ ...page, total: 0 }, [move('a', 'watchlist', null)]).total, 0);
});

test('returning films go back between their old neighbours without duplicates', () => {
  const order = ['a', 'b', 'c', 'd'];
  const ids = (list: Movie[]) => list.map((item) => item.id);
  assert.deepEqual(
    ids(placeFilms([film('a'), film('d'), film('new')], [film('c'), film('b')], order)),
    ['a', 'b', 'c', 'd', 'new'],
  );
  assert.deepEqual(ids(placeFilms([], [film('d'), film('a')], order)), ['a', 'd']);
  const list = [film('a'), film('b')];
  assert.equal(placeFilms(list, [film('a'), film('unknown')], order), list);
});
