'use client';
import { useRef } from 'react';
import {
  shelfLabel,
  type ListPlace,
  type NoticeUndo,
  type Notify,
  type SaveFailure,
} from '../lib/library-changes';
import {
  markDate,
  shelfForFilter,
  shelfOf,
  withShelf,
  type ShelfChange,
  type ShelfDates,
} from '../lib/library-shelf';
import type { Movie } from '../lib/model';
import { placeFilms } from '../lib/optimistic-library';
import type { useCatalogue } from './use-catalogue';
import type { useLibrary } from './use-library';
import type { useMovieCalendar } from './use-movie-calendar';
import type { useMovieDetails } from './use-movie-details';
import type { OptimisticLibrary } from './use-optimistic-library';
import type { SavedState } from './use-search-membership';

/** Marks films as downloaded or watched, and moves them back. */
export function useShelfChanges({
  library: store,
  catalogue,
  calendar: calendarStore,
  details,
  optimistic,
  busy,
  recordSearch,
  currentPlace,
  setSaveFailure,
  notify,
}: {
  library: ReturnType<typeof useLibrary>;
  catalogue: ReturnType<typeof useCatalogue>;
  calendar: ReturnType<typeof useMovieCalendar>;
  details: ReturnType<typeof useMovieDetails>;
  optimistic: OptimisticLibrary;
  busy: boolean;
  recordSearch: (values: Record<string, SavedState>) => void;
  currentPlace: () => ListPlace;
  setSaveFailure: (failure: SaveFailure | null) => void;
  notify: Notify;
}) {
  const {
    setLibrary,
    ready,
    displayFilter: libraryDisplayFilter,
    mutateShelf: runShelfMutation,
  } = store;
  const { setCatalogue, recordShelf: recordCatalogueShelf } = catalogue;
  const { calendar, loadTracked } = calendarStore;
  const { setMovie, recordShelf: recordDetailShelf } = details;
  const { confirmMoves, setShelving, setReturning } = optimistic;
  const shelfMutation = useRef(false);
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
          recordSearch(
            Object.fromEntries(
              Object.entries(result.shelf).map(([id, dates]) => [id, { saved: true, ...dates }]),
            ),
          );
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
  return changeShelf;
}
