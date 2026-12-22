'use client';
import { memo, useEffect, useRef } from 'react';
import { MembershipIcon } from './membership-icon';
import { CalendarDays, CircleCheck, Download } from 'lucide-react';
import type { Movie } from '../lib/model';
import { releaseForView } from '../lib/catalogue-view';
import { releaseLabels } from '../lib/release-labels';
import { MovieCardPoster } from './movie-card-poster';
import { mediumDate, shortDateInYear } from '../lib/date-format';
import { shelfForFilter, shelfOf } from '../lib/library-shelf';

type Props = {
  movies: Movie[];
  layout: string;
  filter: string;
  currentDay: string;
  selecting: boolean;
  selection: Set<string>;
  savedIds: Set<string>;
  libraryById: Map<string, Movie>;
  pendingIds: Set<string>;
  pendingAction?: 'add' | 'remove' | null;
  busy: boolean;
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
            ) : (
              <span className="unknown-date">{releaseLabels.unknown}</span>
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
  | 'busy'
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
  saving: boolean;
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
  saving,
  membershipKnown,
  eager,
  priority,
  busy,
  ready,
  onOpen,
  onSave,
  onRemove,
  onToggle,
}: CardProps) {
  const release = releaseForView(m, filter, currentDay);
  const saveButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const unavailable = busy || !ready;
  useEffect(() => {
    // Browsers drop focus from a disabled button; return it so add and remove can be repeated.
    if (unavailable || !restoreFocus.current) return;
    restoreFocus.current = false;
    if (document.activeElement === document.body)
      saveButton.current?.focus({ preventScroll: true });
  }, [unavailable]);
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
                  {release ? shortDateInYear(release.date, currentDay) : releaseLabels.unknown}
                </strong>
                <span>
                  {release
                    ? `${release.platform || release.kind}${release.confidence === 'rumored' ? ' · Unconfirmed' : release.date <= currentDay ? ' · Available' : ' · Coming Soon'}`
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
            type="checkbox"
            checked={selected}
            onChange={() => onToggle(m.id)}
            aria-label={`Select ${m.title}`}
          />
        </label>
        <button
          ref={saveButton}
          hidden={selecting}
          disabled={unavailable}
          aria-busy={pending}
          className={`save-button ${saved ? 'is-saved' : ''}`}
          aria-label={
            pending
              ? `${saving ? 'Saving' : 'Removing'} ${m.title}…`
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
            if (!membershipKnown) return onOpen(m);
            restoreFocus.current = true;
            void (saved ? onRemove(m) : onSave(m));
          }}
        >
          <MembershipIcon
            saved={saved}
            pending={pending}
            optimistic={saving}
            unknown={!membershipKnown && !saving}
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
  pendingAction,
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
          saving={pendingAction === 'add' && pendingIds.has(movie.id)}
          membershipKnown={typeof movie.saved === 'boolean' || libraryById.has(movie.id)}
          eager={index < 5}
          priority={index === 0}
        />
      ))}
    </div>
  );
});
