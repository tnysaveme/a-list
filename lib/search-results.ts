import { availableRelease, displayRelease, type Movie } from './model';
import { releaseLabels } from './release-labels';
import { mediumDate } from './date-format';
import { titleMatcher } from './title-match';

/** Loaded films match immediately; the server response then fills in the rest. */
export function searchMatches(
  catalogue: Movie[],
  results: Movie[],
  query: string,
  today: string,
  library: Movie[] = [],
): Movie[] {
  const term = query.trim().toLowerCase(),
    films = catalogue.filter((movie) => movie.mediaType !== 'series'),
    found = results.filter((movie) => movie.mediaType !== 'series');
  if (term.length < 2)
    return films.filter((m) => m.theatrical && m.theatrical >= today).slice(0, 5);
  const matches = titleMatcher(term);
  const owned = library.filter((movie) => movie.mediaType !== 'series');
  const local = [
    ...new Map([...films, ...owned].map((movie) => [movie.id, movie] as const)).values(),
  ].filter((movie) => matches(movie.title));
  // Search responses contain canonical metadata. A catalogue snapshot must not replace it,
  // including when a newer response removes a date that a source has withdrawn.
  const fresh = new Map(found.map((m) => [m.id, m]));
  const saved = new Set(owned.map((movie) => movie.id));
  // Exact titles, then your own films, keep their place when the server response arrives.
  const rank = (movie: Movie) =>
    movie.title.toLowerCase() === term ? 0 : saved.has(movie.id) || movie.saved ? 1 : 2;
  return [...found, ...local.filter((m) => !fresh.has(m.id))]
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 24);
}

export function searchReleaseSummary(movie: Movie, today: string): string {
  const available = availableRelease(movie, today);
  const release = displayRelease(movie, today);
  if (!release) return releaseLabels.unknown;
  const date = mediumDate(release.date);
  const window =
    release.platform ||
    (release.kind === 'Subscription'
      ? 'Subscription'
      : release.kind === 'PVOD'
        ? 'Premium rental/purchase'
        : 'Digital rental/purchase');
  const status =
    release.confidence === 'rumored'
      ? releaseLabels.unconfirmed
      : available
        ? releaseLabels.available
        : releaseLabels.soon;
  return `${window} · ${status} · ${date}`;
}
