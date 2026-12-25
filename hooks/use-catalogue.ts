'use client';
import { releaseDay } from '../lib/release-day';
import {
  initialQuery,
  sameQuery,
  type CollectionError,
  type CollectionQuery,
} from '../lib/collection-query';
import { CollectionViewMemory } from '../lib/collection-view-memory';
import {
  collectionFreshMs,
  listDue,
  listingChanged,
  type CheckedList,
  type ConfirmedRevision,
} from '../lib/refresh-rules';
import { transitionContent, type Arrival } from '../lib/content-motion';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type SetStateAction,
} from 'react';
import { cataloguePage, type CatalogueOptions, type CataloguePage } from '../lib/catalogue-view';
import { getApi } from '../lib/client-api';
import { CatalogueMemory } from '../lib/catalogue-memory';
import type { Movie } from '../lib/model';
import type { ShelfDates } from '../lib/library-shelf';
import { refreshLoadedPages } from '../lib/collection-pages';
import { useCollectionAnchor } from './use-collection-anchor';

export function useCatalogue(
  initial: CataloguePage,
  onError: (message: string, error?: boolean) => void,
) {
  const [catalogue, updateCatalogue] = useState(initial.movies);
  const displayed = useRef(catalogue);
  useLayoutEffect(() => {
    displayed.current = catalogue;
  }, [catalogue]);
  const [page, setPage] = useState(initial),
    [busy, setBusy] = useState(false);
  const [loadReason, setLoadReason] = useState<'replace' | 'append' | 'refresh' | null>(null);
  const [displayQuery, setDisplayQuery] = useState(initialQuery);
  const [loadError, setLoadError] = useState<CollectionError | null>(null);
  const applied = useRef(initialQuery);
  const freshAt = useRef(0);
  const freshDay = useRef(releaseDay());
  /** The revision of the displayed films. Only a Discover read moves it. */
  const revision = useRef(initial.revision || null);
  useEffect(() => {
    if (!initial.stale) freshAt.current = Date.now();
  }, [initial.stale]);
  /** Whether the displayed films were current when read, so they can be shown again at once. */
  const lasting = useRef(false);
  /** The newest revision the server has named for Discover. */
  const newest = useRef<ConfirmedRevision | null>(null);
  const [views] = useState(() => new CollectionViewMemory<CataloguePage>());
  /** After a change made here, every list is still shown at once but read again when opened. */
  const expire = useCallback(() => {
    freshAt.current = 0;
    views.expire();
  }, [views]);
  const setCatalogue = useCallback(
    (value: SetStateAction<Movie[]>) => {
      expire();
      updateCatalogue(value);
    },
    [expire],
  );
  const extent = useRef(25);
  const loading = useRef(false);
  const query = useRef<CatalogueOptions>({});
  const captureAnchor = useCollectionAnchor(catalogue);
  const current = useRef<AbortController | null>(null),
    fallback = useRef<Movie[] | null>(null);
  const [memory] = useState(() => new CatalogueMemory(initial.movies));
  const pages = useRef(new Map<string, CataloguePage>());
  const recordMembership = useCallback(
    (values: Record<string, boolean>) => {
      expire();
      memory.recordMembership(values);
    },
    [memory, expire],
  );
  const applyMovie = useCallback(
    (value: Movie) => {
      const shown = memory.movies.get(value.id);
      // Reading the same facts again leaves Discover as current as it was.
      if (
        !shown ||
        listingChanged(shown, value) ||
        memory.membership.get(value.id) !== (value.saved ?? memory.membership.get(value.id))
      )
        expire();
      memory.remember([value]);
      if (typeof value.saved === 'boolean') memory.recordMembership({ [value.id]: value.saved });
      updateCatalogue((list) => list.map((movie) => (movie.id === value.id ? value : movie)));
    },
    [memory, expire],
  );
  const recordShelf = useCallback(
    (values: Record<string, ShelfDates>) => {
      expire();
      memory.recordShelf(values);
    },
    [memory, expire],
  );
  useEffect(() => () => current.current?.abort(), []);

  const stopReading = useCallback(() => {
    current.current?.abort();
    current.current = null;
    loading.current = false;
    setBusy(false);
    setLoadReason(null);
  }, []);
  const load = useCallback(
    async (
      options: CatalogueOptions = {},
      append = false,
      parent?: AbortSignal,
      refresh = false,
      arrival: Arrival = 'none',
    ) => {
      if (refresh && loading.current) return false;
      const requested = { sort: options.sort || 'release', filter: options.filter || 'all' };
      if (
        !refresh &&
        !append &&
        sameQuery(applied.current, requested) &&
        (lasting.current || Date.now() - freshAt.current < collectionFreshMs) &&
        freshDay.current === releaseDay()
      ) {
        // The displayed list is shown as it is. Its caller checks it if it is due.
        stopReading();
        query.current = requested;
        setLoadError(null);
        return true;
      }
      const remembered = !refresh && !append ? views.read(requested, releaseDay()) : null;
      if (remembered) {
        stopReading();
        query.current = requested;
        setLoadError(null);
        const commit = () => {
          updateCatalogue(memory.fallback(remembered.value.movies));
          setPage(remembered.value);
          extent.current = remembered.extent;
          applied.current = requested;
          freshAt.current = remembered.at;
          revision.current = remembered.value.revision || null;
          lasting.current = !!revision.current;
          freshDay.current = remembered.day;
          setDisplayQuery(requested);
        };
        if (arrival === 'switch') return transitionContent(commit, 'results');
        commit();
        return true;
      }
      if (!refresh) query.current = requested;
      current.current?.abort();
      const requestedDay = releaseDay();
      const controller = new AbortController();
      current.current = controller;
      const signal = parent ? AbortSignal.any([parent, controller.signal]) : controller.signal;
      setLoadError(null);
      setBusy(true);
      loading.current = true;
      setLoadReason(refresh ? 'refresh' : append ? 'append' : 'replace');
      const epoch = memory.epoch;
      try {
        const read = async (offset: number): Promise<CataloguePage> => {
          const params = new URLSearchParams({
            sort: options.sort || 'release',
            filter: options.filter || 'all',
            offset: String(offset),
          });
          let data: CataloguePage;
          try {
            const ask = () => getApi(`catalogue?${params}`, signal);
            data = await ((!refresh && !offset && views.shared(requested)?.catch(ask)) || ask());
            signal.throwIfAborted();
            memory.remember(data.movies, epoch === memory.epoch);
            data = { ...data, movies: memory.fallback(data.movies) };
            pages.current.set(params.toString(), data);
            if (pages.current.size > 10) pages.current.delete(pages.current.keys().next().value!);
          } catch {
            signal.throwIfAborted();
            fallback.current ??= (await import('../lib/catalogue.json')).default as Movie[];
            signal.throwIfAborted();
            const day = releaseDay();
            const previous = pages.current.get(params.toString());
            data = previous
              ? {
                  ...previous,
                  movies: memory.fallback(previous.movies),
                  stale: true,
                  provenance: 'fallback',
                }
              : {
                  ...cataloguePage(
                    memory.fallback(fallback.current, true),
                    { ...options, offset },
                    day,
                  ),
                  stale: true,
                  checkedAt: null,
                  provenance: 'fallback',
                };
          }
          signal.throwIfAborted();
          // A partial background refresh must not replace the last coherent live range.
          if (refresh && data.stale)
            throw new Error('Could not refresh films. Keeping the loaded films.');
          return data;
        };
        const data = refresh
          ? await refreshLoadedPages(read, extent.current)
          : await read(options.offset || 0);
        if (signal.aborted) return false;
        if (refresh) captureAnchor();
        data.movies = memory.fallback(data.movies);
        const commit = () => {
          if (!refresh)
            extent.current = append ? Math.max(extent.current, (options.offset || 0) + 25) : 25;
          const ids = new Set(displayed.current.map((movie) => movie.id));
          const movies = append
            ? [...displayed.current, ...data.movies.filter((movie) => !ids.has(movie.id))]
            : data.movies;
          displayed.current = movies;
          updateCatalogue(movies);
          setPage(data);
          applied.current = requested;
          freshAt.current = data.stale ? 0 : Date.now();
          // Added pages keep the loaded range's older revision, so the next check covers them all.
          if (!append)
            revision.current = data.provenance === 'fallback' ? null : data.revision || null;
          freshDay.current = requestedDay;
          setDisplayQuery(requested);
          lasting.current = !data.stale && !!revision.current;
          if (data.stale) return;
          if (data.revision) newest.current = { revision: data.revision, at: Date.now() };
          views.remember(
            requested,
            { ...data, revision: revision.current, movies },
            requestedDay,
            extent.current,
            // A change made here while this was being read may not be in it.
            epoch === memory.epoch ? Date.now() : 0,
          );
        };
        if (arrival !== 'none')
          return await transitionContent(commit, 'results', {
            valid: () => !signal.aborted && current.current === controller,
          });
        commit();
        return true;
      } catch (error) {
        if (!signal.aborted && current.current === controller) {
          query.current = applied.current;
          setLoadError({ query: requested, offset: options.offset || 0, append, refresh });
          onError(error instanceof Error ? error.message : 'Could not load films.', true);
        }
        return false;
      } finally {
        if (current.current === controller) {
          loading.current = false;
          setBusy(false);
          setLoadReason(null);
        }
      }
    },
    [onError, memory, captureAnchor, views, stopReading],
  );
  const refresh = useCallback(
    (signal?: AbortSignal) => load(query.current, false, signal, true),
    [load],
  );
  const checked = useMemo<CheckedList>(
    () => ({
      known: () => (freshDay.current === releaseDay() ? revision.current : null),
      confirm: () => {
        freshAt.current = Date.now();
        if (revision.current) newest.current = { revision: revision.current, at: freshAt.current };
      },
      refresh,
      due: () =>
        listDue(
          {
            revision: lasting.current ? revision.current : null,
            at: freshAt.current,
            day: freshDay.current,
          },
          newest.current,
          releaseDay(),
        ),
    }),
    [refresh],
  );
  /** Reads a list ahead of time, without showing it. Returns its films if they are new here. */
  const preload = useCallback(
    async (options: CollectionQuery) => {
      const day = releaseDay();
      if (
        loading.current ||
        (lasting.current && sameQuery(applied.current, options)) ||
        views.has(options, day) ||
        views.shared(options)
      )
        return [];
      const { epoch } = memory;
      const params = new URLSearchParams({ ...options, offset: '0' });
      const data = await views.share(options, getApi(`catalogue?${params}`));
      if (data.stale || views.has(options, day)) return [];
      const unchanged = epoch === memory.epoch;
      memory.remember(data.movies, unchanged);
      if (data.revision) newest.current = { revision: data.revision, at: Date.now() };
      views.remember(options, data, day, 25, unchanged ? Date.now() : 0);
      return data.movies;
    },
    [memory, views],
  );
  return {
    catalogue,
    setCatalogue,
    page,
    busy,
    loadReason,
    displayFilter: displayQuery.filter,
    displayQuery,
    loadError,
    load,
    preload,
    refresh,
    checked,
    applyMovie,
    recordMembership,
    recordShelf,
  };
}
