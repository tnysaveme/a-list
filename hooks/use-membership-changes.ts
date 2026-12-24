'use client';
import { useCallback } from 'react';
import type { ListPlace, Notify, Returning, SaveFailure } from '../lib/library-changes';
import { withShelf, type ShelfDates } from '../lib/library-shelf';
import type { Movie } from '../lib/model';
import { placeFilms } from '../lib/optimistic-library';
import type { useCatalogue } from './use-catalogue';
import type { useLibrary } from './use-library';
import type { useMovieCalendar } from './use-movie-calendar';
import type { useMovieDetails } from './use-movie-details';
import type { SavedState } from './use-search-membership';
import type { SelectionStore } from './use-selection';

/** Saves films, removes them, and reports how it went. */
export function useMembershipChanges({
  library: store,
  catalogue: catalogueStore,
  calendar: calendarStore,
  details,
  selection,
  confirmMoves,
  recordSearch,
  currentIntent,
  currentPlace,
  focusAfterLeaving,
  setSaveFailure,
  onFirstSave,
  notify,
}: {
  library: ReturnType<typeof useLibrary>;
  catalogue: ReturnType<typeof useCatalogue>;
  calendar: ReturnType<typeof useMovieCalendar>;
  details: ReturnType<typeof useMovieDetails>;
  selection: SelectionStore;
  confirmMoves: (ids: string[]) => void;
  recordSearch: (values: Record<string, SavedState>) => void;
  currentIntent: () => number;
  currentPlace: () => ListPlace;
  focusAfterLeaving: (completed: ReadonlySet<string>, intent: number) => void;
  setSaveFailure: (failure: SaveFailure | null) => void;
  onFirstSave: () => void;
  notify: Notify;
}) {
  const { library, setLibrary, page: confirmedPage, mutate: runMutation } = store;
  const {
    catalogue,
    setCatalogue,
    recordMembership,
    recordShelf: recordCatalogueShelf,
  } = catalogueStore;
  const { calendar, loadTracked } = calendarStore;
  const {
    movie,
    setMovie,
    recordMembership: recordDetailMembership,
    recordShelf: recordDetailShelf,
  } = details;
  const { selecting, clear: leaveSelection, restore: restoreSelection } = selection;
  const mutate = useCallback(
    async (
      action: 'add' | 'remove',
      ids: string[],
      restore?: Record<string, ShelfDates>,
      back?: Returning | null,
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
        recordSearch(
          Object.fromEntries(
            Object.entries(result.membership).map(([id, saved]) => [
              id,
              { saved, ...(saved ? restored[id] : { watchedAt: null, downloadedAt: null }) },
            ]),
          ),
        );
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
      recordSearch,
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
      if (firstSave && result?.changedIds.includes(m.id)) onFirstSave();
      if (result?.remainingIds.length) {
        const message = result.error || 'The film could not be saved. Please try again.';
        setSaveFailure({ id: m.id, message });
        notify(message, true);
      }
    },
    [mutate, notify, setSaveFailure, onFirstSave, confirmedPage.total],
  );
  async function remove(ids: string[], films: Movie[] = []) {
    setSaveFailure(null);
    const intent = currentIntent();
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
    // Films the server did not change come back selected.
    if (batch && result.remainingIds.length && intent === currentIntent())
      restoreSelection(result.remainingIds);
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
  return { mutate, save, remove };
}
