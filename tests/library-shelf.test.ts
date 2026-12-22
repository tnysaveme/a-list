import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyShelfBatch,
  shelfOf,
  withShelf,
  type LibraryState,
  type ShelfMark,
} from '../lib/library-shelf';
import { CatalogueMemory } from '../lib/catalogue-memory';
import { libraryInput } from '../lib/api-validation';
import type { Movie } from '../lib/model';

const stamp = '2026-11-04T12:00:00.000Z';
/** Account state for film 1 as the API returns it. */
const state = (
  saved: boolean,
  watchedAt: string | null,
  downloadedAt: string | null = null,
): LibraryState => ({
  membership: { '1': saved },
  watched: { '1': watchedAt },
  downloaded: { '1': downloadedAt },
});
const change = (on: boolean, mark: ShelfMark = 'watched') => ({ mark, on });
test('absent or concurrently removed films cannot be reported as saved by an unwatch', async () => {
  let writes = 0;
  const absent = await applyShelfBatch(change(false), ['1'], {
    read: async () => state(false, null),
    write: async () => {
      writes++;
      return state(false, null);
    },
  });
  assert.equal(writes, 0);
  assert.deepEqual(absent.completedIds, []);
  assert.deepEqual(absent.shelf, {});
  let reads = 0;
  const removed = await applyShelfBatch(change(false), ['1'], {
    read: async () => (++reads === 1 ? state(true, stamp) : state(false, null)),
    write: async () => state(false, null),
  });
  assert.deepEqual(removed.completedIds, []);
  assert.deepEqual(removed.remainingIds, ['1']);
  assert.deepEqual(removed.shelf, {});
});
test('watched changes reconcile a lost response and remain idempotent', async () => {
  let watchedAt: string | null = null,
    writes = 0;
  const io = {
    read: async () => state(true, watchedAt),
    write: async () => {
      watchedAt = stamp;
      writes++;
      throw Error('response lost');
    },
  };
  const result = await applyShelfBatch(change(true), ['1'], io);
  assert.deepEqual(result.changedIds, ['1']);
  assert.equal(result.shelf['1'].watchedAt, stamp);
  assert.deepEqual((await applyShelfBatch(change(true), ['1'], io)).changedIds, []);
  assert.equal(writes, 1);
});
test('failed and unconfirmed watch writes never claim success or invent a timestamp', async () => {
  const failed = await applyShelfBatch(change(true), ['1'], {
    read: async () => state(true, null),
    write: async () => {
      throw Error('unavailable');
    },
  });
  assert.deepEqual(failed.remainingIds, ['1']);
  assert.deepEqual(failed.shelf, {});
  let reads = 0;
  const acknowledged = await applyShelfBatch(change(true), ['1'], {
    read: async () => {
      if (reads++) throw Error('unavailable');
      return state(true, null);
    },
    write: async () => state(true, stamp),
  });
  assert.equal(acknowledged.shelf['1'].watchedAt, stamp);
  assert.equal(acknowledged.reconciled, false);
});
test('moving back to To Watch clears the date and shared fallback retains personal state', async () => {
  const result = await applyShelfBatch(change(false), ['1'], {
    read: (() => {
      let reads = 0;
      return async () => state(true, reads++ ? null : stamp);
    })(),
    write: async () => state(true, null),
  });
  assert.deepEqual(result.shelf, { '1': { watchedAt: null, downloadedAt: null } });
  const movie = {
    id: '1',
    title: 'Film',
    year: '2026',
    poster: '',
    source: '',
    checkedAt: stamp,
    releases: [],
    saved: true,
  } as Movie;
  const memory = new CatalogueMemory([movie]);
  const epoch = memory.epoch;
  memory.recordShelf({ '1': { watchedAt: stamp, downloadedAt: null } });
  memory.remember([movie], epoch === memory.epoch);
  assert.equal(memory.fallback([movie])[0].watchedAt, stamp);
  assert.equal(memory.fallback([movie])[0].tracked, false);
  memory.recordShelf({ '1': { watchedAt: null, downloadedAt: null } });
  assert.equal(memory.fallback([movie])[0].tracked, true);
});
test('watched restoration is bounded to the requested films and valid timestamps', () => {
  assert.equal(libraryInput({ action: 'watch', ids: ['1'] }).action, 'watch');
  assert.equal(
    libraryInput({ action: 'add', ids: ['1'], watchedAt: { '1': stamp } }).watchedAt?.['1'],
    stamp,
  );
  for (const body of [
    { action: 'add', ids: ['1'], watchedAt: { '2': stamp } },
    { action: 'add', ids: ['1'], watchedAt: { '1': 'not a date' } },
    { action: 'watch', ids: ['1'], watchedAt: { '1': stamp } },
  ])
    assert.throws(() => libraryInput(body));
});

test('downloaded films leave tracking, and watched takes precedence without losing the download', () => {
  const film = { watchedAt: null, downloadedAt: null };
  const downloaded = withShelf(film, true, { downloadedAt: stamp });
  assert.equal(shelfOf(downloaded), 'downloaded');
  assert.equal(downloaded.tracked, false);
  const watched = withShelf(downloaded, true, { watchedAt: stamp });
  assert.equal(shelfOf(watched), 'watched');
  const unwatched = withShelf(watched, true, { watchedAt: null });
  assert.equal(shelfOf(unwatched), 'downloaded', 'unwatching returns a film to Downloaded');
  assert.equal(unwatched.tracked, false);
  assert.equal(withShelf(unwatched, true, { downloadedAt: null }).tracked, true);
  assert.deepEqual(withShelf(watched, false), {
    watchedAt: null,
    downloadedAt: null,
    saved: false,
    tracked: false,
  });
});
test('downloaded changes reconcile a lost response and report the whole shelf state', async () => {
  let downloadedAt: string | null = null,
    writes = 0;
  const io = {
    read: async () => state(true, null, downloadedAt),
    write: async () => {
      downloadedAt = stamp;
      writes++;
      throw Error('response lost');
    },
  };
  const result = await applyShelfBatch(change(true, 'downloaded'), ['1'], io);
  assert.deepEqual(result.changedIds, ['1']);
  assert.deepEqual(result.shelf, { '1': { watchedAt: null, downloadedAt: stamp } });
  assert.deepEqual(
    (await applyShelfBatch(change(true, 'downloaded'), ['1'], io)).changedIds,
    [],
    'repeating a confirmed change writes nothing',
  );
  assert.equal(writes, 1);
});
test('downloaded restoration follows the same bounds as watched restoration', () => {
  assert.equal(libraryInput({ action: 'download', ids: ['1'] }).action, 'download');
  assert.equal(libraryInput({ action: 'undownload', ids: ['1'] }).action, 'undownload');
  assert.deepEqual(
    libraryInput({
      action: 'add',
      ids: ['1'],
      watchedAt: { '1': null },
      downloadedAt: { '1': stamp },
    }),
    { action: 'add', ids: ['1'], watchedAt: { '1': null }, downloadedAt: { '1': stamp } },
  );
  for (const body of [
    { action: 'add', ids: ['1'], downloadedAt: { '2': stamp } },
    { action: 'add', ids: ['1'], downloadedAt: { '1': 'not a date' } },
    { action: 'download', ids: ['1'], downloadedAt: { '1': stamp } },
    { action: 'toString', ids: ['1'] },
  ])
    assert.throws(() => libraryInput(body));
});
