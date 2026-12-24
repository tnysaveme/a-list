'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CardChange, Returning, Shelving } from '../lib/library-changes';
import { shelfForFilter, shelfOf, withShelf } from '../lib/library-shelf';
import type { Movie } from '../lib/model';
import { moveTotals, placeFilms, type LibraryMove } from '../lib/optimistic-library';
import type { useLibrary } from './use-library';
import type { SearchMembership } from './use-search-membership';

/** Changes the server has not confirmed yet, and the lists and counts as they will look. */
export function useOptimisticLibrary({
  library: store,
  catalogue,
  movie,
  searchMembership,
}: {
  library: ReturnType<typeof useLibrary>;
  catalogue: Movie[];
  movie: Movie | null;
  searchMembership: SearchMembership;
}) {
  const {
    library,
    page: confirmedPage,
    pendingIds,
    pendingAction,
    applyMoves,
    displayFilter: libraryDisplayFilter,
  } = store;
  const [cardChanges, setCardChanges] = useState<ReadonlyMap<string, CardChange>>(new Map());
  const [shelving, setShelving] = useState<Shelving | null>(null);
  const [returning, setReturning] = useState<Returning | null>(null);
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
  return {
    ...optimistic,
    page,
    confirmMoves,
    shelving,
    setShelving,
    setReturning,
    setCardChanges,
  };
}
export type OptimisticLibrary = ReturnType<typeof useOptimisticLibrary>;
