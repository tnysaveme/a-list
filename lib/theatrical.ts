import { shortDateInYear, monthName } from './date-format';
import { verifiedReleases, type Movie } from './model';

/**
 * Days from a US theatrical opening to the first listed home release. Of 150 films in our
 * catalogue that opened from late February to late October 2026, 123 fell inside this window.
 */
const HOME_WINDOW = { first: 18, last: 46 };
const IN_THEATRES_DAYS = 60;
const OVERDUE_DAYS = 180;
const DAY = 86_400_000;

const time = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T12:00:00Z`) : NaN;
const dayAfter = (value: string, days: number) =>
  new Date(time(value) + days * DAY).toISOString().slice(0, 10);

/**
 * "Feb" or "Jan – Feb": months only, because an estimate has no exact day. The year appears only
 * for films that open far enough ahead for a month name to be ambiguous.
 */
function monthRange(from: string, to: string, today: string) {
  const months =
    from.slice(0, 7) === to.slice(0, 7) ? monthName(from) : `${monthName(from)} – ${monthName(to)}`;
  return time(to) - time(today) < 300 * DAY ? months : `${months} ${to.slice(0, 4)}`;
}

export type TheatricalStatus = {
  date: string;
  /** Sentence-case fact from the US listing: "In theatres Dec 25". */
  label: string;
  /** Months in which a home release would be typical. A guess, never a release. */
  estimate: string | null;
  /** The typical window has passed without a listed home date. */
  overdue: boolean;
};

/**
 * What we can say about a film with no home-release date. This is display text only: it must
 * never become a release, so filters, counts, sorting and the calendar still treat it as TBA.
 */
export function theatricalStatus(movie: Movie, today: string): TheatricalStatus | null {
  const date = movie.theatrical || '';
  const age = Math.round((time(today) - time(date)) / DAY);
  if (!Number.isFinite(age) || movie.mediaType === 'series' || verifiedReleases(movie).length)
    return null;
  const day = shortDateInYear(date, today);
  const label =
    age === 0
      ? 'In theatres today'
      : age < 0
        ? `In theatres ${day}`
        : age <= IN_THEATRES_DAYS
          ? `In theatres since ${day}`
          : `Opened in theatres ${day}`;
  const from = dayAfter(date, HOME_WINDOW.first),
    to = dayAfter(date, HOME_WINDOW.last);
  return {
    date,
    label,
    estimate: to < today ? null : monthRange(from < today ? today : from, to, today),
    overdue: to < today && age <= OVERDUE_DAYS,
  };
}
