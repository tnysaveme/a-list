import type { Movie } from './model';
import type { LibraryPage } from './pagination';
import type { Shelf } from './library-shelf';

/** One film changing shelf. `null` means outside the library; `shown` is its effect on the
 * displayed list. */
export type LibraryMove = {
  id: string;
  from: Shelf | null;
  to: Shelf | null;
  shown: -1 | 0 | 1;
};

/** Totals after the given moves, used until the next library read replaces them. */
export function moveTotals(page: LibraryPage, moves: LibraryMove[]): LibraryPage {
  if (!moves.length) return page;
  const count = (shelf: Shelf | null) =>
    moves.filter((move) => move.to === shelf).length -
    moves.filter((move) => move.from === shelf).length;
  const offCalendar = new Set(
    moves.filter((move) => move.to !== 'watchlist').map((move) => move.id),
  );
  const weekReleases = page.weekReleases?.filter((entry) => !offCalendar.has(entry.movie.id));
  const least = (value: number) => Math.max(0, value);
  return {
    ...page,
    total: least(page.total - count(null)),
    watchedTotal: least((page.watchedTotal || 0) + count('watched')),
    downloadedTotal: least((page.downloadedTotal || 0) + count('downloaded')),
    trackedCount: least(page.trackedCount + count('watchlist')),
    filteredTotal: least(page.filteredTotal + moves.reduce((sum, move) => sum + move.shown, 0)),
    weekReleases,
    ...(page.dateChanges && {
      dateChanges: {
        ...page.dateChanges,
        films: page.dateChanges.films.filter((entry) => !offCalendar.has(entry.movie.id)),
      },
    }),
    ...(page.upcoming && offCalendar.has(page.upcoming.id)
      ? {
          upcoming: weekReleases?.[0]?.movie || null,
          upcomingRelease: weekReleases?.[0]?.release || null,
        }
      : {}),
  };
}

/** Puts returning films back beside the neighbours they had in `order`. */
export function placeFilms(list: Movie[], films: Movie[], order: string[]): Movie[] {
  const result = [...list];
  const known = new Set(list.map((film) => film.id));
  const rank = new Map(order.map((id, index) => [id, index]));
  const returning = films
    .filter((film) => !known.has(film.id) && rank.has(film.id))
    .sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  for (const film of returning) {
    const at = rank.get(film.id)!;
    let index = 0;
    result.forEach((item, position) => {
      if ((rank.get(item.id) ?? Infinity) < at) index = position + 1;
    });
    result.splice(index, 0, film);
  }
  return returning.length ? result : list;
}
