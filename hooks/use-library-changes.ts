'use client';
import { useCallback, useState } from 'react';
import {
  originalDates,
  type ListPlace,
  type NoticeUndo,
  type Notify,
  type SaveFailure,
} from '../lib/library-changes';
import type { ShelfChange } from '../lib/library-shelf';
import { useCardChanges } from './use-card-changes';
import type { useCatalogue } from './use-catalogue';
import type { useLibrary } from './use-library';
import { useMembershipChanges } from './use-membership-changes';
import type { useMovieCalendar } from './use-movie-calendar';
import type { useMovieDetails } from './use-movie-details';
import { useOptimisticLibrary } from './use-optimistic-library';
import { useRemovalFocus } from './use-removal-focus';
import type { useSearchMembership } from './use-search-membership';
import type { SelectionStore } from './use-selection';
import { useShelfChanges } from './use-shelf-changes';

/** Every change to the library: posters, search, details, selections and Undo. */
export function useLibraryChanges({
  view,
  library: store,
  catalogue,
  calendar,
  details,
  selection,
  search,
  currentIntent,
  notify,
  dismissNotice,
}: {
  view: 'library' | 'discover';
  library: ReturnType<typeof useLibrary>;
  catalogue: ReturnType<typeof useCatalogue>;
  calendar: ReturnType<typeof useMovieCalendar>;
  details: ReturnType<typeof useMovieDetails>;
  selection: SelectionStore;
  search: ReturnType<typeof useSearchMembership>;
  currentIntent: () => number;
  notify: Notify;
  dismissNotice: () => void;
}) {
  const { library, ready, displayQuery: libraryDisplayQuery } = store;
  const [saveFailure, setSaveFailure] = useState<SaveFailure | null>(null);
  const [calendarSetupOffered, setCalendarSetupOffered] = useState(false);
  const offerCalendarSetup = useCallback(() => setCalendarSetupOffered(true), []);
  const optimistic = useOptimisticLibrary({
    library: store,
    catalogue: catalogue.catalogue,
    movie: details.movie,
    searchMembership: search.membership,
  });
  const { setReturning } = optimistic;
  const busy = store.busy || calendar.settingsBusy || !!optimistic.shelving;
  const { restoreRemovalFocus, focusAfterLeaving } = useRemovalFocus(view, library, currentIntent);
  /** The displayed list, remembered so Undo can return films to the same positions. */
  function currentPlace(): ListPlace {
    return {
      scene: `${view}:${libraryDisplayQuery.sort}:${libraryDisplayQuery.filter}`,
      order: library.map((film) => film.id),
    };
  }
  const changeShelf = useShelfChanges({
    library: store,
    catalogue,
    calendar,
    details,
    optimistic,
    busy,
    recordSearch: search.record,
    currentPlace,
    setSaveFailure,
    notify,
  });
  const { mutate, save, remove } = useMembershipChanges({
    library: store,
    catalogue,
    calendar,
    details,
    selection,
    confirmMoves: optimistic.confirmMoves,
    recordSearch: search.record,
    currentIntent,
    currentPlace,
    focusAfterLeaving,
    setSaveFailure,
    onFirstSave: offerCalendarSetup,
    notify,
  });
  const { saveCard, removeCard } = useCardChanges({
    library: store,
    setCardChanges: optimistic.setCardChanges,
    currentIntent,
    save,
    remove,
    focusAfterLeaving,
  });
  /** A batch leaves select mode at once; films the server did not change come back selected. */
  async function changeSelectionShelf(change: ShelfChange) {
    const intent = currentIntent(),
      films = library.filter((film) => selection.selection.has(film.id)),
      ids = films.map((film) => film.id);
    if (!films.length || busy || !ready) return;
    selection.clear();
    focusAfterLeaving(new Set(ids), intent);
    const result = await changeShelf(films, change);
    const unchanged = result ? result.remainingIds : ids;
    if (unchanged.length && intent === currentIntent()) selection.restore(unchanged);
  }
  async function undo(change: NoticeUndo) {
    if (busy || !ready) return;
    dismissNotice();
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
  return {
    optimistic,
    busy,
    saveFailure,
    calendarSetupOffered,
    changeShelf,
    changeSelectionShelf,
    save,
    remove,
    saveCard,
    removeCard,
    undo,
    restoreRemovalFocus,
  };
}
export type LibraryChanges = ReturnType<typeof useLibraryChanges>;
