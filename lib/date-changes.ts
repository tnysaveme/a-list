import type { Movie, Release } from './model';
import { releaseService, releaseServices } from './release-labels';

export type DatedRelease = Pick<Release, 'date' | 'confidence'>;
/** One way to watch a film whose date differs from when the summary was last dismissed. */
export type DateChange = {
  kind: Release['kind'];
  previous: DatedRelease | null;
  current: DatedRelease | null;
  platform: string | null;
};
export type DateChanges = {
  /** The newest change taken into account. Null when nothing was recorded. Sorts as text. */
  through: string | null;
  films: { movie: Movie; changes: DateChange[] }[];
};
export const validThrough = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(value) &&
  Number.isFinite(Date.parse(value));

/** What a summary still shows: a film that left To Watch goes at once, a newer one waits. */
export function remainingChanges(
  shown: DateChanges | undefined,
  latest: DateChanges | undefined,
  dismissed: string | null,
): DateChanges['films'] {
  if (!shown?.through || (dismissed && shown.through <= dismissed)) return [];
  const present = new Set(latest?.films.map(({ movie }) => movie.id));
  return shown.films.filter(({ movie }) => present.has(movie.id));
}

/** The same change to several ways of watching reads once. */
export function changeLines(changes: DateChange[]) {
  const lines = new Map<string, { change: DateChange; services: string[] }>();
  for (const change of changes) {
    const { previous, current } = change;
    const key = [previous, current].map((v) => (v ? `${v.date} ${v.confidence}` : '')).join('>');
    const line = lines.get(key) || { change, services: [] };
    const service = releaseService(change);
    if (!line.services.includes(service)) line.services.push(service);
    lines.set(key, line);
  }
  return [...lines].map(([key, { change, services }]) => ({
    key,
    previous: change.previous,
    current: change.current,
    // Renting at a premium is still renting.
    services: services
      .filter(
        (name) =>
          name !== releaseServices.PVOD ||
          !services.some((other) => other === releaseServices.Digital),
      )
      .join(' · '),
  }));
}
