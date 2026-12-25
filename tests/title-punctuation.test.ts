import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDetail, parseSearchResults } from '../lib/sources';
import type { Movie } from '../lib/model';

const source = 'https://www.dvdsreleasedates.com/movies/3008/What-About-Bob?-(1991).html';
const film: Movie = {
  id: '3008',
  title: 'What About Bob?',
  year: '1991',
  poster: '',
  source,
  checkedAt: '2026-11-25T00:00:00Z',
  releases: [],
};
// The live page has no release heading, so its canonical address must identify the film.
const page = (canonical = source) =>
  `<link rel='canonical' href='${canonical}'/><h1 class='future'><span itemprop='name'>What About Bob?</span> (1991)</h1><a href='http://www.imdb.com/title/tt0103241/' itemprop='sameAs'>IMDb</a>`;

test('a question mark in a legacy film address is part of the title, not a query', () => {
  const movie = parseDetail(page(), film);
  assert.equal(movie.imdbId, 'tt0103241');
  assert.equal(movie.primaryListingUnavailable, true);
  assert.deepEqual(movie.releases, []);
  assert.deepEqual(
    parseSearchResults(page()).map((result) => [result.id, result.title, result.year]),
    [['3008', 'What About Bob?', '1991']],
  );
});

test('real address parameters and other films are still refused', () => {
  for (const canonical of [
    'https://www.dvdsreleasedates.com/movies/3008/What-About-Bob?film=other',
    'https://www.dvdsreleasedates.com/movies/3008/What-About-Bob?a=1&b=-(1991).html',
  ]) {
    assert.throws(() => parseDetail(page(canonical), film), /format changed/);
    assert.throws(() => parseSearchResults(page(canonical)), /identity mismatch/);
  }
  assert.throws(
    () => parseDetail(page(source.replace('/3008/', '/3009/')), film),
    /format changed/,
  );
});
