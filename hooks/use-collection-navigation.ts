'use client';
import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { flushSync } from 'react-dom';
import type { LibraryInit } from '../lib/api-contract';
import type { CollectionQuery } from '../lib/collection-query';
import { spatialMotionAllowed, transitionContent } from '../lib/content-motion';
import { shelfForFilter, type Shelf } from '../lib/library-shelf';
import { catchUp } from '../lib/refresh-rules';
import { navigationUrl, readNavigation, type CollectionNavigation } from '../lib/navigation-state';
import type { useCatalogue } from './use-catalogue';
import type { CollectionView } from './use-collection-view';
import { isDialogNavigation } from './use-dialog-history';
import type { useLibrary } from './use-library';
import { useSectionScroll } from './use-section-scroll';
import type { SelectionStore } from './use-selection';

function writeNavigation(target: CollectionNavigation, replace = false) {
  const url = navigationUrl(window.location.href, target);
  if (replace) window.history.replaceState(window.history.state, '', url);
  else if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`)
    window.history.pushState(window.history.state, '', url);
}

/** Moves between lists, filters and sorts, and keeps the address and Back button in step. */
export function useCollectionNavigation({
  collection,
  library,
  catalogue,
  selection,
  configureCalendar,
  initialLibrary,
  initialNavigation,
}: {
  collection: CollectionView;
  library: ReturnType<typeof useLibrary>;
  catalogue: ReturnType<typeof useCatalogue>;
  selection: SelectionStore;
  configureCalendar: (data: LibraryInit) => void;
  initialLibrary: LibraryInit | null;
  initialNavigation: CollectionNavigation | null;
}) {
  const { view, setView, filter, setFilter, sort, setSort, restoring, setRestoring } = collection;
  const {
    initializing,
    pageBusy,
    displayQuery: libraryDisplayQuery,
    loadError: libraryError,
    initialize: initializeLibrary,
    beginInitialization,
    loadLibrary,
    refreshLibrary,
    checked: libraryChecked,
    readRevision,
  } = library;
  const {
    busy: catalogueBusy,
    displayQuery: catalogueDisplayQuery,
    loadError: catalogueError,
    load: loadCatalogue,
    refresh: refreshCatalogue,
    checked: catalogueChecked,
  } = catalogue;
  const { selecting, clear: clearSelection } = selection;
  const requestedShelf = shelfForFilter(filter);
  const watchlistQuery = useRef<CollectionQuery>({ sort: 'release', filter: 'all' });
  const sectionQueries = useRef<Record<'library' | 'discover', CollectionQuery>>({
    library: { sort: 'release', filter: 'all' },
    discover: { sort: 'release', filter: 'all' },
  });
  const scroll = useSectionScroll();
  const navigationIntent = useRef(0);
  const navigationRequest = useRef<AbortController | null>(null);
  useEffect(() => () => navigationRequest.current?.abort(), []);
  const currentIntent = useCallback(() => navigationIntent.current, []);
  const initialize = useCallback(
    (signal?: AbortSignal) => {
      const intent = navigationIntent.current;
      return initializeLibrary(signal).then((data) => {
        if (!data || signal?.aborted) return;
        configureCalendar(data);
        if (intent !== 0 || navigationIntent.current !== intent) return;
        if (!data.total) {
          setView('discover');
          writeNavigation({ section: 'discover', sort: 'release', filter: 'all' }, true);
          void loadCatalogue({}, false, signal);
        }
      });
    },
    [initializeLibrary, configureCalendar, loadCatalogue, setView],
  );
  const restoreNavigation = useEffectEvent(async (target: CollectionNavigation) => {
    await navigate(target.section, target, 'restore');
  });
  const catchUpLibrary = useEffectEvent((signal: AbortSignal) =>
    catchUp(libraryChecked, () => readRevision('library', signal), signal).catch(() => {}),
  );
  useEffect(() => {
    const controller = new AbortController();
    const restore = (event: PopStateEvent) => {
      if (isDialogNavigation(event)) return;
      void restoreNavigation(readNavigation(new URL(window.location.href).searchParams, 'library'));
    };
    window.addEventListener('popstate', restore);
    if (initialNavigation) {
      const intent = ++navigationIntent.current;
      void (async () => {
        if (!initialLibrary) await initialize(controller.signal);
        if (!controller.signal.aborted && intent === navigationIntent.current)
          await restoreNavigation(initialNavigation);
      })();
    } else {
      writeNavigation(
        {
          section: initialLibrary?.total === 0 ? 'discover' : 'library',
          sort: 'release',
          filter: 'all',
        },
        true,
      );
      if (!initialLibrary) void initialize(controller.signal);
      else if (!initialLibrary.total) void loadCatalogue({}, false, controller.signal);
      // Back from another page brings the library as it was when it first opened.
      if (initialLibrary) void catchUpLibrary(controller.signal);
    }
    return () => {
      controller.abort();
      window.removeEventListener('popstate', restore);
    };
  }, [initialLibrary, initialNavigation, initialize, loadCatalogue]);
  async function navigate(
    next: 'discover' | 'library',
    requested: CollectionQuery,
    mode: 'push' | 'restore' = 'push',
  ) {
    const intent = ++navigationIntent.current;
    navigationRequest.current?.abort();
    const navigation = new AbortController();
    navigationRequest.current = navigation;
    const previous = next === 'library' ? libraryDisplayQuery : catalogueDisplayQuery;
    sectionQueries.current[view] = { sort, filter };
    const changing = next !== view;
    if (changing) scroll.leave(view);
    // A list that replaces the one on screen blends in; a new section has its own motion.
    const arrival = !changing && mode === 'push' ? 'switch' : 'arrive';
    // Start the request and pending state in the same commit as section navigation.
    // An unloaded destination must show its skeleton from the first frame.
    const loading =
      next === 'discover'
        ? loadCatalogue(requested, false, navigation.signal, false, arrival)
        : loadLibrary(0, false, requested, navigation.signal, false, arrival);
    // The browser notes the scroll position of the page being left, so this precedes the switch.
    if (mode === 'push') writeNavigation({ section: next, ...requested });
    const show = () => {
      setView(next);
      setFilter(requested.filter);
      setSort(requested.sort);
      clearSelection();
    };
    const switching =
      !changing || mode === 'restore'
        ? Promise.resolve().then(() => {
            if (intent !== navigationIntent.current) return;
            if (!changing) return show();
            flushSync(show);
            scroll.enter(next);
          })
        : transitionContent(show, next === 'discover' ? 'forward' : 'back', {
            valid: () => intent === navigationIntent.current,
            // The tabs are always in reach, so a section can be left from anywhere in its list.
            settle: () => scroll.enter(next),
          });
    await switching;
    if (intent !== navigationIntent.current) return;
    const loaded = await loading;
    if (intent !== navigationIntent.current) return;
    setRestoring(false);
    if (loaded) sectionQueries.current[next] = requested;
    else {
      setFilter(previous.filter);
      setSort(previous.sort);
    }
    writeNavigation({ section: next, ...(loaded ? requested : previous) }, true);
    // A list shown from memory is brought up to date after it is on screen.
    if (loaded)
      await catchUp(
        next === 'library' ? libraryChecked : catalogueChecked,
        () => readRevision(next, navigation.signal),
        navigation.signal,
      ).catch(() => {});
  }
  async function changeView(next: 'discover' | 'library') {
    // The current section's tab leads back to its top, even while it is still loading.
    if (next === view)
      window.scrollTo({ top: 0, behavior: spatialMotionAllowed() ? 'smooth' : 'auto' });
    if (
      next === view &&
      !restoring &&
      !initializing &&
      !(view === 'library' ? pageBusy : catalogueBusy)
    ) {
      ++navigationIntent.current;
      writeNavigation({ section: next, sort, filter });
      if (selecting) clearSelection();
      return;
    }
    await navigate(next, next === view ? { sort, filter } : sectionQueries.current[next]);
  }
  async function changeQuery(next: CollectionQuery) {
    await navigate(view, next);
  }
  function changeLibrarySection(next: Shelf) {
    if (next === requestedShelf) return;
    if (requestedShelf === 'watchlist') watchlistQuery.current = { sort, filter };
    void changeQuery(
      next === 'watchlist' ? watchlistQuery.current : { sort: 'added', filter: next },
    );
  }
  function changeFilter(next: string) {
    void changeQuery({ sort, filter: next });
  }
  function changeSort(next: string) {
    void changeQuery({ sort: next, filter });
  }
  const collectionError = view === 'library' ? libraryError : catalogueError;
  function retryCollection() {
    if (!collectionError) return;
    if (collectionError.refresh) {
      void (view === 'library' ? refreshLibrary() : refreshCatalogue());
    } else if (collectionError.append) {
      void (view === 'library'
        ? loadLibrary(collectionError.offset, true, collectionError.query)
        : loadCatalogue({ ...collectionError.query, offset: collectionError.offset }, true));
    } else void changeQuery(collectionError.query);
  }
  function retryInitialization() {
    beginInitialization();
    void initialize();
  }
  return {
    currentIntent,
    changeView,
    changeLibrarySection,
    changeFilter,
    changeSort,
    collectionError,
    retryCollection,
    retryInitialization,
  };
}
