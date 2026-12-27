import test from 'node:test';
import assert from 'node:assert/strict';
import { theatricalStatus } from '../lib/theatrical';
import { calendarReleases, type Movie } from '../lib/model';
import { discoverMovies } from '../lib/catalogue-view';

const film = (theatrical?: string, extra: Partial<Movie> = {}): Movie => ({
  id: '1',
  title: 'A Film',
  year: '2026',
  poster: '',
  source: 'https://www.dvdsreleasedates.com/movies/1/a-film',
  checkedAt: '2026-12-23T00:00:00Z',
  releases: [],
  theatrical,
  ...extra,
});
const today = '2026-12-23';
const at = (theatrical?: string, day = today) => theatricalStatus(film(theatrical), day);

test('cinema dates read as upcoming, current or past, never as a home release', () => {
  assert.equal(at('2026-12-25')?.label, 'In Theatres Dec 25');
  assert.equal(at('2027-01-08')?.label, 'In Theatres Jan 8, 2027');
  assert.equal(at('2026-12-23')?.label, 'In Theatres Today');
  assert.equal(at('2026-11-06')?.label, 'In Theatres Since Nov 6');
  assert.equal(at('2026-10-24')?.label, 'In Theatres Since Oct 24');
  assert.equal(at('2026-10-23')?.label, 'Opened in Theatres Oct 23');
});

test('estimates name parts of months, narrow with time and stop once the usual window has passed', () => {
  assert.equal(at('2026-12-25')?.estimate, 'Mid Jan – Early Feb');
  assert.equal(at('2026-12-18')?.estimate, 'Early Jan – Early Feb');
  assert.equal(at('2026-11-27')?.estimate, 'Late Dec – Mid Jan');
  assert.equal(at('2026-06-01', '2026-06-01')?.estimate, 'Mid Jun – Mid Jul');
  assert.equal(at('2026-07-15', '2026-07-15')?.estimate, 'Early – Late Aug');
  assert.equal(at('2027-12-17')?.estimate, 'Early Jan – Early Feb 2028');
  // Days already gone are not offered as a guess.
  assert.equal(at('2026-06-05', '2026-07-10')?.estimate, 'Early – Late Jul');
  assert.equal(at('2026-06-05', '2026-07-20')?.estimate, 'Mid – Late Jul');
  assert.equal(at('2026-06-05', '2026-07-21')?.estimate, 'Late Jul');
  assert.equal(at('2026-11-07')?.estimate, 'Late Dec');
  assert.equal(at('2026-11-07')?.overdue, false);
  assert.equal(at('2026-11-06')?.estimate, null);
  assert.equal(at('2026-11-06')?.overdue, true);
  assert.equal(at('2026-03-20')?.overdue, false);
});

test('a listed home date, a series or an unusable date gives no cinema status', () => {
  const listed = film('2026-11-06', {
    releases: [
      {
        kind: 'Digital',
        date: '2027-01-05',
        confidence: 'listed',
        source: 'https://www.dvdsreleasedates.com/movies/1/a-film',
        sourceName: 'DVDs Release Dates',
      },
    ],
  });
  assert.equal(theatricalStatus(listed, today), null);
  assert.equal(theatricalStatus(film('2026-11-06', { mediaType: 'series' }), today), null);
  for (const value of [undefined, '', 'soon', '2026-13-40']) assert.equal(at(value), null);
  assert.equal(at('2026-11-06', ''), null);
});

test('a cinema date or estimate stays out of the calendar and the dated filters', () => {
  const movie = film('2026-12-25');
  assert.deepEqual(calendarReleases(movie), []);
  assert.equal(discoverMovies([movie], 'soon', 'release', today).length, 0);
  assert.equal(discoverMovies([movie], 'available', 'release', today).length, 0);
  assert.equal(discoverMovies([movie], 'unknown', 'release', today).length, 1);
});
