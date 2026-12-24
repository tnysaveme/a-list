'use client';
import { memo } from 'react';
import { MembershipIcon } from './membership-icon';
import { CalendarDays, CircleCheck, Download } from 'lucide-react';
import type { Movie } from '../lib/model';
import { releaseForView } from '../lib/catalogue-view';
import { releaseLabels } from '../lib/release-labels';
import { MovieCardPoster } from './movie-card-poster';
import { mediumDate, shortDateInYear } from '../lib/date-format';
import { theatricalStatus } from '../lib/theatrical';
import { shelfForFilter, shelfOf } from '../lib/library-shelf';

type Props = {
  movies: Movie[];
  layout: string;
  filter: string;
  currentDay: string;
  selecting: boolean;
  selection: ReadonlySet<string>;
  savedIds: Set<string>;
  libraryById: Map<string, Movie>;
  pendingIds: Set<string>;
  pendingAction?: 'add' | 'remove' | null;
  ready: boolean;
  onOpen: (movie: Movie) => void;
  onSave: (movie: Movie) => Promise<void>;
  onRemove: (movie: Movie) => Promise<void>;
  onToggle: (id: string) => void;
};

/** Metadata opens details or selects a film without overlapping its membership controls. */
const MovieInfo = memo(function MovieInfo({
  movie,
  filter,
  currentDay,
  selecting,
  selected,
  onOpen,
  onToggle,
}: {
  movie: Movie;
  filter: string;
  currentDay: string;
  selecting: boolean;
  selected: boolean;
  onOpen: Props['onOpen'];
  onToggle: Props['onToggle'];
}) {
  const release = releaseForView(movie, filter, currentDay);
  const theatrical = release ? null : theatricalStatus(movie, currentDay);
  const shelf = shelfOf(movie);
  const shelvedAt = shelf === 'watched' ? movie.watchedAt : movie.downloadedAt;
  // The Downloaded and Watched shelves show when a film arrived there, not its release.
  const archived = shelfForFilter(filter) !== 'watchlist';
  return (
    <div className="movie-info">
      <h3>{movie.title}</h3>
      <div className="movie-meta">
        {movie.year && <span>{movie.year}</span>}
        {shelvedAt && (
          <span className="movie-shelf">
            {shelf === 'watched' ? (
              <CircleCheck size={12} aria-hidden="true" />
            ) : (
              <Download size={12} aria-hidden="true" />
            )}{' '}
            {shelf === 'watched' ? 'Watched' : 'Downloaded'}
            {archived && (
              <>
                {' '}
                ·{' '}
                <time dateTime={shelvedAt}>
                  {currentDay ? shortDateInYear(shelvedAt, currentDay) : mediumDate(shelvedAt)}
                </time>
              </>
            )}
          </span>
        )}
        {!archived && (
          <span className={`release-line ${release?.confidence || 'unknown'}`}>
            {release ? (
              <>
                <span className="release-confidence" aria-hidden="true" />
                <span className="release-timing">
                  <time className="release-date" dateTime={release.date}>
                    {shortDateInYear(release.date, currentDay)}
                  </time>
                  {release.confidence === 'rumored' ? (
                    <span className="release-status release-unconfirmed">
                      {releaseLabels.unconfirmed}
                    </span>
                  ) : (
                    <span className="release-status">
                      {release.date <= currentDay ? releaseLabels.available : releaseLabels.soon}
                    </span>
                  )}
                </span>
                <span className="release-kind">{release.platform || release.kind}</span>
              </>
            ) : theatrical ? (
              <>
                <span className="unknown-date theatrical-date">{theatrical.label}</span>
                <span className="unknown-date">
                  <span className="sr-only">Home release </span>
                  <strong>{releaseLabels.unknown}</strong>
                  {theatrical.estimate && (
                    <>
                      {' · Est '}
                      <span className="release-estimate">{theatrical.estimate}</span>
                    </>
                  )}
                </span>
              </>
            ) : (
              <span className="unknown-date">
                <strong>{releaseLabels.unknown}</strong>
              </span>
            )}
          </span>
        )}
      </div>
      <button
        className="movie-title-button"
        aria-label={`${selecting ? 'Select' : 'Open details for'} ${movie.title}`}
        aria-pressed={selecting ? selected : undefined}
        onClick={() => (selecting ? onToggle(movie.id) : onOpen(movie))}
      />
    </div>
  );
});

type CardProps = Pick<
  Props,
  | 'layout'
  | 'filter'
  | 'currentDay'
  | 'selecting'
  | 'ready'
  | 'onOpen'
  | 'onSave'
  | 'onRemove'
  | 'onToggle'
> & {
  movie: Movie;
  selected: boolean;
  saved: boolean;
  pending: boolean;
  membershipKnown: boolean;
  eager: boolean;
  priority: boolean;
};

// Primitive per-card state lets a selection change update only the affected film.
const MovieCard = memo(function MovieCard({
  movie: m,
  layout,
  filter,
  currentDay,
  selecting,
  selected,
  saved,
  pending,
  membershipKnown,
  eager,
  priority,
  ready,
  onOpen,
  onSave,
  onRemove,
  onToggle,
}: CardProps) {
  const release = releaseForView(m, filter, currentDay);
  const theatrical = release ? null : theatricalStatus(m, currentDay);
  return (
    <article data-movie-id={m.id} className={`movie-card ${selected ? 'is-selected' : ''}`}>
      <MovieCardPoster
        src={m.poster}
        title={m.title}
        sizes={
          layout === 'list'
            ? '(min-width: 56rem) 72px, 56px'
            : '(min-width: 1360px) 233.6px, (min-width: 70rem) calc((100vw - 192px) / 5), (min-width: 56rem) calc((100vw - 136px) / 4), (min-width: 40rem) calc((100vw - 112px) / 3), calc((100vw - 48px) / 2)'
        }
        eager={eager}
        priority={priority}
        selecting={selecting}
        selected={selected}
        onOpen={() => (selecting ? onToggle(m.id) : onOpen(m))}
        preview={
          <>
            <p className="film-preview-meta">
              {[
                m.year,
                m.rating,
                m.watchedAt
                  ? 'Watched'
                  : m.downloadedAt
                    ? 'Downloaded'
                    : saved
                      ? 'In Your Library'
                      : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <h3>{m.title}</h3>
            <p className="film-preview-overview">
              {m.overview?.slice(0, 320) || 'A synopsis isn’t available from our sources yet.'}
            </p>
            <div className="film-preview-release">
              <CalendarDays size={18} aria-hidden="true" />
              <div>
                <strong>
                  {release
                    ? shortDateInYear(release.date, currentDay)
                    : theatrical?.label || releaseLabels.unknown}
                </strong>
                <span>
                  {release
                    ? `${release.platform || release.kind}${release.confidence === 'rumored' ? ' · Unconfirmed' : release.date <= currentDay ? ' · Available' : ' · Coming Soon'}`
                    : theatrical
                      ? `Home release ${releaseLabels.unknown}${theatrical.estimate ? ` · Est ${theatrical.estimate}` : ''}`
                      : 'Open the film for its latest release information.'}
                </span>
              </div>
            </div>
            <p className="film-preview-footer">Release dates can change.</p>
          </>
        }
      >
        <label className="poster-checkbox" hidden={!selecting}>
          <input
            className="select-mark"
            type="checkbox"
            checked={selected}
            onChange={() => onToggle(m.id)}
            aria-label={`Select ${m.title}`}
          />
        </label>
        <button
          hidden={selecting}
          disabled={!ready}
          aria-disabled={pending || undefined}
          aria-busy={pending}
          className={`save-button ${saved ? 'is-saved' : ''}`}
          aria-label={
            pending
              ? `${saved ? 'Saving' : 'Removing'} ${m.title}…`
              : !membershipKnown
                ? `Check saved state for ${m.title}`
                : saved
                  ? `Remove ${m.title} from your library`
                  : `Save ${m.title}`
          }
          title={
            pending || !membershipKnown
              ? undefined
              : saved
                ? 'Remove from Library'
                : 'Save to Library'
          }
          onClick={() => {
            if (pending) return;
            if (!membershipKnown) return onOpen(m);
            void (saved ? onRemove(m) : onSave(m));
          }}
        >
          <MembershipIcon
            saved={saved}
            pending={pending}
            optimistic
            unknown={!membershipKnown && !pending}
          />
        </button>
      </MovieCardPoster>
      <MovieInfo
        movie={m}
        filter={filter}
        currentDay={currentDay}
        selecting={selecting}
        selected={selected}
        onOpen={onOpen}
        onToggle={onToggle}
      />
    </article>
  );
});

export const MovieCollection = memo(function MovieCollection({
  movies,
  selection,
  savedIds,
  libraryById,
  pendingIds,
  ...props
}: Props) {
  return (
    <div className={`movie-grid ${props.layout === 'list' ? 'movie-list' : ''}`}>
      {movies.map((movie, index) => (
        <MovieCard
          key={movie.id}
          {...props}
          movie={movie}
          selected={selection.has(movie.id)}
          saved={savedIds.has(movie.id)}
          pending={pendingIds.has(movie.id)}

          membershipKnown={typeof movie.saved === 'boolean' || libraryById.has(movie.id)}
          eager={index < 5}
          priority={index === 0}
        />
      ))}
    </div>
  );
});
