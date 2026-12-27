'use client';
import { ReleaseHistory } from './release-history';
import { releaseCheckedDate } from '../lib/release-provenance';
import { releaseDay } from '../lib/release-day';
import { useStateEntrance } from '../hooks/use-state-entrance';
import { MembershipIcon } from './membership-icon';
import { useId, useState } from 'react';
import {
  CalendarDays,
  Film,
  CircleCheck,
  RotateCcw,
  ChevronDown,
  ExternalLink,
  LoaderCircle,
  Download,
  Trash2,
  X,
} from 'lucide-react';
import { availableRelease, displayRelease, type Movie } from '../lib/model';
import { shelfOf, type ShelfChange } from '../lib/library-shelf';
import { releaseLabels } from '../lib/release-labels';
import { theatricalStatus } from '../lib/theatrical';
import { FilmPoster } from './film-poster';
import './movie-details.css';
import { releaseStatusNotice } from '../lib/release-status';
import { fullDate, relativeDay } from '../lib/date-format';

export type MovieDetailsProps = {
  currentDay?: string;
  movie: Movie;
  saved: boolean;
  ready: boolean;
  busy: boolean;
  pending?: boolean;
  saving?: boolean;
  loading: boolean;
  error: string;
  onSave: () => void;
  onRemove: () => void;
  onClose: () => void;
  onShelf?: (change: ShelfChange) => void;
  /** The shelf change being confirmed for this film. */
  /** This film's shelf change is shown but not confirmed yet. */
  shelving?: boolean;
  actionsInFooter?: boolean;
};

export function MovieDetails({
  currentDay = releaseDay(),
  movie,
  saved,
  ready,
  busy,
  pending = busy,
  saving = false,
  loading,
  error,
  onSave,
  onRemove,
  onClose,
  onShelf,
  shelving = false,
  actionsInFooter = false,
}: MovieDetailsProps) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const synopsis = useStateEntrance<HTMLParagraphElement>(expanded, 0);
  const series = movie.mediaType === 'series';
  const release = displayRelease(movie, currentDay);
  const available = !!availableRelease(movie, currentDay);
  const theatrical = theatricalStatus(movie, currentDay);
  // An available film needs no countdown; its later windows stay in Home Releases.
  const arrival = release && !available ? relativeDay(release.date, currentDay) : null;
  const collapsible = !!movie.overview && movie.overview.length > 180;
  const checkedAt = movie.releaseCheckedAt || (!movie.id.startsWith('tt') && movie.checkedAt);
  const checkedDate =
    checkedAt && Number.isFinite(Date.parse(checkedAt)) ? checkedAt.slice(0, 10) : null;
  // The line at the foot already says it when every release was checked that day.
  const checkedTogether = movie.releases.every(
    (release) => releaseCheckedDate(release)?.slice(0, 10) === checkedDate,
  );
  const warning = !loading ? releaseStatusNotice(movie) : undefined;
  const sourceProvider = (url: string) => {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return 'Original Source';
    }
  };
  const sources = [
    {
      href: movie.source,
      label: 'Release Dates',
      provider:
        movie.releases.find((entry) => entry.source === movie.source)?.sourceName ||
        sourceProvider(movie.source),
    },
    ...movie.releases
      .flatMap((entry) => [entry, ...(entry.conflictingRelease ? [entry.conflictingRelease] : [])])
      .map((entry) => ({
        href: entry.source,
        label: entry.kind === 'PVOD' ? 'Premium Release' : `${entry.kind} Release`,
        provider: entry.sourceName || sourceProvider(entry.source),
      })),
    ...(movie.overview && movie.overviewSource
      ? [
          {
            href: movie.overviewSource,
            label: 'Synopsis',
            provider: sourceProvider(movie.overviewSource),
          },
        ]
      : []),
  ].filter(
    (source, index, all) =>
      source.href && all.findIndex((entry) => entry.href === source.href) === index,
  );

  return (
    <article className="film-details">
      <button className="film-close film-control" aria-label="Close film details" onClick={onClose}>
        <X size={20} aria-hidden="true" />
      </button>
      <header className={`film-header ${movie.title.length > 44 ? 'film-header-long' : ''}`}>
        <div className="film-poster-frame">
          <span className="film-poster-fallback" aria-hidden="true">
            <Film size={24} />
            <span>Artwork Unavailable</span>
          </span>
          <FilmPoster
            className="film-poster"
            src={movie.poster}
            alt={`${movie.title} poster`}
            width={360}
            height={540}
            sizes="(min-width: 900px) 240px, (min-width: 640px) 176px, 112px"
          />
        </div>
        <div className="film-heading">
          <h2 className="film-title" tabIndex={-1} data-autofocus>
            {movie.title}
          </h2>
          <p className="film-metadata">{[movie.year, movie.rating].filter(Boolean).join(' · ')}</p>
          <span
            className={`film-availability ${!release ? 'unknown' : release.confidence === 'rumored' ? 'unconfirmed' : 'listed'}`}
          >
            <span aria-hidden="true" />
            {!release
              ? releaseLabels.unknown
              : release.confidence === 'rumored'
                ? releaseLabels.unconfirmed
                : available
                  ? releaseLabels.available
                  : releaseLabels.soon}
            {arrival && ` · ${arrival}`}
          </span>
          {movie.theatrical && (
            <p className="film-theatrical">
              In US Theatres <time dateTime={movie.theatrical}>{fullDate(movie.theatrical)}</time>
            </p>
          )}
        </div>
      </header>
      <section className="film-library" aria-label="Your library">
        {!actionsInFooter && (
          <MovieActions
            movie={movie}
            saved={saved}
            ready={ready}
            busy={busy}
            pending={pending}
            saving={saving}
            onSave={onSave}
            onRemove={onRemove}
            onShelf={onShelf}
            shelving={shelving}
            descriptionId={`${id}-movie-only`}
          />
        )}
        <p className="film-library-note" id={series ? `${id}-movie-only` : undefined}>
          {series
            ? 'A-List tracks movies only. TV series are not supported.'
            : saving
              ? 'Your calendar feed will update when the save completes.'
              : saved
                ? movie.watchedAt
                  ? `Saved to Library · Watched ${fullDate(movie.watchedAt)}. Kept out of your calendar feed.`
                  : movie.downloadedAt
                    ? `Saved to Library · Downloaded ${fullDate(movie.downloadedAt)}. Kept out of your calendar feed.`
                    : 'Saved to Library · To Watch · Included in your calendar feed.'
                : 'Save this film to follow its home-release dates in your calendar.'}
        </p>
        {error && (
          <p className="film-warning film-action-warning" role="status">
            {error}
          </p>
        )}
      </section>
      <section className="film-synopsis" aria-labelledby={`${id}-synopsis`}>
        <h3 className="film-section-title" id={`${id}-synopsis`}>
          Synopsis
        </h3>
        <p
          ref={synopsis}
          id={`${id}-copy`}
          className={`film-overview ${collapsible && !expanded ? 'film-overview-collapsed' : ''}`}
          aria-live="polite"
        >
          {movie.overview ||
            (loading
              ? 'Loading the synopsis…'
              : 'A synopsis isn’t available from our sources yet.')}
        </p>
        {collapsible && (
          <div className="film-synopsis-actions">
            <button
              className="film-control film-read-more"
              aria-expanded={expanded}
              aria-controls={`${id}-copy`}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? 'Show Less' : 'Read Full Synopsis'}
              <ChevronDown size={14} aria-hidden="true" />
            </button>
          </div>
        )}
      </section>
      <section className="film-releases" aria-labelledby={`${id}-releases`} aria-busy={loading}>
        <div className="film-release-panel">
          <div className="film-section-heading">
            <div>
              <h3 className="film-section-title" id={`${id}-releases`}>
                Home Releases
              </h3>
              <p className="film-release-market">US Release Dates</p>
            </div>
            {loading && (
              <span>
                <LoaderCircle size={13} className="spin" aria-hidden="true" />
                Checking Sources…
              </span>
            )}
          </div>
          {warning && !error && (
            <p className="film-warning" role="status">
              {warning}
            </p>
          )}
          {movie.releases.length ? (
            <div className="film-release-list">
              {movie.releases.map((r) => (
                <div className="film-release" key={r.kind}>
                  <div className="film-release-description">
                    <strong>{r.platform || r.kind}</strong>
                    <p>
                      {r.kind === 'Subscription'
                        ? 'Included with a Subscription'
                        : r.kind === 'PVOD'
                          ? 'Premium Rental or Purchase'
                          : 'Digital Rental or Purchase'}
                    </p>
                    {r.conflictingRelease && (
                      <p className="film-release-conflict">
                        {r.conflictingRelease.sourceName} lists{' '}
                        {fullDate(r.conflictingRelease.date)}. Showing the {r.sourceName} date.
                      </p>
                    )}
                  </div>
                  <div className="film-release-date">
                    <time dateTime={r.date}>{fullDate(r.date)}</time>
                    <span className={`film-release-confidence ${r.confidence}`}>
                      {r.confidence === 'rumored' ? releaseLabels.unconfirmed : 'Date Listed'}
                    </span>
                    {!checkedTogether && (
                      <small className="film-release-checked">
                        {releaseCheckedDate(r) ? (
                          <>
                            Source Checked{' '}
                            <time dateTime={releaseCheckedDate(r)}>
                              {fullDate(releaseCheckedDate(r)!)}
                            </time>
                          </>
                        ) : (
                          'Verification Date Unavailable'
                        )}
                      </small>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="film-no-release">
              <CalendarDays size={24} aria-hidden="true" />
              <div>
                <strong>
                  {releaseLabels.unknown}
                  {theatrical?.estimate && ` · Our Estimate: ${theatrical.estimate}`}
                </strong>
                {theatrical?.estimate && (
                  <p>
                    Most films reach home 3–7 weeks after they open in US theatres. This is a guess
                    from that pattern, not a listed date, and it stays out of your calendar.
                  </p>
                )}
                {theatrical?.overdue && (
                  <p>
                    Most films reach home 3–7 weeks after they open in US theatres. This one is
                    taking longer.
                  </p>
                )}
                <p>
                  {movie.releaseLookupStatus
                    ? 'We’re still checking the release sources for this film.'
                    : 'No verified digital or subscription date is available in our sources yet.'}{' '}
                  {saved
                    ? movie.watchedAt
                      ? 'It’s in Watched, so future dates stay out of your calendar.'
                      : movie.downloadedAt
                        ? 'It’s in Downloaded. Move it to To Watch to include future dates in your calendar.'
                        : 'It’s in your library. Its dates will join your calendar feed when we find them.'
                    : 'Save it to add its dates to your calendar feed when we find them.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>
      {sources.length > 0 && (
        <section className="film-sources" aria-label="Sources">
          <div className="film-source-actions">
            {sources.map((source) => (
              <a
                key={source.href}
                className="film-control film-source-button"
                href={source.href}
                target="_blank"
                rel="noreferrer"
                aria-label={`${source.label} — ${source.provider} (opens in a new tab)`}
              >
                <span className="film-source-label">
                  <span>{source.label}</span>
                  <small>{source.provider}</small>
                </span>
                <ExternalLink size={16} aria-hidden="true" />
              </a>
            ))}
          </div>
        </section>
      )}
      {!series && (
        <ReleaseHistory
          key={movie.id}
          movieId={movie.id}
          version={
            movie.calendarUpdatedAt ||
            movie.releases.map((r) => `${r.kind}:${r.date}:${r.confidence}:${r.source}`).join('|')
          }
        />
      )}
      {checkedDate && (
        <footer className="film-source-check">
          Sources Checked on <time dateTime={checkedDate}>{fullDate(checkedDate)}</time>
        </footer>
      )}
    </article>
  );
}

export function MovieActions({
  movie,
  saved,
  ready,
  busy,
  pending = busy,
  saving = false,
  onSave,
  onRemove,
  onShelf,
  shelving = false,
  descriptionId,
  compact = false,
}: Pick<
  MovieDetailsProps,
  | 'movie'
  | 'saved'
  | 'ready'
  | 'busy'
  | 'pending'
  | 'saving'
  | 'onSave'
  | 'onRemove'
  | 'onShelf'
  | 'shelving'
> & { descriptionId?: string; compact?: boolean }) {
  const series = movie.mediaType === 'series';
  const shelf = shelfOf(movie);
  const shelfActions: {
    change: ShelfChange;
    icon: typeof Download;
    label: string;
    short: string;
  }[] = [
    ...(shelf === 'watchlist'
      ? [
          {
            change: { mark: 'downloaded', on: true } as const,
            icon: Download,
            label: 'Mark as Downloaded',
            short: 'Downloaded',
          },
        ]
      : shelf === 'downloaded'
        ? [
            {
              change: { mark: 'downloaded', on: false } as const,
              icon: RotateCcw,
              label: 'Move to To Watch',
              short: 'To Watch',
            },
          ]
        : []),
    shelf === 'watched'
      ? {
          change: { mark: 'watched', on: false },
          icon: RotateCcw,
          label: 'Mark as Unwatched',
          short: 'Unwatched',
        }
      : {
          change: { mark: 'watched', on: true },
          icon: CircleCheck,
          label: 'Mark as Watched',
          short: 'Watched',
        },
  ];
  const text =
    series && !saved
      ? 'Movies Only'
      : saving
        ? 'Saving…'
        : saved
          ? 'Remove from Library'
          : 'Save to Library';
  return (
    <div
      className="film-library-actions"
      data-compact={(compact && saved) || undefined}
      data-confirming={pending || shelving || undefined}
    >
      {/* One element for both states: focus and the confirming check survive a save. */}
      <button
        className={`film-control ${saved ? 'film-saved' : 'film-save'}`}
        disabled={!saved && (!ready || series)}
        // The result is already shown, so waiting keeps focus and never dims the buttons.
        aria-disabled={busy || undefined}
        aria-describedby={series ? descriptionId : undefined}
        aria-busy={pending}
        aria-label={text}
        data-state={pending ? 'loading' : saved ? 'success' : undefined}
        onClick={() => {
          if (!busy) (saved ? onRemove : onSave)();
        }}
      >
        {saved && !saving ? (
          // The tick confirms a save; once saved, the icon matches the action.
          <Trash2 size={16} aria-hidden="true" />
        ) : (
          <MembershipIcon saved={saved} pending={pending} optimistic size={16} />
        )}
        <span>{compact ? text.replace(/ (?:from|to) Library$/, '') : text}</span>
      </button>
      {saved &&
        onShelf &&
        shelfActions.map(({ change, icon: Icon, label, short }) => (
          <button
            key={change.mark}
            className="film-control film-shelf-action"
            aria-disabled={busy || undefined}
            aria-label={label}
            onClick={() => {
              if (!busy) onShelf(change);
            }}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{compact ? short : label}</span>
          </button>
        ))}
    </div>
  );
}
