import type { Movie } from './model';
import { mediumDate } from './date-format';
/** Snapshot metadata must not overwrite newer evidence or invent personal membership. */
export function fallbackMovies(snapshot: Movie[], known: ReadonlyMap<string, Movie>): Movie[] {
  return snapshot.map((movie) => {
    const recent = known.get(movie.id);
    return recent
      ? { ...recent }
      : {
          ...movie,
          saved: undefined,
          tracked: undefined,
          watchedAt: undefined,
          downloadedAt: undefined,
        };
  });
}
export function catalogueFreshness(page: {
  checkedAt?: string | null;
  provenance?: 'live' | 'fallback';
  stale: boolean;
}) {
  if (page.provenance === 'fallback') return 'Showing Saved Listings · Refresh Unavailable';
  if (!page.checkedAt) return 'Listings Not Verified Yet';
  const stamp = new Date(page.checkedAt);
  if (!Number.isFinite(stamp.getTime())) return 'Listings Not Verified Yet';
  return `Listings Checked ${mediumDate(page.checkedAt)}${page.stale ? ' · Awaiting Refresh' : ''}`;
}
