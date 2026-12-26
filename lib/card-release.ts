import { releaseForView } from './catalogue-view';
import { mediumDate, relativeDay, shortDateInYear } from './date-format';
import { verifiedReleases, type Movie, type Release } from './model';

const SOON_DAYS = 14;
const DAY = 86_400_000;

export type CardRelease = {
  /** The answer to "when can I watch this?": "Available now", "Tomorrow" or a date. */
  headline: string;
  /** The day the headline stands for. */
  date: string;
  available: boolean;
  unconfirmed: boolean;
  /** "in 3 days", for listed dates in the next two weeks. */
  countdown: string | null;
  /** The streaming service. A rental or purchase names none, so it says nothing. */
  service: string | null;
  /** Where an available film arrives next: "Netflix Jan 1". */
  next: { label: string; unconfirmed: boolean } | null;
};

const serviceName = (release: Release) =>
  release.platform || (release.kind === 'Subscription' ? 'Subscription' : null);

/** What a card says about a film's home release in this view, or null when it has none. */
export function cardRelease(movie: Movie, filter: string, today: string): CardRelease | null {
  const shown = releaseForView(movie, filter, today);
  if (!shown) return null;
  const day = (date: string) => (today ? shortDateInYear(date, today) : mediumDate(date));
  const unconfirmed = shown.confidence === 'rumored';
  if (unconfirmed || shown.date > today) {
    const away = Math.round((Date.parse(shown.date) - Date.parse(today)) / DAY);
    // A guess gets its date and label, never a countdown that sounds certain.
    const countdown = !unconfirmed && away < SOON_DAYS ? relativeDay(shown.date, today) : null;
    return {
      headline: countdown === 'tomorrow' ? 'Tomorrow' : day(shown.date),
      date: shown.date,
      available: false,
      unconfirmed,
      countdown: countdown === 'tomorrow' ? null : countdown,
      service: serviceName(shown),
      next: null,
    };
  }
  // Streaming comes first: the viewer may already pay for it.
  const streams = verifiedReleases(movie)
    .filter((release) => release.kind === 'Subscription')
    .sort((a, b) => a.date.localeCompare(b.date));
  const streaming = streams.findLast(
    (release) => release.confidence === 'listed' && release.date <= today,
  );
  const next = streaming ? undefined : streams.find((release) => release.date > today);
  const best = streaming || shown;
  return {
    headline: 'Available now',
    date: best.date,
    available: true,
    unconfirmed: false,
    countdown: null,
    service: serviceName(best),
    next: next
      ? {
          label: `${serviceName(next)} ${day(next.date)}`,
          unconfirmed: next.confidence === 'rumored',
        }
      : null,
  };
}
