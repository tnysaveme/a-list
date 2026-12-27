import { shortDateInYear, monthName } from './date-format';
import { verifiedReleases, type Movie } from './model';

/** Most films reach home 18 to 46 days after their US theatrical opening. */
const USUAL_DAYS = 46;
const IN_THEATRES_DAYS = 60;
const OVERDUE_DAYS = 180;
const DAY = 86_400_000;

const time = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T12:00:00Z`) : NaN;
const dayAfter = (value: string, days: number) =>
  new Date(time(value) + days * DAY).toISOString().slice(0, 10);

/**
 * "Likely by early Feb": never an exact day. Of 166 films that opened from January to October 2026,
 * 93% were home by the end of the part of the month this named. The year appears only for films
 * that open far enough ahead for a month name to be ambiguous.
 */
function likelyBy(date: string, today: string) {
  const day = Number(date.slice(8)),
    part = day <= 10 ? 'early' : day <= 20 ? 'mid' : 'late',
    year = time(date) - time(today) < 300 * DAY ? '' : ` ${date.slice(0, 4)}`;
  // The part and its month stay on one line.
  return `Likely by ${part}\u00a0${monthName(date)}${year}`;
}

export type TheatricalStatus = {
  date: string;
  /** Sentence-case fact from the US listing: "In theatres Dec 25". */
  label: string;
  /** When a home release would usually have happened by. A guess, never a release. */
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
  const usual = dayAfter(date, USUAL_DAYS);
  return {
    date,
    label,
    estimate: usual < today ? null : likelyBy(usual, today),
    overdue: usual < today && age <= OVERDUE_DAYS,
  };
}
