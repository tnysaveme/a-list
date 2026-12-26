import test from 'node:test';
import assert from 'node:assert/strict';
import { cardRelease } from '../lib/card-release';
import type { Movie, Release } from '../lib/model';

const today = '2026-12-26';
const on = (kind: Release['kind'], date: string, more: Partial<Release> = {}): Release => ({
  kind,
  date,
  confidence: 'listed',
  source: 'https://example.com',
  sourceName: 'DVDs Release Dates',
  ...more,
});
const says = (releases: Release[], filter = 'all') => {
  const card = cardRelease(
    {
      id: '1',
      title: 'Film',
      year: '2026',
      source: '',
      poster: '',
      checkedAt: '',
      releases,
    } as Movie,
    filter,
    today,
  );
  return (
    card && [
      card.headline,
      card.unconfirmed ? 'Unconfirmed' : card.countdown,
      card.service,
      card.next && card.next.label + (card.next.unconfirmed ? ' Unconfirmed' : ''),
    ]
  );
};
const netflix = { platform: 'Netflix' };

test('an available film says so, and a rental adds nothing', () => {
  assert.deepEqual(says([on('Digital', '2026-11-26')]), ['Available now', null, null, null]);
  assert.deepEqual(says([on('PVOD', today)]), ['Available now', null, null, null]);
  assert.equal(says([]), null);
});

test('a service the film streams on comes before a later rental date', () => {
  const releases = [
    on('Subscription', '2026-10-01', { platform: 'Hulu' }),
    on('Digital', '2026-11-26'),
  ];
  assert.deepEqual(says(releases), ['Available now', null, 'Hulu', null]);
  const movie = { releases } as Movie;
  assert.equal(cardRelease(movie, 'available', today)?.date, '2026-10-01');
  assert.deepEqual(says([on('Subscription', '2026-10-01')]), [
    'Available now',
    null,
    'Subscription',
    null,
  ]);
});

test('a film to rent now names the service it reaches next', () => {
  const rental = on('Digital', '2026-11-26');
  assert.deepEqual(says([rental, on('Subscription', '2027-01-01', netflix)]), [
    'Available now',
    null,
    null,
    'Netflix Jan 1, 2027',
  ]);
  assert.deepEqual(
    says([rental, on('Subscription', '2026-12-30', { ...netflix, confidence: 'rumored' })]),
    ['Available now', null, null, 'Netflix Dec 30 Unconfirmed'],
  );
  // Coming Soon shows the release that put the film there.
  assert.deepEqual(says([rental, on('Subscription', '2027-01-01', netflix)], 'soon'), [
    'Jan 1, 2027',
    'in 6 days',
    'Netflix',
    null,
  ]);
});

test('upcoming dates count down for two weeks, and only when a source lists them', () => {
  const upcoming = (date: string, more?: Partial<Release>) => says([on('Digital', date, more)]);
  assert.deepEqual(upcoming('2026-12-27'), ['Tomorrow', null, null, null]);
  assert.deepEqual(upcoming('2026-12-29'), ['Dec 29', 'in 3 days', null, null]);
  assert.deepEqual(upcoming('2027-01-08'), ['Jan 8, 2027', 'in 13 days', null, null]);
  assert.deepEqual(upcoming('2027-01-09'), ['Jan 9, 2027', null, null, null]);
  const rumored = { confidence: 'rumored' } as const;
  assert.deepEqual(upcoming('2026-12-27', rumored), ['Dec 27', 'Unconfirmed', null, null]);
  // A guess that has passed is not availability.
  assert.deepEqual(upcoming('2026-12-20', rumored), ['Dec 20', 'Unconfirmed', null, null]);
});
