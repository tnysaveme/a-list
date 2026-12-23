'use client';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useMemo,
  useSyncExternalStore,
} from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowUpRight,
  ArrowRight,
  CalendarDays,
  X,
  ChevronDown,
  SlidersHorizontal,
  Grid2X2,
  List,
  Bookmark,
  Trash2,
  CheckCheck,
  CircleCheck,
  RotateCcw,
  Download,
  ArrowDownToLine,
  RefreshCw,
  Film,
  LoaderCircle,
} from 'lucide-react';
import { releaseDay } from '../lib/release-day';
import { useReleaseDay } from '../hooks/use-release-day';
import { calendarRelease, type Movie } from '../lib/model';
import type { LibraryInit } from '../lib/api-contract';
import type { CollectionQuery } from '../lib/collection-query';
import { navigationUrl, readNavigation, type CollectionNavigation } from '../lib/navigation-state';
import type { CataloguePage } from '../lib/catalogue-view';
import { useCatalogue } from '../hooks/use-catalogue';
import { useMovieDetails } from '../hooks/use-movie-details';
import { catalogueFreshness } from '../lib/catalogue-fallback';
import { refreshGate } from '../lib/refresh-gate';
import { revisionRefresh } from '../lib/revision-refresh';
import { getApi } from '../lib/client-api';
import { MovingTabs } from '../components/moving-tabs';
import { installMotionInput, transitionContent, transitionLayout } from '../lib/content-motion';
import { CollectionMotion } from '../components/collection-motion';
import { MovieCollection } from '../components/movie-collection';
import { LibraryWeek } from '../components/library-week';
import { CollectionSkeleton } from '../components/collection-skeleton';
import { MovieDetails, MovieActions } from '../components/movie-details';
import { AppHeader } from '../components/app-header';
import { useLibrary } from '../hooks/use-library';
import { useMovieCalendar } from '../hooks/use-movie-calendar';
import { Dialog } from '../components/dialog';
import { Wordmark } from '../components/wordmark';
import { CalendarSettings } from '../components/calendar-settings';
import { CalendarSetupPrompt } from '../components/calendar-setup-prompt';
import { AboutContent } from '../components/about-content';
import { FeedbackSurface } from '../components/feedback-surface';
import { releaseLabels } from '../lib/release-labels';
import { isDialogNavigation } from '../hooks/use-dialog-history';
import { phoneLayout, serverPhoneLayout, subscribePhoneLayout } from '../lib/phone-layout';
import { OfflineLibrarySync } from '../components/offline-client';
import { dayOfMonth, monthName, relativeDay } from '../lib/date-format';
import { moveTotals, placeFilms, type LibraryMove } from '../lib/optimistic-library';
import {
  markDate,
  shelfForFilter,
  shelfOf,
  withShelf,
  type Shelf,
  type ShelfChange,
  type ShelfDates,
  type ShelfMark,
} from '../lib/library-shelf';
const filmFilters = [
  ['all', 'All Films'],
  ['soon', releaseLabels.soon],
  ['available', releaseLabels.available],
  ['unknown', releaseLabels.unknown],
  ['rumored', releaseLabels.unconfirmed],
];
const AccountSettings = dynamic(() => import('../components/account-settings'));
/** Where films were listed, so Undo can put them straight back. */
type ListPlace = { scene: string; order: string[] };
type NoticeUndo = { films: Movie[]; place: ListPlace } & (
  { action: 'remove' } | { action: 'shelf'; change: ShelfChange }
);
type Shelving = {
  mark: ShelfMark;
  /** Set when the change came from one film's details. */
  id: string | null;
  /** The dates these films will have once the change is confirmed. */
  dates: Record<string, ShelfDates>;
};
const shelves: { id: Shelf; label: string; heading: string }[] = [
  { id: 'watchlist', label: 'To Watch', heading: 'Saved Films' },
  { id: 'downloaded', label: 'Downloaded', heading: 'Downloaded' },
  { id: 'watched', label: 'Watched', heading: 'Watched Films' },
];
const shelfLabel = (id: Shelf) => shelves.find((shelf) => shelf.id === id)!.label;
const originalDates = (films: Movie[]): Record<string, ShelfDates> =>
  Object.fromEntries(
    films.map((film) => [
      film.id,
      { watchedAt: film.watchedAt || null, downloadedAt: film.downloadedAt || null },
    ]),
  );

export default function AList({
  initialCatalogue,
  initialLibrary,
  initialNavigation = null,
  initialReleaseDay = releaseDay(),
  offlineOwner,
}: {
  initialCatalogue: CataloguePage;
  initialLibrary: LibraryInit | null;
  initialNavigation?: CollectionNavigation | null;
  initialReleaseDay?: string;
  offlineOwner?: string;
}) {
  const phone = useSyncExternalStore(subscribePhoneLayout, phoneLayout, serverPhoneLayout);
  const currentDay = useReleaseDay(initialReleaseDay);
  const refreshedDay = useRef(initialReleaseDay);
  const [view, setView] = useState<'discover' | 'library'>(
      initialNavigation?.section || (initialLibrary?.total === 0 ? 'discover' : 'library'),
    ),
    [filter, setFilter] = useState(initialNavigation?.filter || 'all'),
    [sort, setSort] = useState(initialNavigation?.sort || 'release'),
    [layout, setLayout] = useState('grid');
  const [restoring, setRestoring] = useState(!!initialNavigation);
  const [shelving, setShelving] = useState<Shelving | null>(null);
  /** Poster and search taps awaiting confirmation, with the saved state each one asked for. */
  const [cardChanges, setCardChanges] = useState<
    ReadonlyMap<string, { film: Movie; saved: boolean }>
  >(new Map());
  const cardQueue = useRef(new Map<string, { film: Movie; saved: boolean }>());
  const drainingCards = useRef(false);
  /** Films that Undo is bringing back to the displayed list. */
  const [returning, setReturning] = useState<{ films: Movie[]; order: string[] } | null>(null);
  const shelfMutation = useRef(false);
  const watchlistQuery = useRef<CollectionQuery>({ sort: 'release', filter: 'all' });
  const sectionQueries = useRef<Record<'library' | 'discover', CollectionQuery>>({
    library: { sort: 'release', filter: 'all' },
    discover: { sort: 'release', filter: 'all' },
  });
  const [searchMembership, setSearchMembership] = useState<
    Record<string, { saved: boolean; at: number } & Partial<ShelfDates>>
  >({});
  const [selection, setSelection] = useState<Set<string>>(new Set()),
    [selecting, setSelecting] = useState(false);
  const [about, setAbout] = useState(false),
    [accountOpen, setAccountOpen] = useState(false);
  const [accountMounted, setAccountMounted] = useState(false);
  const [calendarSetupOffered, setCalendarSetupOffered] = useState(false);
  const [saveFailure, setSaveFailure] = useState<{ id: string; message: string } | null>(null);
  const [notice, setNotice] = useState<{
    message: string;
    error?: boolean;
    undo?: NoticeUndo;
  } | null>(null);
  const navigationIntent = useRef(0);
  const navigationRequest = useRef<AbortController | null>(null);
  useEffect(() => () => navigationRequest.current?.abort(), []);
  const removalFocus = useRef<{ id: string | null; intent: number } | null>(null);
  const restoreRemovalFocus = useCallback(() => {
    requestAnimationFrame(() => {
      const pending = removalFocus.current;
      if (!pending || document.querySelector('dialog[open]')) return;
      removalFocus.current = null;
      if (pending.intent !== navigationIntent.current || document.activeElement !== document.body)
        return;
      const next = pending.id
        ? document.querySelector<HTMLElement>(
            `[data-movie-id="${CSS.escape(pending.id)}"] .poster-button`,
          )
        : null;
      (
        next ||
        document.querySelector<HTMLElement>('.movie-grid .poster-button') ||
        document.getElementById('collection-heading')
      )?.focus({ preventScroll: true });
    });
  }, []);
  useEffect(installMotionInput, []);
  const notify = useCallback((message: string, error = false, undo?: NoticeUndo) => {
    setNotice({ message, error, undo });
  }, []);
  const {
    catalogue,
    setCatalogue,
    page: cataloguePage,
    busy: catalogueBusy,
    loadReason: catalogueLoadReason,
    displayFilter: catalogueDisplayFilter,
    displayQuery: catalogueDisplayQuery,
    loadError: catalogueError,
    load: loadCatalogue,
    refresh: refreshCatalogue,
    recordMembership,
    recordShelf: recordCatalogueShelf,
    rememberMovie,
  } = useCatalogue(initialCatalogue, notify);
  const {
    library,
    setLibrary,
    applyMovie: applyLibraryMovie,
    page: confirmedPage,
    ready,
    initializing,
    pageBusy,
    busy: libraryBusy,
    pendingIds,
    pendingAction,
    membershipChange,
    whenIdle,
    announceMove,
    applyMoves,
    loadReason: libraryLoadReason,
    displayFilter: libraryDisplayFilter,
    displayQuery: libraryDisplayQuery,
    loadError: libraryError,
    initialize: initializeLibrary,
    beginInitialization,
    loadLibrary,
    refreshLibrary,
    mutate: runMutation,
    mutateShelf: runShelfMutation,
  } = useLibrary(sort, filter, notify, initialLibrary);
  const calendarState = useMovieCalendar(notify, refreshLibrary, initialLibrary);
  const {
    calendar,
    setCalendar,
    settingsBusy,
    setTracked,
    configure: configureCalendar,
    loadTracked,
    openCalendar,
    resetFeed,
  } = calendarState;
  const applyDetails = useCallback(
    (value: Movie) => {
      if (!applyLibraryMovie(value)) return;
      rememberMovie(value);
      if (typeof value.saved === 'boolean') {
        const saved = value.saved;
        setSearchMembership((previous) => ({
          ...previous,
          [value.id]: {
            saved,
            watchedAt: value.watchedAt,
            downloadedAt: value.downloadedAt,
            at: Date.now(),
          },
        }));
      }
      const update = (list: Movie[]) => list.map((item) => (item.id === value.id ? value : item));
      setCatalogue(update);
      setTracked((list) => update(list).filter((movie) => movie.saved && movie.tracked));
    },
    [setCatalogue, setTracked, rememberMovie, applyLibraryMovie],
  );
  const {
    movie,
    setMovie,
    busy: detailBusy,
    error: detailError,
    open: openMovie,
    recordMembership: recordDetailMembership,
    recordShelf: recordDetailShelf,
  } = useMovieDetails(applyDetails);
  const busy = libraryBusy || settingsBusy || !!shelving,
    stale = cataloguePage.stale;
  // Undo sits behind the modal details, so its time starts once they close.
  // A failure that arrives while other details are open waits to be seen as well.
  const noticePaused = (!!notice?.undo && (busy || !!movie)) || (!!notice?.error && !!movie);
  useEffect(() => {
    if (!notice || noticePaused) return;
    const timer = setTimeout(() => setNotice(null), notice.undo ? 10000 : 6500);
    return () => clearTimeout(timer);
  }, [notice, noticePaused]);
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
    [initializeLibrary, configureCalendar, loadCatalogue],
  );
  const restoreNavigation = useEffectEvent(async (target: CollectionNavigation) => {
    await navigate(target.section, target, 'restore');
  });
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const restore = (event: PopStateEvent) => {
      if (isDialogNavigation(event)) return;
      void restoreNavigation(readNavigation(new URL(window.location.href).searchParams, 'library'));
    };
    window.addEventListener('popstate', restore);
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const saved = localStorage.getItem('a-list-layout');
        if (saved === 'grid' || saved === 'list') setLayout(saved);
      } catch {
        /* Storage is optional. */
      }
    });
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
    }
    return () => {
      cancelled = true;
      controller.abort();
      window.removeEventListener('popstate', restore);
    };
  }, [initialLibrary, initialNavigation, initialize, loadCatalogue]);
  const refreshActiveCollection = useEffectEvent((signal: AbortSignal) =>
    view === 'library' ? refreshLibrary(signal) : refreshCatalogue(signal),
  );
  useEffect(() => {
    if (!ready) return;
    const dayChanged = refreshedDay.current !== currentDay;
    refreshedDay.current = currentDay;
    const controller = new AbortController();
    const refresh = refreshGate(
      revisionRefresh(
        async () => (await getApi('revision', controller.signal)).revision,
        () => refreshActiveCollection(controller.signal),
      ),
      { minAgeMs: 55_000, freshAt: dayChanged ? 0 : Date.now() },
    );
    function onRefresh() {
      if (document.visibilityState === 'visible' && navigator.onLine !== false)
        void refresh().catch(() => {});
    }
    if (dayChanged) onRefresh();
    const timer = setInterval(onRefresh, 60_000);
    window.addEventListener('focus', onRefresh);
    window.addEventListener('online', onRefresh);
    document.addEventListener('visibilitychange', onRefresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', onRefresh);
      window.removeEventListener('online', onRefresh);
      document.removeEventListener('visibilitychange', onRefresh);
    };
  }, [ready, view, currentDay]);
  const collectionSavedIds = useMemo(
    () => new Set([...library, ...catalogue.filter((m) => m.saved)].map((m) => m.id)),
    [library, catalogue],
  );
  const detailsSavedId = movie?.saved && !collectionSavedIds.has(movie.id) ? movie.id : null;
  /**
   * Display-only overlay of changes the server has not confirmed yet. Lists, counts and film
   * actions show the requested result at once; a failed change simply drops out of the overlay.
   * Never put these values into the library or catalogue caches.
   */
  const optimistic = useMemo(() => {
    const saved = new Map([...cardChanges].map(([id, change]) => [id, change.saved]));
    if (pendingAction) for (const id of pendingIds) saved.set(id, pendingAction === 'add');
    const touched = new Set([...saved.keys(), ...Object.keys(shelving?.dates || {})]);
    const present = (film: Movie): Movie =>
      saved.has(film.id)
        ? withShelf(film, saved.get(film.id)!)
        : shelving && Object.hasOwn(shelving.dates, film.id)
          ? withShelf(film, true, shelving.dates[film.id])
          : film;
    const displayed = shelfForFilter(libraryDisplayFilter);
    const belongs = (film: Movie) => film.saved !== false && shelfOf(film) === displayed;
    const kept = touched.size
      ? library.filter((film) => !touched.has(film.id) || belongs(present(film)))
      : library;
    const shown = returning
      ? placeFilms(kept, returning.films.map(present).filter(belongs), returning.order)
      : kept;
    const loaded = new Set([...catalogue, ...library].map((film) => film.id));
    // Search reaches films that no loaded list holds, so their confirmed state comes from the tap.
    const searched = [...cardChanges.values()].flatMap(({ film }) => {
      if (loaded.has(film.id)) return [];
      const confirmed = searchMembership[film.id];
      return confirmed ? [withShelf(film, confirmed.saved, confirmed)] : [film];
    });
    const searchedSaved = new Set(searched.filter((film) => film.saved).map((film) => film.id));
    const known = new Map(
      [
        ...searched,
        ...(returning?.films || []),
        ...catalogue,
        ...library,
        ...(movie ? [movie] : []),
      ]
        .filter((film) => touched.has(film.id))
        .map((film) => [film.id, film]),
    );
    const listed = new Set(library.map((film) => film.id)),
      visible = new Set(shown.map((film) => film.id));
    const moves = [...known.values()].map((film): LibraryMove => {
      const next = present(film);
      return {
        id: film.id,
        from:
          collectionSavedIds.has(film.id) ||
          detailsSavedId === film.id ||
          searchedSaved.has(film.id)
            ? shelfOf(film)
            : null,
        to: next.saved === false ? null : shelfOf(next),
        shown: visible.has(film.id) ? (listed.has(film.id) ? 0 : 1) : listed.has(film.id) ? -1 : 0,
      };
    });
    const savedIds = new Set(collectionSavedIds);
    if (detailsSavedId) savedIds.add(detailsSavedId);
    for (const [id, value] of saved)
      if (value) savedIds.add(id);
      else savedIds.delete(id);
    return {
      savedIds,
      pendingIds: new Set(saved.keys()),
      library: shown,
      catalogue: touched.size ? catalogue.map(present) : catalogue,
      movie: movie && shelving && Object.hasOwn(shelving.dates, movie.id) ? present(movie) : movie,
      moves,
    };
  }, [
    cardChanges,
    pendingAction,
    pendingIds,
    shelving,
    returning,
    library,
    catalogue,
    movie,
    libraryDisplayFilter,
    collectionSavedIds,
    detailsSavedId,
    searchMembership,
  ]);
  const { savedIds } = optimistic;
  const page = useMemo(
    () => moveTotals(confirmedPage, optimistic.moves),
    [confirmedPage, optimistic.moves],
  );
  const latestMoves = useRef(optimistic.moves);
  useEffect(() => {
    latestMoves.current = optimistic.moves;
  }, [optimistic.moves]);
  const confirmMoves = useCallback(
    (ids: string[]) => applyMoves(latestMoves.current.filter((move) => ids.includes(move.id))),
    [applyMoves],
  );
  const requestedShelf = shelfForFilter(filter);
  const shelf = view === 'library' ? shelfForFilter(libraryDisplayFilter) : 'watchlist';
  // Downloaded and Watched are out of the release calendar, so they show no release tools.
  const archived = shelf !== 'watchlist';
  const changingShelf = view === 'library' && requestedShelf !== shelf && pageBusy;
  const shelfTotals: Record<Shelf, number> = {
    watchlist: Math.max(0, page.total - (page.watchedTotal || 0) - (page.downloadedTotal || 0)),
    downloaded: page.downloadedTotal || 0,
    watched: page.watchedTotal || 0,
  };
  const controlsFilter = changingShelf ? libraryDisplayFilter : filter;
  const controlsSort = changingShelf ? libraryDisplayQuery.sort : sort;
  const nothingToWatch =
    view === 'library' &&
    !archived &&
    controlsFilter === 'all' &&
    page.total > 0 &&
    shelfTotals.watchlist === 0;
  const libraryById = useMemo(() => new Map(library.map((m) => [m.id, m])), [library]);
  const movies = view === 'library' ? optimistic.library : optimistic.catalogue;
  const movieIds = useMemo(() => movies.map((movie) => movie.id), [movies]);
  function writeNavigation(target: CollectionNavigation, replace = false) {
    const url = navigationUrl(window.location.href, target);
    if (replace) window.history.replaceState(window.history.state, '', url);
    else if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`)
      window.history.pushState(window.history.state, '', url);
  }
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
    // Start the request and pending state in the same commit as section navigation.
    // An unloaded destination must show its skeleton from the first frame.
    const loading =
      next === 'discover'
        ? loadCatalogue(
            requested,
            false,
            navigation.signal,
            false,
            next === view && mode === 'push',
          )
        : loadLibrary(
            0,
            false,
            requested,
            navigation.signal,
            false,
            next === view && mode === 'push',
          );
    const switching =
      next === view || mode === 'restore'
        ? Promise.resolve().then(() => {
            if (intent !== navigationIntent.current) return;
            setView(next);
            setFilter(requested.filter);
            setSort(requested.sort);
            setSelection(new Set());
            setSelecting(false);
          })
        : transitionContent(
            () => {
              setView(next);
              setFilter(requested.filter);
              setSort(requested.sort);
              setSelecting(false);
              setSelection(new Set());
            },
            next === 'discover' ? 'forward' : 'back',
            () => intent === navigationIntent.current,
          );
    if (mode === 'push') writeNavigation({ section: next, ...requested });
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
  }
  async function changeView(next: 'discover' | 'library') {
    if (
      next === view &&
      !restoring &&
      !initializing &&
      !(view === 'library' ? pageBusy : catalogueBusy)
    ) {
      ++navigationIntent.current;
      writeNavigation({ section: next, sort, filter });
      if (selecting) {
        setSelecting(false);
        setSelection(new Set());
      }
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
  /** One path for details, selections and Undo. `restore` returns films to their original dates. */
  async function changeShelf(
    films: Movie[],
    change: ShelfChange,
    {
      undoing = false,
      restore,
      from,
    }: { undoing?: boolean; restore?: Record<string, ShelfDates>; from?: ListPlace } = {},
  ) {
    if (!films.length || busy || !ready || shelfMutation.current) return null;
    const problem = `Couldn’t update ${change.mark} status. Please try again.`;
    const single = films.length === 1 ? films[0] : null;
    const undoFor = (changed: Movie[], unchanged: Movie[]): NoticeUndo | undefined => {
      // A failed Undo stays available for the films it has not returned yet.
      const undoable = undoing ? unchanged : changed;
      return undoable.length
        ? {
            action: 'shelf',
            change: undoing ? { ...change, on: !change.on } : change,
            films: undoable,
            place: from || place,
          }
        : undefined;
    };
    const failed = (message: string, changed: Movie[], unchanged: Movie[]) => {
      if (single) setSaveFailure({ id: single.id, message });
      notify(message, true, undoFor(changed, unchanged));
    };
    const place = currentPlace();
    // Undo only fills the list it came from; elsewhere the next library read places the films.
    const back = from?.scene === place.scene ? from.order : null;
    const now = new Date().toISOString(),
      date = markDate[change.mark];
    shelfMutation.current = true;
    setShelving({
      mark: change.mark,
      id: single?.id || null,
      dates: Object.fromEntries(
        films.map((film) => [
          film.id,
          {
            watchedAt: film.watchedAt || null,
            downloadedAt: film.downloadedAt || null,
            [date]: change.on ? restore?.[film.id]?.[date] || now : null,
          },
        ]),
      ),
    });
    if (back) setReturning({ films, order: back });
    setSaveFailure(null);
    try {
      const result = await runShelfMutation(
        change,
        films.map((film) => film.id),
        (result) => {
          confirmMoves(result.completedIds);
          recordCatalogueShelf(result.shelf);
          recordDetailShelf(result.shelf);
          const displayed = shelfForFilter(libraryDisplayFilter);
          const update = (value: Movie): Movie =>
            Object.hasOwn(result.shelf, value.id)
              ? withShelf(value, true, result.shelf[value.id])
              : value;
          setCatalogue((list) => list.map(update));
          setLibrary((list) =>
            placeFilms(
              list
                .map(update)
                .filter(
                  (value) => !Object.hasOwn(result.shelf, value.id) || shelfOf(value) === displayed,
                ),
              back
                ? films
                    .filter((film) => Object.hasOwn(result.shelf, film.id))
                    .map(update)
                    .filter((film) => shelfOf(film) === displayed)
                : [],
              back || [],
            ),
          );
          setMovie((value) => (value ? update(value) : value));
          setSearchMembership((previous) => ({
            ...previous,
            ...Object.fromEntries(
              Object.entries(result.shelf).map(([id, dates]) => [
                id,
                { saved: true, ...dates, at: Date.now() },
              ]),
            ),
          }));
        },
        restore,
        !!back,
      );
      if (!result) return null;
      const changed = new Set(result.changedIds);
      const changedFilms = films.filter((film) => changed.has(film.id));
      if (result.remainingIds.length)
        failed(
          single
            ? problem
            : `Updated ${result.completedIds.length} of ${result.requestedIds.length} films. ${result.remainingIds.length} remain to check or retry.`,
          changedFilms,
          films.filter((film) => result.remainingIds.includes(film.id)),
        );
      else {
        const places = new Set(Object.values(result.shelf).map(shelfOf));
        const outcome = change.on
          ? `marked as ${change.mark}.`
          : places.size === 1
            ? `moved to ${shelfLabel([...places][0])}.`
            : `no longer marked as ${change.mark}.`;
        notify(
          `${single ? single.title : `${films.length} films`} ${outcome}`,
          false,
          undoFor(changedFilms, []),
        );
      }
      return result;
    } catch {
      failed(problem, [], films);
      return null;
    } finally {
      shelfMutation.current = false;
      setShelving(null);
      setReturning(null);
      if (calendar) void loadTracked();
    }
  }
  /** The displayed list, remembered so Undo can return films to the same positions. */
  function currentPlace(): ListPlace {
    return {
      scene: `${view}:${libraryDisplayQuery.sort}:${libraryDisplayQuery.filter}`,
      order: library.map((film) => film.id),
    };
  }
  /** After films leave the shelf, focus the next remaining one instead of the page. */
  function focusAfterLeaving(completed: ReadonlySet<string>, intent: number) {
    if (view !== 'library' || !completed.size || intent !== navigationIntent.current) return;
    // A film removed from the search results leaves focus with the search.
    if (document.querySelector(".app-search-panel[data-state='open']")) return;
    const first = library.findIndex((film) => completed.has(film.id));
    const next =
      library.slice(Math.max(0, first)).find((film) => !completed.has(film.id)) ||
      library.find((film) => !completed.has(film.id));
    removalFocus.current = { id: next?.id || null, intent };
    restoreRemovalFocus();
  }
  /** A batch leaves select mode at once; films the server did not change come back selected. */
  function leaveSelection() {
    setSelection(new Set());
    setSelecting(false);
  }
  function reselect(ids: string[], intent: number) {
    if (!ids.length || intent !== navigationIntent.current) return;
    setSelection((current) => new Set([...current, ...ids]));
    setSelecting(true);
  }
  async function changeSelectionShelf(change: ShelfChange) {
    const intent = navigationIntent.current,
      films = library.filter((film) => selection.has(film.id)),
      ids = films.map((film) => film.id);
    if (!films.length || busy || !ready) return;
    leaveSelection();
    focusAfterLeaving(new Set(ids), intent);
    const result = await changeShelf(films, change);
    reselect(result ? result.remainingIds : ids, intent);
  }
  function changeLayout(next: 'grid' | 'list') {
    if (next === layout) return;
    try {
      localStorage.setItem('a-list-layout', next);
    } catch {
      /* Storage is optional. */
    }
    transitionLayout(() => setLayout(next));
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

  const mutate = useCallback(
    async (
      action: 'add' | 'remove',
      ids: string[],
      restore?: Record<string, ShelfDates>,
      back?: { films: Movie[]; order: string[] } | null,
    ) => {
      return runMutation(action, ids, restore, (result) => {
        confirmMoves(result.completedIds);
        if (back)
          setLibrary((list) =>
            placeFilms(
              list,
              back.films
                .filter((film) => result.completedIds.includes(film.id))
                .map((film) => withShelf(film, true)),
              back.order,
            ),
          );
        recordMembership(result.membership);
        recordDetailMembership(result.membership);
        const restored = Object.fromEntries(
          Object.entries(restore || {}).filter(([id]) => result.changedIds.includes(id)),
        );
        if (restore) {
          recordCatalogueShelf(restored);
          recordDetailShelf(restored);
        }
        setSearchMembership((previous) => ({
          ...previous,
          ...Object.fromEntries(
            Object.entries(result.membership).map(([id, saved]) => [
              id,
              {
                saved,
                at: Date.now(),
                ...(saved ? restored[id] : { watchedAt: null, downloadedAt: null }),
              },
            ]),
          ),
        }));
        const update = (m: Movie) =>
          Object.hasOwn(result.membership, m.id)
            ? withShelf(m, result.membership[m.id], restored[m.id])
            : m;
        setCatalogue((list) => list.map(update));
        setMovie((current) => (current ? update(current) : current));
        if (calendar) void loadTracked();
      });
    },
    [
      runMutation,
      confirmMoves,
      setLibrary,
      recordMembership,
      recordDetailMembership,
      recordCatalogueShelf,
      recordDetailShelf,
      setCatalogue,
      setMovie,
      calendar,
      loadTracked,
    ],
  );
  const save = useCallback(
    async (m: Movie) => {
      const firstSave = confirmedPage.total === 0;
      setSaveFailure(null);
      const result = await mutate('add', [m.id]);
      if (firstSave && result?.changedIds.includes(m.id)) setCalendarSetupOffered(true);
      if (result?.remainingIds.length) {
        const message = result.error || 'The film could not be saved. Please try again.';
        setSaveFailure({ id: m.id, message });
        notify(message, true);
      }
    },
    [mutate, notify, confirmedPage.total],
  );
  async function remove(ids: string[], films: Movie[] = []) {
    setSaveFailure(null);
    const intent = navigationIntent.current;
    const snapshots = [
      ...new Map(
        // Later copies win: the library knows the shelf dates that Undo must restore.
        [...films, ...catalogue, ...library, ...(movie ? [movie] : [])]
          .filter((m) => ids.includes(m.id))
          .map((m) => [m.id, m]),
      ).values(),
    ];
    const place = currentPlace();
    const batch = selecting;
    // The film goes now. If the server disagrees, it returns with the reason.
    if (batch) leaveSelection();
    if (movie && ids.includes(movie.id)) setMovie(null);
    focusAfterLeaving(new Set(ids), intent);
    const result = await mutate('remove', ids);
    if (!result) return;
    const completed = new Set(result.completedIds),
      changed = new Set(result.changedIds),
      removed = snapshots.filter((m) => changed.has(m.id));
    if (batch) reselect(result.remainingIds, intent);
    if (result.remainingIds.length && result.requestedIds.length === 1) {
      const message = result.error || 'The film could not be removed. Please try again.';
      setSaveFailure({ id: result.requestedIds[0], message });
      notify(`${snapshots[0]?.title || 'The film'} wasn’t removed. ${message}`, true);
    } else if (result.remainingIds.length) {
      notify(
        `Removed ${removed.length} of ${result.requestedIds.length} films. ${result.remainingIds.length} remain to check or retry. ${result.error || ''}`,
        true,
        removed.length ? { action: 'remove', films: removed, place } : undefined,
      );
    } else if (removed.length)
      notify(
        `${removed.length === 1 ? removed[0].title : removed.length + ' films'} removed from your library.`,
        false,
        { action: 'remove', films: removed, place },
      );
    else if (completed.size) {
      const title = snapshots.find((film) => completed.has(film.id))?.title || 'This film';
      notify(
        completed.size === 1
          ? `${title} is no longer in your library.`
          : `${completed.size} films are no longer in your library.`,
      );
    }
  }
  const latestCardActions = useRef({ save, remove, focusAfterLeaving });
  useEffect(() => {
    latestCardActions.current = { save, remove, focusAfterLeaving };
  });
  /**
   * The poster button shows its result at once. Requests still run one at a time, in order,
   * and removals tapped while another is being confirmed go together with one shared Undo.
   */
  const changeCard = useCallback(
    async (film: Movie, saved: boolean) => {
      const queue = cardQueue.current;
      if (queue.has(film.id)) return;
      queue.set(film.id, { film, saved });
      setCardChanges((current) => new Map(current).set(film.id, { film, saved }));
      announceMove(saved ? 'add' : 'remove', [film.id]);
      if (!saved)
        latestCardActions.current.focusAfterLeaving(
          new Set(queue.keys()),
          navigationIntent.current,
        );
      if (drainingCards.current) return;
      drainingCards.current = true;
      try {
        while (queue.size) {
          await whenIdle();
          const waiting = [...queue.values()];
          const group = waiting[0].saved
            ? waiting.slice(0, 1)
            : waiting.slice(
                0,
                waiting.findIndex((item) => item.saved) === -1
                  ? waiting.length
                  : waiting.findIndex((item) => item.saved),
              );
          const ids = group.map((item) => item.film.id);
          try {
            if (waiting[0].saved) await latestCardActions.current.save(waiting[0].film);
            else
              await latestCardActions.current.remove(
                ids,
                group.map((item) => item.film),
              );
          } finally {
            for (const id of ids) queue.delete(id);
            setCardChanges((current) => new Map([...current].filter(([id]) => !ids.includes(id))));
          }
        }
      } finally {
        drainingCards.current = false;
      }
    },
    [announceMove, whenIdle],
  );
  const saveCard = useCallback((film: Movie) => changeCard(film, true), [changeCard]);
  const removeCard = useCallback((film: Movie) => changeCard(film, false), [changeCard]);
  async function undo() {
    const change = notice?.undo;
    if (!change || busy || !ready) return;
    setNotice(null);
    if (change.action === 'shelf') {
      await changeShelf(
        change.films,
        { ...change.change, on: !change.change.on },
        // Films returning to a shelf keep the date they were first put there.
        {
          undoing: true,
          restore: change.change.on ? undefined : originalDates(change.films),
          from: change.place,
        },
      );
      return;
    }
    const removed = change.films;
    const back =
      change.place.scene === currentPlace().scene
        ? { films: removed, order: change.place.order }
        : null;
    setReturning(back);
    let result;
    try {
      result = await mutate(
        'add',
        removed.map((m) => m.id),
        originalDates(removed),
        back,
      );
    } finally {
      setReturning(null);
    }
    if (!result) return;
    if (result.remainingIds.length) {
      const remaining = new Set(result.remainingIds);
      notify(
        `Restored ${result.completedIds.length} of ${result.requestedIds.length} films. Retry the remaining films.`,
        true,
        { ...change, films: removed.filter((m) => remaining.has(m.id)) },
      );
    } else notify(`${removed.length === 1 ? 'Film' : 'Films'} restored to your library.`);
  }
  const toggle = useCallback((id: string) => {
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const nextMovie = page.upcoming;
  const nextDate =
    page.upcomingRelease ||
    (nextMovie ? calendarRelease(nextMovie, calendarState.includeRumors, currentDay) : undefined);
  const upcoming = nextMovie && nextDate ? { movie: nextMovie, release: nextDate } : null;
  const upcomingArrival = upcoming && relativeDay(upcoming.release.date, currentDay);
  return (
    <div className="app-shell">
      {offlineOwner && ready && (
        <OfflineLibrarySync
          owner={offlineOwner}
          revision={
            busy
              ? 'pending'
              : JSON.stringify([
                  confirmedPage.total,
                  confirmedPage.watchedTotal,
                  confirmedPage.downloadedTotal,
                  library.map((film) => [
                    film.id,
                    film.watchedAt,
                    film.downloadedAt,
                    film.releaseCheckedAt,
                    film.releases,
                  ]),
                ])
          }
        />
      )}
      <a className="skip-link" href="#main">
        Skip to films
      </a>
      <AppHeader
        currentDay={currentDay}
        ready={ready}
        onHome={() => changeView('discover')}
        catalogue={catalogue}
        library={library}
        savedIds={savedIds}
        membership={searchMembership}
        pendingIds={optimistic.pendingIds}
        onSelectMovie={openMovie}
        onSave={saveCard}
        onRemove={removeCard}
        onCalendar={openCalendar}
        onAccount={() => {
          setAccountMounted(true);
          setAccountOpen(true);
        }}
        onAbout={() => setAbout(true)}
      />
      <main id="main" className="main-content">
        <div className="collection-heading">
          <section className="intro">
            <div>
              <h1>{view === 'library' ? 'Your Library' : 'Discover'}</h1>
              <p className="intro-copy">
                {view === 'library'
                  ? 'The films you’ve saved, all in one place.'
                  : 'Find your next watch. We’ll follow the release dates.'}
              </p>
            </div>
          </section>
          <nav className="main-nav" aria-label="Your collection">
            <MovingTabs className="nav-tabs" value={view}>
              <button
                className={view === 'library' ? 'active' : ''}
                aria-pressed={view === 'library'}
                onClick={() => changeView('library')}
              >
                <Bookmark aria-hidden="true" size={16} /> My Library{' '}
                <span className="count">{page.total}</span>
              </button>
              <button
                className={view === 'discover' ? 'active' : ''}
                aria-pressed={view === 'discover'}
                onClick={() => changeView('discover')}
              >
                <Film aria-hidden="true" size={16} /> Discover
              </button>
            </MovingTabs>
          </nav>
        </div>
        <div className="section-content">
          {view === 'library' && (
            <MovingTabs
              className="library-sections"
              value={requestedShelf}
              label="Library Sections"
            >
              {shelves.map(({ id, label }) => (
                <button
                  key={id}
                  className={requestedShelf === id ? 'active' : ''}
                  aria-pressed={requestedShelf === id}
                  aria-busy={changingShelf && requestedShelf === id}
                  disabled={!ready}
                  onClick={() => changeLibrarySection(id)}
                >
                  {label}{' '}
                  <span className="count" aria-hidden="true">
                    <span>{shelfTotals[id]}</span>
                    {changingShelf && requestedShelf === id && (
                      <LoaderCircle className="shelf-pending-icon spin" size={14} />
                    )}
                  </span>
                </button>
              ))}
            </MovingTabs>
          )}
          <div className="library-content">
            <CalendarSetupPrompt
              active={calendarSetupOffered && ready && page.trackedCount > 0 && !archived}
              onOpen={openCalendar}
            />
            {view === 'library' && !archived && ready && page.trackedCount > 0 && (
              <LibraryWeek entries={page.weekReleases} currentDay={currentDay} onOpen={openMovie}>
                {upcoming && (
                  <aside className="next-up">
                    <span className="next-up-date">
                      <span>{monthName(upcoming.release.date)}</span>
                      <strong>{dayOfMonth(upcoming.release.date)}</strong>
                    </span>
                    <div>
                      <p>
                        Next on your horizon
                        {upcomingArrival && ` · ${upcomingArrival}`}
                        {upcoming.release.confidence === 'rumored' && (
                          <span className="next-up-unconfirmed">{releaseLabels.unconfirmed}</span>
                        )}
                      </p>
                      <button className="text-link" onClick={() => openMovie(upcoming.movie)}>
                        {upcoming.movie.title}
                        <ArrowUpRight aria-hidden="true" size={16} />
                      </button>
                    </div>
                    <span className="next-up-type">
                      {upcoming.release.platform ||
                        (upcoming.release.kind === 'Subscription'
                          ? 'Included with a subscription'
                          : upcoming.release.kind === 'PVOD'
                            ? 'Premium rental or purchase'
                            : 'Rent or buy at home')}
                    </span>
                    <span className="next-up-calendar">
                      <CalendarDays size={16} aria-hidden="true" />
                      <span className="next-up-track-label">Included in Your Feed</span>
                    </span>
                  </aside>
                )}
              </LibraryWeek>
            )}
            <section className="collection" data-view={view} aria-labelledby="collection-heading">
              <div className="section-heading">
                <div className="collection-identity">
                  <h2 id="collection-heading" tabIndex={-1}>
                    {view === 'library'
                      ? shelves.find(({ id }) => id === shelf)!.heading
                      : 'All Films'}
                    <span
                      className="heading-count"
                      data-updating={
                        (view === 'library' ? libraryLoadReason : catalogueLoadReason) === 'replace'
                      }
                    >
                      {view === 'library' ? page.filteredTotal : cataloguePage.filteredTotal}
                      {(view === 'library' ? libraryLoadReason : catalogueLoadReason) ===
                        'replace' && (
                        <LoaderCircle
                          className="collection-pending-icon spin"
                          size={14}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  </h2>
                  {!archived && <span className="collection-market">US release dates</span>}
                </div>
                <span className="collection-status" role="status">
                  {(view === 'library' ? libraryLoadReason : catalogueLoadReason) === 'replace'
                    ? changingShelf
                      ? `Opening ${shelfLabel(requestedShelf)}…`
                      : 'Updating films…'
                    : ''}
                </span>
                <div className="collection-actions">
                  {view === 'library' && (
                    <button
                      className={`button subtle selection-button ${selecting ? 'selected' : ''}`}
                      aria-label={selecting ? 'Cancel Selection' : 'Select Films'}
                      title={selecting ? 'Cancel Selection' : 'Select Films'}
                      disabled={!movies.length || busy}
                      onClick={() => {
                        setSelecting(!selecting);
                        setSelection(new Set());
                      }}
                    >
                      {selecting ? (
                        <X aria-hidden="true" size={16} />
                      ) : (
                        <CheckCheck aria-hidden="true" size={16} />
                      )}
                      <span>{selecting ? 'Cancel' : 'Select'}</span>
                    </button>
                  )}
                  <div className="layout-toggle">
                    <button
                      aria-label="Grid View"
                      aria-pressed={layout === 'grid'}
                      onClick={() => changeLayout('grid')}
                    >
                      <Grid2X2 aria-hidden="true" size={16} />
                    </button>
                    <button
                      aria-label="List View"
                      aria-pressed={layout === 'list'}
                      onClick={() => changeLayout('list')}
                    >
                      <List aria-hidden="true" size={18} />
                    </button>
                  </div>
                </div>
              </div>
              <div className={`toolbar ${archived ? 'archive-toolbar' : ''}`}>
                {!archived && (
                  <MovingTabs className="filter-list" value={controlsFilter} label="Filter Films">
                    {filmFilters.map(([id, label]) => (
                      <button
                        key={id}
                        aria-label={label}
                        disabled={view === 'library' && !ready}
                        aria-pressed={controlsFilter === id}
                        className={controlsFilter === id ? 'active' : ''}
                        onClick={() => changeFilter(id)}
                      >
                        <span className="filter-label">{label}</span>
                      </button>
                    ))}
                  </MovingTabs>
                )}
                {!archived && (
                  <label className="sort-control mobile-filter">
                    <span className="sr-only">Filter Films</span>
                    <select
                      aria-label="Filter Films"
                      value={controlsFilter}
                      disabled={view === 'library' && !ready}
                      onChange={(event) => changeFilter(event.target.value)}
                    >
                      {filmFilters.map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown aria-hidden="true" size={14} />
                  </label>
                )}
                <div className="sort-layout">
                  <label className="sort-control">
                    <SlidersHorizontal aria-hidden="true" size={14} />
                    <span className="sr-only">Sort Films</span>
                    <select
                      aria-label="Sort Films"
                      value={controlsSort}
                      disabled={view === 'library' && !ready}
                      onChange={(e) => changeSort(e.target.value)}
                    >
                      <option value="release">Release Date</option>
                      <option value="title">Title A–Z</option>
                      <option value="theatrical">Theatrical Date</option>
                      {view === 'library' && (
                        <option value="added">
                          {shelf === 'watchlist'
                            ? 'Recently Added'
                            : `Recently ${shelfLabel(shelf)}`}
                        </option>
                      )}
                    </select>
                    <ChevronDown aria-hidden="true" size={14} />
                  </label>
                </div>
              </div>
              {selecting && (
                <label className="select-all">
                  <input
                    className="select-mark"
                    type="checkbox"
                    checked={movies.length > 0 && movies.every((m) => selection.has(m.id))}
                    onChange={(e) =>
                      setSelection(e.target.checked ? new Set(movies.map((m) => m.id)) : new Set())
                    }
                  />
                  {movies.length === 1 ? 'Select this film' : `Select these ${movies.length} films`}{' '}
                  <span>{selection.size} selected</span>
                </label>
              )}
              {collectionError && (
                <div className="inline-error">
                  Couldn’t update films.{' '}
                  <button className="text-link" onClick={retryCollection}>
                    Try Again <RefreshCw aria-hidden="true" size={14} />
                  </button>
                </div>
              )}
              {!ready && !initializing && (
                <div className="inline-error" role="alert">
                  Your library couldn’t open.{' '}
                  <button
                    className="text-link"
                    onClick={() => {
                      beginInitialization();
                      void initialize();
                    }}
                  >
                    Try Again <RefreshCw aria-hidden="true" size={14} />
                  </button>
                </div>
              )}
              <div
                className="collection-results"
                aria-busy={restoring || (view === 'library' ? pageBusy : catalogueBusy)}
              >
                <CollectionMotion
                  ids={movieIds}
                  scene={`${view}:${filter}:${sort}`}
                  layout={layout}
                  change={membershipChange}
                >
                  {restoring ||
                  (initializing && view === 'library') ||
                  (catalogueBusy && catalogue.length === 0 && view === 'discover') ? (
                    <CollectionSkeleton
                      layout={layout}
                      label={view === 'discover' ? 'Opening Discover…' : 'Opening your library…'}
                    />
                  ) : movies.length === 0 ? (
                    <div className="empty-state">
                      <h3>
                        {archived
                          ? `No ${shelfLabel(shelf)} Films Yet`
                          : nothingToWatch
                            ? 'No Films to Watch'
                            : controlsFilter !== 'all' || page.total || view === 'discover'
                              ? 'No Films Match This Filter'
                              : 'A good film is worth keeping.'}
                      </h3>
                      <p>
                        {shelf === 'watched'
                          ? 'Mark a saved film as watched to keep it here.'
                          : shelf === 'downloaded'
                            ? 'Mark a saved film as downloaded to keep it here, without calendar reminders.'
                            : nothingToWatch
                              ? shelfTotals.downloaded
                                ? 'Every film in your library is downloaded or watched. Pick one to play or find something new.'
                                : 'You’ve watched every film in your library. Find something new or revisit Watched.'
                              : controlsFilter !== 'all'
                                ? view === 'discover'
                                  ? 'Try another filter to explore more films.'
                                  : 'Try another filter to see more of your films.'
                                : view === 'discover'
                                  ? 'Search by title to find a film.'
                                  : 'Find a film, save it here, and we’ll follow its journey home.'}
                      </p>
                      <button
                        className="button primary"
                        onClick={() =>
                          archived
                            ? changeLibrarySection('watchlist')
                            : nothingToWatch
                              ? changeLibrarySection(
                                  shelfTotals.downloaded ? 'downloaded' : 'watched',
                                )
                              : controlsFilter !== 'all'
                                ? changeFilter('all')
                                : document.querySelector<HTMLInputElement>('#film-search')?.focus()
                        }
                      >
                        {archived
                          ? 'Browse To Watch'
                          : nothingToWatch
                            ? `Browse ${shelfTotals.downloaded ? 'Downloaded' : 'Watched'}`
                            : controlsFilter !== 'all'
                              ? 'Show All Films'
                              : view === 'library' && !page.total
                                ? 'Find Your First Film'
                                : 'Find a Film'}
                        <ArrowRight aria-hidden="true" size={16} />
                      </button>
                    </div>
                  ) : (
                    <MovieCollection
                      movies={movies}
                      layout={layout}
                      filter={view === 'library' ? libraryDisplayFilter : catalogueDisplayFilter}
                      currentDay={currentDay}
                      selecting={selecting}
                      selection={selection}
                      savedIds={savedIds}
                      libraryById={libraryById}
                      pendingIds={optimistic.pendingIds}
                      ready={ready}
                      onOpen={openMovie}
                      onSave={saveCard}
                      onRemove={removeCard}
                      onToggle={toggle}
                    />
                  )}
                </CollectionMotion>
              </div>
              {(view === 'library'
                ? page.nextOffset !== null
                : cataloguePage.nextOffset !== null) && (
                <div className="load-more">
                  <button
                    className="button subtle"
                    disabled={(view === 'library' ? pageBusy : catalogueBusy) || busy}
                    onClick={() =>
                      view === 'library'
                        ? loadLibrary(page.nextOffset!, true)
                        : loadCatalogue({ sort, filter, offset: cataloguePage.nextOffset! }, true)
                    }
                  >
                    {(view === 'library' ? pageBusy : catalogueBusy)
                      ? 'Opening films…'
                      : 'More Films'}{' '}
                    <ArrowDownToLine aria-hidden="true" size={16} />
                  </button>
                  <span>
                    Showing {movies.length} of{' '}
                    {view === 'library' ? page.filteredTotal : cataloguePage.filteredTotal}
                  </span>
                </div>
              )}
            </section>
            {!archived && (
              <aside className="legend">
                <div>
                  <span className="legend-title">A Note on the Dates</span>
                  <span className="status listed">
                    <span /> Listed by a source
                  </span>
                  <span className="status rumored">
                    <span /> {releaseLabels.unconfirmed}
                  </span>
                  <span className="status unknown">
                    <span /> {releaseLabels.unknown}
                  </span>
                </div>
                <button className="text-link" onClick={() => setAbout(true)}>
                  How A-List Works <ArrowUpRight aria-hidden="true" size={14} />
                </button>
              </aside>
            )}
            <footer className="site-footer">
              <Wordmark className="footer-brand" />
              <p>Cinema at home</p>
              {view === 'discover' && (
                <span>
                  {catalogueFreshness(cataloguePage)}{' '}
                  <span className={`source-dot ${stale ? 'stale' : ''}`} />
                </span>
              )}
            </footer>
          </div>
        </div>
      </main>
      <FeedbackSurface open={selecting && selection.size > 0} className="batch-bar">
        <span>
          <CheckCheck aria-hidden="true" size={18} />
          <strong>{selection.size}</strong>
          <span className="batch-count-label"> selected</span>
        </span>
        {shelf !== 'watched' && (
          <button
            disabled={busy || !ready}
            onClick={() =>
              void changeSelectionShelf({ mark: 'downloaded', on: shelf !== 'downloaded' })
            }
          >
            {shelf === 'downloaded' ? (
              <RotateCcw aria-hidden="true" size={16} />
            ) : (
              <Download aria-hidden="true" size={16} />
            )}
            <span>
              <span className="batch-verb">{shelf === 'downloaded' ? 'Move to ' : 'Mark '}</span>
              {shelf === 'downloaded' ? 'To Watch' : 'Downloaded'}
            </span>
          </button>
        )}
        <button
          disabled={busy || !ready}
          onClick={() => void changeSelectionShelf({ mark: 'watched', on: shelf !== 'watched' })}
        >
          {shelf === 'watched' ? (
            <RotateCcw aria-hidden="true" size={16} />
          ) : (
            <CircleCheck aria-hidden="true" size={16} />
          )}
          <span>
            <span className="batch-verb">Mark </span>
            {shelf === 'watched' ? 'Unwatched' : 'Watched'}
          </span>
        </button>
        <button disabled={busy || !ready} onClick={() => remove([...selection])}>
          <Trash2 aria-hidden="true" size={16} />
          <span>Remove</span>
        </button>
        <button
          className="icon-button"
          aria-label="Clear selection"
          onClick={() => {
            setSelection(new Set());
            setSelecting(false);
          }}
        >
          <X aria-hidden="true" size={18} />
        </button>
      </FeedbackSurface>
      <FeedbackSurface
        open={!!notice}
        className={`toast ${notice?.error ? 'error' : ''}`}
        role={notice?.error ? 'alert' : 'status'}
      >
        <span>{notice?.message}</span>
        {notice?.undo && (
          <button disabled={busy || !ready} onClick={() => undo()}>
            Undo
          </button>
        )}
        <button
          className="icon-button"
          onClick={() => setNotice(null)}
          aria-label="Dismiss message"
        >
          <X aria-hidden="true" size={16} />
        </button>
      </FeedbackSurface>
      <Dialog
        open={!!movie}
        label={movie ? `${movie.title} details` : 'Film details'}
        className="movie-dialog"
        swipeToClose
        mobileActions={
          phone &&
          movie && (
            <MovieActions
              compact
              movie={optimistic.movie || movie}
              saved={savedIds.has(movie.id)}
              ready={ready}
              busy={busy}
              pending={optimistic.pendingIds.has(movie.id)}
              saving={optimistic.pendingIds.has(movie.id) && savedIds.has(movie.id)}
              shelving={shelving?.id === movie.id}
              onShelf={(change) => void changeShelf([movie], change)}
              onSave={() => void save(movie)}
              onRemove={() => void remove([movie.id])}
            />
          )
        }
        onAfterClose={restoreRemovalFocus}
        onClose={() => setMovie(null)}
      >
        {movie && (
          <MovieDetails
            key={movie.id}
            actionsInFooter={phone}
            movie={optimistic.movie || movie}
            currentDay={currentDay}
            saved={savedIds.has(movie.id)}
            ready={ready}
            busy={busy}
            pending={optimistic.pendingIds.has(movie.id)}
            saving={optimistic.pendingIds.has(movie.id) && savedIds.has(movie.id)}
            shelving={shelving?.id === movie.id}
            onShelf={(change) => void changeShelf([movie], change)}
            loading={detailBusy}
            error={saveFailure?.id === movie.id ? saveFailure.message : detailError}
            onSave={() => void save(movie)}
            onRemove={() => void remove([movie.id])}
            onClose={() => setMovie(null)}
          />
        )}
      </Dialog>
      <Dialog
        open={calendar}
        label="Your Movie Calendar"
        className="calendar-dialog"
        onClose={() => setCalendar(false)}
      >
        <CalendarSettings
          state={calendarState}
          page={confirmedPage}
          ready={ready}
          busy={busy}
          currentDay={currentDay}
          onOpenMovie={(film) => {
            setCalendar(false);
            openMovie(film);
          }}
        />
      </Dialog>
      <Dialog
        open={about}
        label="How A-List Works"
        className="about-dialog"
        onClose={() => setAbout(false)}
      >
        <AboutContent onClose={() => setAbout(false)} />
      </Dialog>
      {accountMounted && (
        <AccountSettings
          open={accountOpen}
          onAfterClose={() => setAccountMounted(false)}
          onClose={() => setAccountOpen(false)}
          onFeedReset={resetFeed}
          feedPath={calendarState.feedPath}
          onCalendar={() => {
            setAccountOpen(false);
            openCalendar();
          }}
        />
      )}
    </div>
  );
}
