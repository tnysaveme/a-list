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

const part = (value: string) => {
  const day = Number(value.slice(8));
  return day <= 10 ? 'Early' : day <= 20 ? 'Mid' : 'Late';
};
/**
 * "Late Jan", "Mid – Late Jan" or "Mid Jan – Early Feb": never an exact day. Of 166 films that
 * opened from January to October 2026, 91% reached home in the parts named on opening day, and
 * they span about 38 days. Naming only the likeliest part would be right 40% of the time. The year
 * appears only for films that open far enough ahead for a month name to be ambiguous.
 */
function monthParts(from: string, to: string, today: string) {
  const start = `${part(from)} ${monthName(from)}`,
    end = `${part(to)} ${monthName(to)}`;
  const parts =
    from.slice(0, 7) !== to.slice(0, 7)
      ? `${start} – ${end}`
      : start === end
        ? end
        : `${part(from)} – ${end}`;
  return time(to) - time(today) < 300 * DAY ? parts : `${parts} ${to.slice(0, 4)}`;
}

export type TheatricalStatus = {
  date: string;
  /** Fact from the US listing: "In Theatres Dec 25". */
  label: string;
  /** Parts of the months in which a home release would be typical. A guess, never a release. */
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
      ? 'In Theatres Today'
      : age < 0
        ? `In Theatres ${day}`
        : age <= IN_THEATRES_DAYS
          ? `In Theatres Since ${day}`
          : `Opened in Theatres ${day}`;
  const from = dayAfter(date, HOME_WINDOW.first),
    to = dayAfter(date, HOME_WINDOW.last);
  return {
    date,
    label,
    estimate: to < today ? null : monthParts(from < today ? today : from, to, today),
    overdue: to < today && age <= OVERDUE_DAYS,
  };
}
