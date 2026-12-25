'use client';
import { releaseDay } from '../lib/release-day';
import { moveTotals, type LibraryMove } from '../lib/optimistic-library';
import type { MembershipChange } from '../lib/membership-motion';
import { pointerMotionAllowed, transitionContent, type Arrival } from '../lib/content-motion';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type SetStateAction,
} from 'react';
import { getApi, postApi } from '../lib/client-api';
import type { Movie } from '../lib/model';
import type { LibraryPage } from '../lib/pagination';
import { applyLibraryBatch, type BatchResult, type LibraryAction } from '../lib/library-batch';
import {
  applyShelfBatch,
  markDate,
  shelfAction,
  shelfForFilter,
  shelfOf,
  type ShelfChange,
  type ShelfDates,
} from '../lib/library-shelf';
import { refreshLoadedPages } from '../lib/collection-pages';
import { useCollectionAnchor } from './use-collection-anchor';
import { CollectionViewMemory } from '../lib/collection-view-memory';

import {
  initialQuery,
  sameQuery,
  type CollectionError,
  type CollectionQuery,
} from '../lib/collection-query';
import {
  checkList,
  collectionFreshMs,
  listDue,
  listingChanged,
  type CheckedList,
  type ConfirmedRevision,
} from '../lib/refresh-rules';
import type { LibraryInit } from '../lib/api-contract';
export type { LibraryInit } from '../lib/api-contract';
const emptyPage: LibraryPage = {
  movies: [],
  total: 0,
  filteredTotal: 0,
  trackedCount: 0,
  knownCount: 0,
  listedEvents: 0,
  rumoredEvents: 0,
  upcoming: null,
  nextOffset: null,
};
/** Libraries that came with a page already shown. Back can bring the same page, and them, again. */
const opened = new WeakSet<LibraryInit>();
function rememberView(
  views: CollectionViewMemory<LibraryPage>,
  query: { sort: string; filter: string },
  page: LibraryPage,
  day: string,
  extent: number,
  at = Date.now(),
) {
  views.remember(query, page, day, extent, at);
  // The full-account counts already prove these destinations are empty.
  for (const [shelf, total] of [
    ['watched', page.watchedTotal],
    ['downloaded', page.downloadedTotal],
  ] as const)
    if (total === 0 && query.filter !== shelf)
      views.remember(
        { sort: 'added', filter: shelf },
        { ...page, movies: [], filteredTotal: 0, nextOffset: null },
        day,
        25,
        at,
      );
}
export function useLibrary(
  sort: string,
  filter: string,
  notify: (message: string, error?: boolean) => void,
  initial?: LibraryInit | null,
) {
  const [library, updateLibrary] = useState<Movie[]>(initial?.movies || []),
    [page, setPage] = useState<LibraryPage>(initial || emptyPage);
  const displayed = useRef(library);
  useLayoutEffect(() => {
    displayed.current = library;
  }, [library]);
  const [ready, setReady] = useState(!!initial),
    [initializing, setInitializing] = useState(!initial),
    [pageBusy, setPageBusy] = useState(false),
    [busy, setBusy] = useState(false);
  const [membershipChange, setMembershipChange] = useState<MembershipChange | null>(null);
  const membershipVersion = useRef(0);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [pendingAction, setPendingAction] = useState<LibraryAction | null>(null);
  const [displayQuery, setDisplayQuery] = useState(initialQuery);
  const [loadError, setLoadError] = useState<CollectionError | null>(null);
  const applied = useRef(initialQuery);
  const freshAt = useRef(0);
  const freshDay = useRef(releaseDay());
  /** The revision of the displayed list. Only a library read moves it. */
  const revision = useRef(initial?.revision || null);
  /** The newest revision the server has named, which the offline copy follows. */
  const [confirmed, setConfirmed] = useState<ConfirmedRevision | null>(() =>
    initial?.revision ? { revision: initial.revision, at: Date.now() } : null,
  );
  const newest = useRef(confirmed);
  const noteRevision = useCallback((value: string | null | undefined) => {
    if (!value) return;
    newest.current = { revision: value, at: Date.now() };
    setConfirmed(newest.current);
  }, []);
  /** The small check that says whether a section's list has changed. */
  const readRevision = useCallback(
    async (section: 'library' | 'discover', signal?: AbortSignal) => {
      const current = await getApi('revision', signal);
      noteRevision(current.library);
      return section === 'library' ? current.library : current.revision;
    },
    [noteRevision],
  );
  const [views] = useState(() => new CollectionViewMemory<LibraryPage>());
  useEffect(() => {
    if (initial) {
      freshAt.current = opened.has(initial) ? 0 : Date.now();
      opened.add(initial);
      rememberView(views, initialQuery, initial, freshDay.current, 25, freshAt.current);
    }
  }, [initial, views]);
  const setLibrary = useCallback(
    (value: SetStateAction<Movie[]>) => {
      freshAt.current = 0;
      views.clear();
      updateLibrary(value);
    },
    [views],
  );
  const [loadReason, setLoadReason] = useState<'replace' | 'append' | 'refresh' | null>(null);
  const pageRequest = useRef(0),
    mutating = useRef(false);
  const active = useRef<AbortController | null>(null);
  const extent = useRef(25);
  const personalVersion = useRef(0);
  const mutationIds = useRef<ReadonlySet<string>>(new Set());
  const query = useRef({ sort, filter });
  const loading = useRef(false);
  const watching = useRef(false);
  const idle = useRef<Promise<void>>(Promise.resolve());
  /** Resolves once the change in progress is confirmed, so quick taps can follow in order. */
  const whenIdle = useCallback(() => idle.current, []);
  /** Tell the grid which films are about to move, before the server confirms it. */
  const announceMove = useCallback((action: LibraryAction, ids: string[]) => {
    setMembershipChange({
      key: ++membershipVersion.current,
      action,
      ids,
      pointer: pointerMotionAllowed(),
    });
  }, []);
  /** Keep confirmed totals in step until the next library read replaces them. */
  const applyMoves = useCallback(
    (moves: LibraryMove[]) => setPage((current) => moveTotals(current, moves)),
    [],
  );
  const captureAnchor = useCollectionAnchor(library);
  useEffect(() => () => active.current?.abort(), []);
  const initialize = useCallback(
    async (signal?: AbortSignal) => {
      const request = ++pageRequest.current;
      try {
        const data = await postApi('init', {}, signal);
        if (signal?.aborted || request !== pageRequest.current) return;
        updateLibrary(data.movies);
        freshAt.current = Date.now();
        revision.current = data.revision || null;
        noteRevision(data.revision);
        views.clear();
        rememberView(views, initialQuery, data, releaseDay(), 25);
        setPage(data);
        setReady(true);
        return data;
      } catch (error) {
        if (!signal?.aborted) notify((error as Error).message, true);
      } finally {
        if (!signal?.aborted) setInitializing(false);
      }
    },
    [notify, views, noteRevision],
  );
  const loadLibrary = useCallback(
    async (
      offset = 0,
      append = false,
      options = { sort, filter },
      parent?: AbortSignal,
      refresh = false,
      arrival: Arrival = 'none',
    ) => {
      // A background event must not interrupt an explicit filter or pagination request.
      if (parent?.aborted) return false;
      if (watching.current) {
        if (refresh) return false;
        // Another view can be asked for while a shelf change is confirmed; it opens right after.
        if (!append) {
          setPageBusy(true);
          setLoadReason('replace');
        }
        await idle.current;
        if (parent?.aborted) {
          setPageBusy(false);
          setLoadReason(null);
          return false;
        }
      }
      if (refresh && (loading.current || mutating.current)) return false;
      if (
        !refresh &&
        !append &&
        sameQuery(applied.current, options) &&
        (!!revision.current || Date.now() - freshAt.current < collectionFreshMs) &&
        freshDay.current === releaseDay()
      ) {
        // The displayed view is shown as it is. Its caller checks it if it is due.
        active.current?.abort();
        pageRequest.current++;
        loading.current = false;
        query.current = options;
        setPageBusy(false);
        setLoadReason(null);
        setLoadError(null);
        return true;
      }
      const cached = !refresh && !append ? views.read(options, releaseDay()) : null;
      if (cached) {
        active.current?.abort();
        pageRequest.current++;
        loading.current = false;
        query.current = options;
        setLoadError(null);
        setPageBusy(false);
        setLoadReason(null);
        const shelf = shelfForFilter(options.filter) !== shelfForFilter(applied.current.filter);
        const commit = () => {
          updateLibrary(cached.value.movies);
          setPage(cached.value);
          extent.current = cached.extent;
          applied.current = options;
          freshAt.current = cached.at;
          revision.current = cached.value.revision || null;
          freshDay.current = cached.day;
          setDisplayQuery(options);
        };
        if (arrival === 'switch') return transitionContent(commit, shelf ? 'shelf' : 'results');
        commit();
        return true;
      }
      if (!refresh) query.current = options;
      active.current?.abort();
      const requestedDay = releaseDay();
      const controller = new AbortController();
      active.current = controller;
      const signal = parent ? AbortSignal.any([parent, controller.signal]) : controller.signal;
      const request = ++pageRequest.current;
      const shelf = shelfForFilter(options.filter) !== shelfForFilter(applied.current.filter);
      if (refresh) views.clear();
      loading.current = true;
      setLoadError(null);
      setPageBusy(true);
      setLoadReason(refresh ? 'refresh' : append ? 'append' : 'replace');
      try {
        const ask = (at: number) =>
          getApi(`library?sort=${options.sort}&filter=${options.filter}&offset=${at}`, signal);
        const read = (at: number) =>
          (!refresh && !at && views.shared(options)?.catch(() => ask(at))) || ask(at);
        let data: LibraryPage;
        let reloadRange = false;
        for (let attempt = 0; ; attempt++) {
          const version = personalVersion.current;
          data =
            refresh || reloadRange
              ? await refreshLoadedPages(
                  read,
                  reloadRange ? Math.max(extent.current, offset + 25) : extent.current,
                )
              : await read(offset);
          if (signal.aborted || request !== pageRequest.current) return false;
          if (version === personalVersion.current) break;
          // Membership changes shift page offsets: rebuild the range instead of skipping a row.
          reloadRange ||= append;
          if (attempt === 2)
            throw new Error('Your library changed while loading. Please try again.');
        }
        if (refresh) captureAnchor();
        const commit = () => {
          if (!refresh) extent.current = append ? Math.max(extent.current, offset + 25) : 25;
          const ids = new Set(displayed.current.map((movie) => movie.id));
          const movies =
            append && !reloadRange
              ? [...displayed.current, ...data.movies.filter((movie) => !ids.has(movie.id))]
              : data.movies;
          displayed.current = movies;
          updateLibrary(movies);
          // Added pages keep the loaded list's older revision, so the next check covers them all.
          if (!append || reloadRange) revision.current = data.revision || null;
          noteRevision(data.revision);
          setPage(data);
          applied.current = options;
          freshAt.current = Date.now();
          freshDay.current = requestedDay;
          setDisplayQuery(options);
          rememberView(
            views,
            options,
            {
              ...data,
              revision: revision.current,
              movies,
            },
            requestedDay,
            extent.current,
          );
        };
        if (arrival !== 'none')
          return await transitionContent(commit, shelf ? 'shelf' : 'results', {
            valid: () => !signal.aborted && request === pageRequest.current,
          });
        commit();
        return true;
      } catch (error) {
        if (!signal?.aborted && request === pageRequest.current) {
          query.current = applied.current;
          setLoadError({ query: options, offset, append, refresh });
          notify((error as Error).message, true);
        }
        return false;
      } finally {
        if (request === pageRequest.current) {
          loading.current = false;
          setPageBusy(false);
          setLoadReason(null);
        }
      }
    },
    [sort, filter, notify, captureAnchor, views, noteRevision],
  );
  const refreshLibrary = useCallback(
    (signal?: AbortSignal) => loadLibrary(0, false, query.current, signal, true),
    [loadLibrary],
  );
  const checked = useMemo<CheckedList>(
    () => ({
      known: () => (freshDay.current === releaseDay() ? revision.current : null),
      confirm: () => {
        freshAt.current = Date.now();
      },
      refresh: refreshLibrary,
      due: () =>
        listDue(
          { revision: revision.current, at: freshAt.current, day: freshDay.current },
          newest.current,
          releaseDay(),
        ),
    }),
    [refreshLibrary],
  );
  /** Reads a list ahead of time, without showing it. Returns its films if they are new here. */
  const preload = useCallback(
    async (options: CollectionQuery) => {
      const day = releaseDay();
      if (
        mutating.current ||
        sameQuery(applied.current, options) ||
        views.has(options, day) ||
        views.shared(options)
      )
        return [];
      const { version } = views;
      const data = await views.share(
        options,
        getApi(`library?sort=${options.sort}&filter=${options.filter}&offset=0`),
      );
      if (version !== views.version || mutating.current) return [];
      noteRevision(data.revision);
      // The list may have been opened, and even extended, while this was being read.
      if (!views.has(options, day)) rememberView(views, options, data, day, 25);
      return data.movies;
    },
    [views, noteRevision],
  );
  const applyMovie = useCallback(
    (value: Movie) => {
      if (mutationIds.current.has(value.id)) return false;
      const shown = displayed.current.find((movie) => movie.id === value.id);
      if (shown && value.saved !== false && !listingChanged(shown, value)) {
        // Same place in the list: show the fuller card and leave the list as it is.
        updateLibrary((list) => list.map((movie) => (movie.id === value.id ? value : movie)));
        return true;
      }
      personalVersion.current++;
      if (!shown) {
        if (value.saved) void checkList(checked, () => readRevision('library')).catch(() => {});
        return true;
      }
      setLibrary((list) =>
        list.flatMap((movie) => {
          if (movie.id !== value.id) return [movie];
          if (value.saved === false || shelfOf(value) !== shelfForFilter(applied.current.filter))
            return [];
          return [value];
        }),
      );
      void refreshLibrary();
      return true;
    },
    [setLibrary, refreshLibrary, checked, readRevision],
  );
  const mutate = useCallback(
    async (
      action: LibraryAction,
      ids: string[],
      /** Undo only: the shelf dates that restored films had before they were removed. */
      restore?: Record<string, ShelfDates>,
      onCommit?: (result: BatchResult) => void,
    ) => {
      if (mutating.current) return null;
      let settled!: () => void;
      idle.current = new Promise((resolve) => {
        settled = resolve;
      });
      mutating.current = true;
      mutationIds.current = new Set(ids);
      announceMove(action, ids);
      freshAt.current = 0;
      views.clear();
      query.current = applied.current;
      setBusy(true);
      setPendingIds(new Set(ids));
      setPendingAction(action);
      pageRequest.current++;
      active.current?.abort();
      loading.current = false;
      setPageBusy(false);
      setLoadReason(null);
      try {
        const result = await applyLibraryBatch(action, ids, {
          read: async (chunk) =>
            (await getApi(`library/membership?ids=${chunk.join(',')}`)).membership,
          write: async (action, chunk) => {
            await postApi('library', {
              action,
              ids: chunk,
              ...(restore
                ? {
                    watchedAt: Object.fromEntries(
                      chunk.map((id) => [id, restore[id]?.watchedAt || null]),
                    ),
                    downloadedAt: Object.fromEntries(
                      chunk.map((id) => [id, restore[id]?.downloadedAt || null]),
                    ),
                  }
                : {}),
            });
          },
        });
        personalVersion.current++;
        const affected = new Set(result.completedIds);
        if (action === 'remove')
          setLibrary((current) => current.filter((movie) => !affected.has(movie.id)));
        // Publish every confirmed surface before releasing the optimistic overlay.
        onCommit?.(result);
        return result;
      } finally {
        mutating.current = false;
        mutationIds.current = new Set();
        setBusy(false);
        setPendingIds(new Set());
        setPendingAction(null);
        settled();
        // Confirmation is independent of the ancillary list read. Keep loaded pages.
        void refreshLibrary();
      }
    },
    [announceMove, refreshLibrary, setLibrary, views],
  );
  const mutateShelf = useCallback(
    async (
      change: ShelfChange,
      ids: string[],
      onCommit?: (result: Awaited<ReturnType<typeof applyShelfBatch>>) => void,
      /** Undo only: original dates to put back instead of the current time. */
      restore?: Record<string, ShelfDates>,
      /** Undo only: the films are coming back to the displayed shelf. */
      returning = false,
    ) => {
      if (mutating.current) return null;
      let settled!: () => void;
      idle.current = new Promise((resolve) => {
        settled = resolve;
      });
      mutating.current = true;
      mutationIds.current = new Set(ids);
      announceMove(returning ? 'add' : 'remove', ids);
      watching.current = true;
      freshAt.current = 0;
      views.clear();
      query.current = applied.current;
      pageRequest.current++;
      active.current?.abort();
      loading.current = false;
      setPageBusy(false);
      setLoadReason(null);
      setBusy(true);
      try {
        const read = (chunk: string[]) => getApi(`library/membership?ids=${chunk.join(',')}`);
        const date = markDate[change.mark];
        const result = await applyShelfBatch(change, ids, {
          read,
          write: async (chunk) => {
            if (change.on && restore) {
              await postApi('library', {
                action: 'add',
                ids: chunk,
                [date]: Object.fromEntries(chunk.map((id) => [id, restore[id]?.[date] || null])),
              });
              return read(chunk);
            }
            const state = await postApi('library', { action: shelfAction(change), ids: chunk });
            return {
              membership: state.membership || {},
              watched: state.watched || {},
              downloaded: state.downloaded || {},
            };
          },
        });
        personalVersion.current++;
        onCommit?.(result);
        return result;
      } finally {
        mutating.current = false;
        mutationIds.current = new Set();
        watching.current = false;
        setBusy(false);
        settled();
        void refreshLibrary();
      }
    },
    [announceMove, refreshLibrary, views],
  );
  return {
    library,
    setLibrary,
    applyMovie,
    page,
    ready,
    initializing,
    pageBusy,
    busy,
    pendingIds,
    pendingAction,
    membershipChange,
    whenIdle,
    announceMove,
    applyMoves,
    displayFilter: displayQuery.filter,
    displayQuery,
    loadError,
    loadReason,
    initialize,
    beginInitialization: () => setInitializing(true),
    loadLibrary,
    preload,
    refreshLibrary,
    checked,
    confirmed,
    readRevision,
    mutate,
    mutateShelf,
  };
}
