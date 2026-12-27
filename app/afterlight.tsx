'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownToLine, RefreshCw } from 'lucide-react';
import { AppHeader } from '../components/app-header';
import { CalendarSetupPrompt } from '../components/calendar-setup-prompt';
import { CollectionEmpty } from '../components/collection-empty';
import { DateLegend, SiteFooter } from '../components/collection-footer';
import { CollectionHeading } from '../components/collection-heading';
import { CollectionMotion } from '../components/collection-motion';
import { CollectionSkeleton } from '../components/collection-skeleton';
import { SectionTabs, SectionTitle, ShelfTabs } from '../components/collection-tabs';
import { CollectionToolbar } from '../components/collection-toolbar';
import { DateChangesSummary } from '../components/date-changes';
import { accountSettings, sheets, useDeferredLoading } from '../components/deferred';
import { HomeOutline } from '../components/home-outline';
import { LibraryWeek } from '../components/library-week';
import { MovieCollection } from '../components/movie-collection';
import { NextUp } from '../components/next-up';
import { NoticeToast } from '../components/notice-toast';
import { OfflineLibrarySync } from '../components/offline-client';
import { PanelStatus } from '../components/panel-status';
import { SelectAll, SelectionBar } from '../components/selection-bar';
// Loaded with the page, so film details look right from their first frame.
import '../components/movie-details.css';
import { useCatalogue } from '../hooks/use-catalogue';
import { useCollectionNavigation } from '../hooks/use-collection-navigation';
import { useCollectionLayout, useCollectionView } from '../hooks/use-collection-view';
import { useDateChanges } from '../hooks/use-date-changes';
import { useLibrary } from '../hooks/use-library';
import { useLibraryChanges } from '../hooks/use-library-changes';
import { useListRefresh } from '../hooks/use-list-refresh';
import { useMovieCalendar } from '../hooks/use-movie-calendar';
import { useMovieDetails } from '../hooks/use-movie-details';
import { useNotice, useNoticeTimer } from '../hooks/use-notice';
import { usePreloadedLists } from '../hooks/use-preloaded-lists';
import { useReleaseDay } from '../hooks/use-release-day';
import { useSearchMembership } from '../hooks/use-search-membership';
import { useSelection } from '../hooks/use-selection';
import type { LibraryInit } from '../lib/api-contract';
import type { CataloguePage } from '../lib/catalogue-view';
import { collectionScene } from '../lib/collection-scene';
import { rememberHomeOutline } from '../lib/home-outline';
import { installMotionInput } from '../lib/content-motion';
import { calendarRelease, type Movie } from '../lib/model';
import type { CollectionNavigation } from '../lib/navigation-state';
import { releaseDay } from '../lib/release-day';

/**
 * The main screen: My Library and Discover. Each hook owns one job, and this component joins
 * them to the page.
 */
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
  const currentDay = useReleaseDay(initialReleaseDay);
  useEffect(installMotionInput, []);
  useDeferredLoading();
  const { notice, notify, dismiss: dismissNotice } = useNotice();
  const collection = useCollectionView(initialNavigation, initialLibrary);
  const { view, filter, sort, restoring } = collection;
  const { layout, changeLayout } = useCollectionLayout();
  const selection = useSelection();
  const catalogueStore = useCatalogue(initialCatalogue, notify);
  const {
    catalogue,
    page: cataloguePage,
    busy: catalogueBusy,
    load: loadCatalogue,
    applyMovie: applyCatalogueMovie,
  } = catalogueStore;
  const libraryStore = useLibrary(sort, filter, notify, initialLibrary);
  const {
    library,
    ready,
    initializing,
    pageBusy,
    loadLibrary,
    applyMovie: applyLibraryMovie,
  } = libraryStore;
  const calendarState = useMovieCalendar(notify, libraryStore.refreshLibrary, initialLibrary);
  const { setTracked, openCalendar } = calendarState;
  const search = useSearchMembership();
  const { record: recordSearch } = search;
  const applyDetails = useCallback(
    (value: Movie) => {
      if (!applyLibraryMovie(value)) return;
      applyCatalogueMovie(value);
      if (typeof value.saved === 'boolean') {
        const saved = value.saved;
        recordSearch({
          [value.id]: { saved, watchedAt: value.watchedAt, downloadedAt: value.downloadedAt },
        });
      }
      setTracked((list) =>
        list
          .map((item) => (item.id === value.id ? value : item))
          .filter((movie) => movie.saved && movie.tracked),
      );
    },
    [setTracked, recordSearch, applyCatalogueMovie, applyLibraryMovie],
  );
  const details = useMovieDetails(applyDetails);
  const { movie, open: openMovie } = details;
  const {
    currentIntent,
    changeView,
    changeLibrarySection,
    changeFilter,
    changeSort,
    collectionError,
    retryCollection,
    retryInitialization,
  } = useCollectionNavigation({
    collection,
    library: libraryStore,
    catalogue: catalogueStore,
    selection,
    configureCalendar: calendarState.configure,
    initialLibrary,
    initialNavigation,
  });
  useListRefresh({
    ready,
    view,
    currentDay,
    initialDay: initialReleaseDay,
    library: libraryStore.checked,
    catalogue: catalogueStore.checked,
    readRevision: libraryStore.readRevision,
  });
  const changes = useLibraryChanges({
    view,
    library: libraryStore,
    catalogue: catalogueStore,
    calendar: calendarState,
    details,
    selection,
    search,
    currentIntent,
    notify,
    dismissNotice,
  });
  const { optimistic, busy, saveCard, removeCard } = changes;
  const { savedIds, page } = optimistic;
  // Undo sits behind the modal details, so its time starts once they close.
  // A failure that arrives while other details are open waits to be seen as well.
  const noticePaused = (!!notice?.undo && (busy || !!movie)) || (!!notice?.error && !!movie);
  useNoticeTimer(notice, noticePaused, dismissNotice);
  const [about, setAbout] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountMounted, setAccountMounted] = useState(false);
  const panels = sheets.use(!!movie || calendarState.calendar || about);
  const account = accountSettings.use(accountMounted);

  const scene = collectionScene({
    view,
    requested: { filter, sort },
    displayed: libraryStore.displayQuery,
    page,
    pageBusy,
  });
  const { archived } = scene;
  usePreloadedLists({
    settled: ready && !restoring && !busy && !pageBusy && !catalogueBusy,
    view,
    shelves: scene.shelfTotals,
    layout,
    library: libraryStore.preload,
    catalogue: catalogueStore.preload,
  });
  const inLibrary = view === 'library';
  const listBusy = inLibrary ? pageBusy : catalogueBusy;
  // Checking the list again behind the scenes changes nothing on screen.
  const listLoading =
    listBusy && (inLibrary ? libraryStore : catalogueStore).loadReason !== 'refresh';
  const listPage = inLibrary ? page : cataloguePage;
  const libraryById = useMemo(() => new Map(library.map((m) => [m.id, m])), [library]);
  const movies = inLibrary ? optimistic.library : optimistic.catalogue;
  const movieIds = useMemo(() => movies.map((movie) => movie.id), [movies]);
  const nextMovie = page.upcoming;
  const nextDate =
    page.upcomingRelease ||
    (nextMovie ? calendarRelease(nextMovie, calendarState.includeRumors, currentDay) : undefined);
  const { dismissed, dismiss: dismissDateChanges } = useDateChanges(offlineOwner, notify);
  const dates = ready && (
    <DateChangesSummary
      latest={page.dateChanges}
      dismissed={dismissed}
      currentDay={currentDay}
      onOpen={openMovie}
      onDismiss={dismissDateChanges}
    />
  );
  const week = ready && page.trackedCount > 0 && (
    <LibraryWeek entries={page.weekReleases} currentDay={currentDay} onOpen={openMovie}>
      {nextMovie && nextDate && (
        <NextUp movie={nextMovie} release={nextDate} currentDay={currentDay} onOpen={openMovie} />
      )}
    </LibraryWeek>
  );
  useEffect(() => {
    if (ready)
      rememberHomeOutline(
        <HomeOutline
          page={page}
          layout={layout}
          summaries={
            <>
              {dates}
              {week}
            </>
          }
        />,
      );
  });
  return (
    <div className="app-shell">
      {offlineOwner && ready && (
        <OfflineLibrarySync owner={offlineOwner} current={libraryStore.confirmed} />
      )}
      <a className="skip-link" href="#main">
        Skip to Films
      </a>
      <AppHeader
        navigation={<SectionTabs view={view} total={page.total} onChange={changeView} />}
        currentDay={currentDay}
        ready={ready}
        onHome={() => changeView(page.total ? 'library' : 'discover')}
        catalogue={catalogue}
        library={library}
        savedIds={savedIds}
        membership={search.membership}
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
        <SectionTitle view={view} />
        <div className="section-content">
          {inLibrary && <ShelfTabs scene={scene} ready={ready} onChange={changeLibrarySection} />}
          <div className="library-content">
            <CalendarSetupPrompt
              active={changes.calendarSetupOffered && ready && page.trackedCount > 0 && !archived}
              onOpen={openCalendar}
            />
            {inLibrary && !archived && dates}
            {inLibrary && !archived && week}
            <section className="collection" data-view={view} aria-labelledby="collection-heading">
              <CollectionHeading
                view={view}
                scene={scene}
                total={listPage.filteredTotal}
                updating={
                  (inLibrary ? libraryStore.loadReason : catalogueStore.loadReason) === 'replace'
                }
                layout={layout}
                onLayout={changeLayout}
                selecting={selection.selecting}
                selectable={!!movies.length && !busy}
                onSelecting={(next) => (next ? selection.start() : selection.clear())}
              />
              <CollectionToolbar
                view={view}
                scene={scene}
                disabled={inLibrary && !ready}
                onFilter={changeFilter}
                onSort={changeSort}
              />
              {selection.selecting && <SelectAll movies={movies} selection={selection} />}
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
                  <button className="text-link" onClick={retryInitialization}>
                    Try Again <RefreshCw aria-hidden="true" size={14} />
                  </button>
                </div>
              )}
              <div className="collection-results" aria-busy={restoring || listBusy}>
                <CollectionMotion
                  ids={movieIds}
                  scene={`${view}:${filter}:${sort}`}
                  layout={layout}
                  change={libraryStore.membershipChange}
                >
                  {restoring ||
                  (initializing && inLibrary) ||
                  (catalogueBusy && catalogue.length === 0 && !inLibrary) ? (
                    <CollectionSkeleton
                      layout={layout}
                      label={inLibrary ? 'Opening your library…' : 'Opening Discover…'}
                    />
                  ) : movies.length === 0 ? (
                    <CollectionEmpty
                      view={view}
                      scene={scene}
                      total={page.total}
                      onShelf={changeLibrarySection}
                      onFilter={changeFilter}
                    />
                  ) : (
                    <MovieCollection
                      movies={movies}
                      layout={layout}
                      filter={(inLibrary ? libraryStore : catalogueStore).displayFilter}
                      currentDay={currentDay}
                      selecting={selection.selecting}
                      selection={selection.selection}
                      savedIds={savedIds}
                      libraryById={libraryById}
                      pendingIds={optimistic.pendingIds}
                      ready={ready}
                      onOpen={openMovie}
                      onSave={saveCard}
                      onRemove={removeCard}
                      onToggle={selection.toggle}
                    />
                  )}
                </CollectionMotion>
              </div>
              {listPage.nextOffset !== null && (
                <div className="load-more">
                  <button
                    className="button subtle"
                    disabled={listBusy || busy}
                    onClick={() =>
                      inLibrary
                        ? loadLibrary(page.nextOffset!, true)
                        : loadCatalogue({ sort, filter, offset: cataloguePage.nextOffset! }, true)
                    }
                  >
                    {listLoading ? 'Opening Films…' : 'More Films'}{' '}
                    <ArrowDownToLine aria-hidden="true" size={16} />
                  </button>
                  <span>
                    Showing {movies.length} of {listPage.filteredTotal}
                  </span>
                </div>
              )}
            </section>
            {!archived && <DateLegend onAbout={() => setAbout(true)} />}
            <SiteFooter cataloguePage={inLibrary ? null : cataloguePage} />
          </div>
        </div>
      </main>
      <div className="content-ghosts" aria-hidden="true" inert />
      <SelectionBar
        selection={selection}
        shelf={scene.shelf}
        disabled={busy || !ready}
        onShelf={(change) => void changes.changeSelectionShelf(change)}
        onRemove={(ids) => void changes.remove(ids)}
      />
      <NoticeToast
        notice={notice}
        disabled={busy || !ready}
        onUndo={(change) => void changes.undo(change)}
        onDismiss={dismissNotice}
      />
      <PanelStatus
        onCancel={() => {
          details.setMovie(null);
          calendarState.setCalendar(false);
          setAbout(false);
          setAccountOpen(false);
          setAccountMounted(false);
        }}
      />
      {panels && (
        <>
          <panels.FilmDialog
            details={details}
            changes={changes}
            ready={ready}
            currentDay={currentDay}
          />
          <panels.CalendarDialog
            state={calendarState}
            page={libraryStore.page}
            ready={ready}
            busy={busy}
            currentDay={currentDay}
            onOpenMovie={openMovie}
          />
          <panels.AboutDialog open={about} onClose={() => setAbout(false)} />
        </>
      )}
      {account && accountMounted && (
        <account.default
          open={accountOpen}
          onAfterClose={() => setAccountMounted(false)}
          onClose={() => setAccountOpen(false)}
          onFeedReset={calendarState.resetFeed}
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
