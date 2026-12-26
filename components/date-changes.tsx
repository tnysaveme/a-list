'use client';
import { ArrowRight, ArrowUpRight, Film, X } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useMemo, useState } from 'react';
import { useExitContent, useExitPresence } from '../hooks/use-exit-presence';
import { changeLines, remainingChanges, type DateChanges } from '../lib/date-changes';
import { shortDateInYear } from '../lib/date-format';
import type { Movie } from '../lib/model';
import { releaseLabels } from '../lib/release-labels';
import { FilmPoster } from './film-poster';

type Line = ReturnType<typeof changeLines>[number];

function ChangeText({ line, currentDay }: { line: Line; currentDay: string }) {
  const { previous, current } = line;
  const day = (value: string) => shortDateInYear(value, currentDay);
  if (!current) return <>Was {day(previous!.date)}, now withdrawn</>;
  if (!previous)
    return current.date <= currentDay && current.confidence === 'listed' ? (
      <>Available since {day(current.date)}</>
    ) : (
      <>Now dated {day(current.date)}</>
    );
  if (previous.date === current.date)
    return (
      <>
        {day(current.date)}, now {current.confidence === 'listed' ? 'confirmed' : 'unconfirmed'}
      </>
    );
  return (
    <>
      <span className="date-change-before">{day(previous.date)}</span>
      <ArrowRight size={13} aria-hidden="true" />
      <span className="sr-only"> moved to </span>
      {day(current.date)}
    </>
  );
}

/** Saved films whose dates moved since this was last dismissed. Absent when none did. */
export function DateChangesSummary({
  latest,
  dismissed,
  currentDay,
  onOpen,
  onDismiss,
}: {
  latest: DateChanges | undefined;
  dismissed: string | null;
  currentDay: string;
  onOpen: (movie: Movie) => void;
  onDismiss: (through: string) => void;
}) {
  // Changes that arrive while the page is in view wait, so they never push the films down.
  const [shown, setShown] = useState(latest);
  const catchUp = useEffectEvent(() => {
    if (document.visibilityState === 'hidden') setShown(latest);
  });
  useEffect(() => {
    const listen = () => catchUp();
    document.addEventListener('visibilitychange', listen);
    return () => document.removeEventListener('visibilitychange', listen);
  }, []);
  const remaining = useMemo(
    () => remainingChanges(shown, latest, dismissed),
    [shown, latest, dismissed],
  );
  const open = remaining.length > 0;
  const films = useExitContent(remaining, open);
  const { ref, mounted } = useExitPresence<HTMLElement>(open);
  const [expanded, setExpanded] = useState(false);
  const headingId = useId();
  const listId = useId();
  if (!mounted) return null;
  return (
    <section
      ref={ref}
      className="date-changes"
      aria-labelledby={headingId}
      data-state={open ? 'open' : 'closed'}
      inert={!open}
    >
      <div className="date-changes-panel">
        <div className="date-changes-heading">
          <h2 id={headingId}>Dates Changed</h2>
          <p>
            {films.length} {films.length === 1 ? 'film' : 'films'}
          </p>
          <button
            className="icon-button"
            aria-label="Dismiss date changes"
            onClick={() => {
              onDismiss(shown!.through!);
              document
                .querySelector<HTMLButtonElement>('.library-sections [aria-pressed="true"]')
                ?.focus({ preventScroll: true });
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <ul id={listId}>
          {(expanded ? films : films.slice(0, 3)).map(({ movie, changes }) => (
            <li key={movie.id}>
              <button className="date-change" onClick={() => onOpen(movie)}>
                <span className="date-change-artwork" aria-hidden="true">
                  <Film size={16} />
                  {movie.poster && (
                    <FilmPoster src={movie.poster} alt="" width={40} height={60} sizes="40px" />
                  )}
                </span>
                <span className="date-change-film">
                  <strong>{movie.title}</strong>
                  {changeLines(changes).map((line) => (
                    <span key={line.key} className="date-change-line">
                      <span className="date-change-dates">
                        <ChangeText line={line} currentDay={currentDay} />
                      </span>
                      {line.services && <span>{line.services}</span>}
                      {line.current?.confidence === 'rumored' &&
                        line.previous?.date !== line.current.date && (
                          <span className="release-unconfirmed">{releaseLabels.unconfirmed}</span>
                        )}
                    </span>
                  ))}
                </span>
                <ArrowUpRight className="date-change-open" size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {films.length > 3 && (
          <button
            className="text-link date-changes-expand"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Show fewer films' : `Show all ${films.length} films`}
          </button>
        )}
      </div>
    </section>
  );
}
