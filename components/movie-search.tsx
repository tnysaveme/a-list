'use client';
import { LoaderCircle, X } from 'lucide-react';
import type { useFilmSearch } from '../hooks/use-film-search';
import type { Movie } from '../lib/model';
import { searchReleaseSummary } from '../lib/search-results';
import { FilmPoster } from './film-poster';
import { MembershipIcon } from './membership-icon';

export function MovieSearch({
  search,
  onClose,
  searchResults,
  savedState,
  pendingIds,
  ready,
  onSelect,
  onToggleSaved,
  lastChanged,
  resultsId,
  activeIndex,
  onSaveButton,
  onActiveIndex,
  currentDay,
  saveShortcut,
}: {
  search: ReturnType<typeof useFilmSearch>;
  onClose: () => void;
  searchResults: Movie[];
  /** Undefined until the film's saved state is known. */
  savedState: (movie: Movie) => boolean | undefined;
  pendingIds: Set<string>;
  ready: boolean;
  onSelect: (movie: Movie) => void;
  onToggleSaved: (movie: Movie) => void;
  lastChanged?: string;
  resultsId: string;
  activeIndex: number;
  onSaveButton: boolean;
  onActiveIndex: (index: number) => void;
  currentDay: string;
  saveShortcut: string;
}) {
  const { query, searchBusy, searchError } = search;
  const changed = searchResults.find((movie) => movie.id === lastChanged);
  return (
    <>
      <div className="search-result-heading">
        <span>
          {query.trim().length >= 2
            ? 'Matching films'
            : searchResults.length
              ? 'Explore films'
              : 'Find a film'}
        </span>
        <span role="status" className="search-status">
          {searchBusy ? (
            <>
              <LoaderCircle aria-hidden="true" className="spin" size={14} /> Searching…
            </>
          ) : (
            (searchResults.length > 0 || query.trim().length >= 2) &&
            `${searchResults.length} ${searchResults.length === 1 ? 'film' : 'films'}`
          )}
        </span>
        <button
          className="search-mobile-action"
          aria-label={query ? 'Clear search' : 'Close search'}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            if (query) {
              search.changeQuery('');
              onActiveIndex(-1);
              search.searchRef.current?.focus({ preventScroll: true });
            } else onClose();
          }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {searchError && (
        <p className="search-error" role="status">
          {searchError}{' '}
          {searchResults.length
            ? 'Showing available catalogue matches.'
            : 'No catalogue matches are available for this title.'}
          <button className="text-link" onClick={search.retrySearch} disabled={searchBusy}>
            Try Again
          </button>
        </p>
      )}
      {/* Removals and failures announce themselves through their message. */}
      <span role="status" className="sr-only">
        {changed &&
          !pendingIds.has(changed.id) &&
          savedState(changed) &&
          `${changed.title} saved to your library`}
      </span>
      <div
        className="search-results"
        id={resultsId}
        role="grid"
        aria-label="Film results"
        aria-busy={searchBusy}
      >
        {searchResults.map((movie, index) => {
          const saved = savedState(movie),
            pending = pendingIds.has(movie.id),
            unknown = saved === undefined,
            active = activeIndex === index,
            id = `${resultsId}-${movie.id}`;
          return (
            <div
              data-search-result
              data-active={active}
              id={id}
              role="row"
              aria-busy={pending || undefined}
              key={movie.id}
              className="search-result"
              onPointerMove={() => {
                if (!active || onSaveButton) onActiveIndex(index);
              }}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => onSelect(movie)}
            >
              <div
                id={`${id}-film`}
                role="gridcell"
                aria-selected={active && !onSaveButton}
                className="search-result-film"
              >
                <FilmPoster src={movie.poster} width={36} height={54} sizes="40px" alt="" />
                <span>
                  <strong>{movie.title}</strong>
                  <small>
                    {movie.year && `${movie.year} · `}
                    {searchReleaseSummary(movie, currentDay)}
                  </small>
                  {saved && (
                    <span className="sr-only">
                      {pending
                        ? 'Saving to your library'
                        : movie.watchedAt
                          ? 'Watched · saved to your library'
                          : movie.downloadedAt
                            ? 'Downloaded · saved to your library'
                            : 'Saved to your library'}
                    </span>
                  )}
                </span>
              </div>
              <div
                role="gridcell"
                aria-selected={active && onSaveButton}
                className="search-result-save"
                // A near miss must not open the film.
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  id={`${id}-save`}
                  className="search-save"
                  tabIndex={-1}
                  disabled={!ready}
                  data-active={active && onSaveButton}
                  aria-disabled={pending || undefined}
                  aria-busy={pending}
                  aria-label={
                    pending
                      ? `${saved ? 'Saving' : 'Removing'} ${movie.title}…`
                      : unknown
                        ? `Check saved state for ${movie.title}`
                        : saved
                          ? `Remove ${movie.title} from your library`
                          : `Save ${movie.title}`
                  }
                  title={
                    pending || unknown
                      ? undefined
                      : saved
                        ? 'Remove from Library'
                        : 'Save to Library'
                  }
                  onClick={() => onToggleSaved(movie)}
                >
                  <MembershipIcon saved={!!saved} pending={pending} optimistic unknown={unknown} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {!searchResults.length && (
        <p className="search-empty">
          {searchBusy
            ? 'Searching the catalogue…'
            : query.trim().length < 2
              ? 'Type at least two letters to find a film.'
              : 'No films found. Try a shorter title or different spelling.'}
        </p>
      )}
      <div className="search-foot" aria-hidden="true">
        <span>↑ ↓ Navigate</span>
        <span>↵ Open</span>
        <span>{saveShortcut} Save</span>
        <span>esc Close</span>
      </div>
    </>
  );
}
