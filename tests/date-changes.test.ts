import test from 'node:test';
import assert from 'node:assert/strict';
import { dateChangesInput } from '../lib/api-validation';
import {
  changeLines,
  remainingChanges,
  type DateChange,
  type DateChanges,
} from '../lib/date-changes';
import type { Movie } from '../lib/model';
import { moveTotals } from '../lib/optimistic-library';
import type { LibraryPage } from '../lib/pagination';

const listed = (date: string) => ({ date, confidence: 'listed' as const });
const change = (value: Partial<DateChange>): DateChange => ({
  kind: 'Digital',
  previous: null,
  current: listed('2099-01-01'),
  platform: null,
  ...value,
});
const summary = (through: string | null, ...ids: string[]): DateChanges => ({
  through,
  films: ids.map((id) => ({ movie: { id } as Movie, changes: [change({})] })),
});
const ids = (films: DateChanges['films']) => films.map(({ movie }) => movie.id);
const early = '2026-12-25T10:00:00.000000Z',
  late = '2026-12-25T10:00:00.000001Z';

test('one change to several ways of watching reads once, and different ones stay apart', () => {
  const lines = (...changes: DateChange[]) => changeLines(changes).map((line) => line.services);
  assert.deepEqual(lines(change({ kind: 'PVOD' }), change({})), ['Rent or buy']);
  assert.deepEqual(lines(change({ kind: 'PVOD' })), ['Premium rent or buy']);
  assert.deepEqual(lines(change({}), change({ kind: 'Subscription', platform: 'MUBI' })), [
    'Rent or buy · MUBI',
  ]);
  assert.deepEqual(
    lines(change({}), change({ kind: 'Subscription', current: listed('2099-02-01') })),
    ['Rent or buy', 'Subscription'],
  );
  assert.equal(
    lines(
      change({}),
      change({ kind: 'PVOD', previous: { ...listed('2099-01-01'), confidence: 'rumored' } }),
    ).length,
    2,
  );
});

test('the summary loses films at once, gains them later and stays dismissed', () => {
  assert.deepEqual(ids(remainingChanges(summary(early, 'a', 'b'), summary(late, 'b', 'c'), null)), [
    'b',
  ]);
  assert.deepEqual(remainingChanges(summary(early, 'a'), summary(early, 'a'), early), []);
  assert.deepEqual(ids(remainingChanges(summary(late, 'a'), summary(late, 'a'), early)), ['a']);
  assert.deepEqual(remainingChanges(undefined, undefined, null), []);
  const page = { dateChanges: summary(early, 'a', 'b') } as LibraryPage;
  const moved = moveTotals(page, [{ id: 'a', from: 'watchlist', to: 'downloaded', shown: -1 }]);
  assert.deepEqual(ids(moved.dateChanges!.films), ['b']);
});

test('dismissing needs the exact time the summary carried', () => {
  assert.equal(dateChangesInput({ through: early }), early);
  for (const through of [
    undefined,
    5,
    '',
    '2026-12-25',
    '2026-13-45T10:00:00.000000Z',
    `${early} `,
  ])
    assert.throws(() => dateChangesInput({ through }), /Invalid date summary/);
});
