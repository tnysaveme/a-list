import test from 'node:test';
import assert from 'node:assert/strict';
import { catchUp, checkList, listDue, listingChanged, refreshGate } from '../lib/refresh-rules';
import { refreshLoadedPages } from '../lib/collection-pages';
import type { Movie } from '../lib/model';

test('focus, visibility and timer events share in-flight work and a freshness window', async () => {
  let clock = 0,
    calls = 0,
    finish = () => {};
  const refresh = refreshGate(
    () => {
      calls++;
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    },
    { now: () => clock },
  );
  await refresh();
  assert.equal(calls, 0, 'Initial view was just loaded');
  clock = 60_000;
  const focus = refresh(),
    visibility = refresh(),
    timer = refresh();
  await Promise.resolve();
  assert.equal(calls, 1);
  finish();
  await Promise.all([focus, visibility, timer]);
  clock += 1000;
  await refresh();
  assert.equal(calls, 1);
  clock += 60_000;
  const next = refresh();
  await Promise.resolve();
  assert.equal(calls, 2);
  finish();
  await next;
});

test('a failed refresh is retryable without waiting for the freshness window', async () => {
  let calls = 0;
  const refresh = refreshGate(
    async () => {
      if (++calls === 1) throw new Error('offline');
    },
    { now: () => 60_000, freshAt: 0 },
  );
  await assert.rejects(refresh(), /offline/);
  await refresh();
  assert.equal(calls, 2);
});

const [a, b] = ['a'.repeat(32), 'b'.repeat(32)];
function list(known: string | null) {
  const state = { known, server: known, loads: 0, confirmed: 0, works: true };
  return {
    state,
    check: () =>
      checkList(
        {
          known: () => state.known,
          confirm: () => void state.confirmed++,
          refresh: async () => {
            state.loads++;
            if (state.works) state.known = state.server;
            return state.works;
          },
          due: () => 'check',
        },
        async () => state.server!,
      ),
  };
}

test('a list that was read at the current revision is confirmed without another read', async () => {
  const { state, check } = list(a);
  await check();
  assert.deepEqual([state.loads, state.confirmed], [0, 1]);
  state.server = b;
  await check();
  await check();
  assert.deepEqual([state.loads, state.confirmed], [1, 2]);
});

test('an unknown revision, a failed read and an invalid answer never pass as current', async () => {
  const { state, check } = list(a);
  state.known = null;
  await check();
  assert.equal(state.loads, 1, 'a new day or an unproven list is read again');
  state.server = b;
  state.works = false;
  await assert.rejects(check(), /did not complete/);
  state.works = true;
  await check();
  assert.equal(state.loads, 3);
  state.server = 'invalid';
  await assert.rejects(check(), /Invalid/);
  assert.equal(state.loads, 3);
  assert.equal(state.confirmed, 0);
});

test('a change between two loaded pages leaves the list at its older revision', async () => {
  const range = await refreshLoadedPages(
    async (offset) => ({
      movies: [{ id: String(offset) }],
      nextOffset: offset ? null : 25,
      revision: offset ? b : a,
    }),
    50,
  );
  assert.equal(range.revision, a);
});

test('only a film’s title, dates or shelf can move it in a list', () => {
  const release = {
    kind: 'Digital',
    date: '2099-01-01',
    confidence: 'listed',
    source: 'https://example.invalid',
    sourceName: 'Fixture',
    platform: 'Apple TV',
  };
  const other = { ...release, kind: 'PVOD', date: '2099-02-01' };
  const film = {
    id: '1',
    title: 'Film',
    year: '2026',
    source: '',
    poster: '',
    checkedAt: '2026-12-01T00:00:00Z',
    watchedAt: null,
    downloadedAt: null,
    releases: [release, other],
  } as unknown as Movie;
  const change = (values: object) => listingChanged(film, { ...film, ...values } as Movie);
  assert.equal(change({}), false);
  assert.equal(change({ overview: 'Longer', poster: 'x', releaseCheckedAt: 'now' }), false);
  assert.equal(change({ releases: [other, { ...release, checkedAt: 'now' }] }), false);
  assert.equal(change({ watchedAt: undefined, downloadedAt: undefined }), false);
  assert.equal(change({ title: 'New title' }), true);
  assert.equal(change({ theatrical: '2026-01-01' }), true);
  assert.equal(change({ watchedAt: '2026-12-24T00:00:00Z' }), true);
  assert.equal(change({ releases: [release] }), true);
  assert.equal(change({ releases: [{ ...release, date: '2099-01-02' }, other] }), true);
  assert.equal(change({ releases: [{ ...release, confidence: 'rumored' }, other] }), true);
});

test('a remembered list is left alone for a minute, then checked, and read after a change', () => {
  const shown = { revision: a, at: 1000, day: 'today' };
  const due = (
    list: Partial<typeof shown>,
    confirmed: Parameters<typeof listDue>[1],
    now: number,
  ) => listDue({ ...shown, ...list }, confirmed, 'today', now);
  assert.equal(due({}, null, 60_000), 'nothing');
  assert.equal(due({}, null, 61_000), 'check');
  assert.equal(due({}, { revision: a, at: 50_000 }, 100_000), 'nothing', 'confirmed since');
  assert.equal(due({}, { revision: b, at: 2000 }, 3000), 'read', 'known to have changed');
  assert.equal(due({}, { revision: b, at: 500 }, 3000), 'nothing', 'read after that answer');
  assert.equal(due({ at: 0 }, { revision: a, at: 2000 }, 3000), 'read', 'changed here');
  assert.equal(due({ day: 'yesterday' }, null, 3000), 'read');
  assert.equal(
    listDue({ ...shown, revision: null, at: 0 }, null, 'today', 3000),
    'nothing',
    'a list without a revision was read before it was shown',
  );
});

test('catching up asks for as little as the list needs', async () => {
  for (const [due, expected] of [
    ['nothing', []],
    ['check', ['check', 'confirm']],
    ['read', ['read']],
  ] as const) {
    const calls: string[] = [];
    await catchUp(
      {
        known: () => a,
        confirm: () => void calls.push('confirm'),
        refresh: async () => !!calls.push('read'),
        due: () => due,
      },
      async () => {
        calls.push('check');
        return a;
      },
    );
    assert.deepEqual(calls, expected);
  }
});
