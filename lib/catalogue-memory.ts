import type { Movie } from './model';
import { fallbackMovies } from './catalogue-fallback';
import { withShelf, type ShelfDates } from './library-shelf';
/** Personal membership stays local to this mounted browser view, separate from metadata snapshots. */
export class CatalogueMemory {
  readonly movies = new Map<string, Movie>();
  readonly membership = new Map<string, boolean>();
  readonly shelf = new Map<string, ShelfDates>();
  epoch = 0;
  constructor(initial: Movie[]) {
    this.remember(initial);
  }
  remember(movies: Movie[], membershipIsCurrent = true) {
    for (const movie of movies) {
      this.movies.set(movie.id, movie);
      if (membershipIsCurrent && typeof movie.saved === 'boolean') {
        this.membership.set(movie.id, movie.saved);
        this.shelf.set(movie.id, {
          watchedAt: movie.watchedAt || null,
          downloadedAt: movie.downloadedAt || null,
        });
      }
    }
  }
  recordMembership(values: Record<string, boolean>) {
    this.epoch++;
    for (const [id, saved] of Object.entries(values)) {
      this.membership.set(id, saved);
      if (!saved) this.shelf.delete(id);
    }
  }
  recordShelf(values: Record<string, ShelfDates>) {
    this.epoch++;
    for (const [id, dates] of Object.entries(values)) {
      this.shelf.set(id, dates);
      this.membership.set(id, true);
    }
  }
  fallback(snapshot: Movie[], includeKnown = false) {
    const ids = new Set(snapshot.map((movie) => movie.id));
    const source = includeKnown
      ? [...snapshot, ...[...this.movies.values()].filter((movie) => !ids.has(movie.id))]
      : snapshot;
    return fallbackMovies(source, this.movies).map((movie) =>
      this.membership.has(movie.id)
        ? withShelf(
            movie,
            this.membership.get(movie.id)!,
            this.shelf.get(movie.id) || { watchedAt: null, downloadedAt: null },
          )
        : movie,
    );
  }
}
