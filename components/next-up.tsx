import { ArrowUpRight, CalendarDays } from 'lucide-react';
import { dayOfMonth, monthName, relativeDay } from '../lib/date-format';
import type { Movie, Release } from '../lib/model';
import { releaseLabels } from '../lib/release-labels';

/** The library's next release at home. */
export function NextUp({
  movie,
  release,
  currentDay,
  onOpen,
}: {
  movie: Movie;
  release: Release;
  currentDay: string;
  onOpen: (movie: Movie) => void;
}) {
  const arrival = relativeDay(release.date, currentDay);
  return (
    <aside className="next-up">
      <span className="next-up-date">
        <span>{monthName(release.date)}</span>
        <strong>{dayOfMonth(release.date)}</strong>
      </span>
      <div>
        <p>
          Next on your horizon
          {arrival && ` · ${arrival}`}
          {release.confidence === 'rumored' && (
            <span className="next-up-unconfirmed">{releaseLabels.unconfirmed}</span>
          )}
        </p>
        <button className="text-link" onClick={() => onOpen(movie)}>
          {movie.title}
          <ArrowUpRight aria-hidden="true" size={16} />
        </button>
      </div>
      <span className="next-up-type">
        {release.platform ||
          (release.kind === 'Subscription'
            ? 'Included with a subscription'
            : release.kind === 'PVOD'
              ? 'Premium rental or purchase'
              : 'Rent or buy at home')}
      </span>
      <span className="next-up-calendar">
        <CalendarDays size={16} aria-hidden="true" />
        <span className="next-up-track-label">Included in Your Feed</span>
      </span>
    </aside>
  );
}
