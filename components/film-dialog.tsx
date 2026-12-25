'use client';
import { useLayoutEffect, useSyncExternalStore } from 'react';
import type { LibraryChanges } from '../hooks/use-library-changes';
import type { useMovieDetails } from '../hooks/use-movie-details';
import { flyPoster } from '../lib/poster-flight';
import { phoneLayout, serverPhoneLayout, subscribePhoneLayout } from '../lib/phone-layout';
import { Dialog } from './dialog';
import { MovieActions, MovieDetails } from './movie-details';

/** One film's details. On phones its actions sit in the dialog's footer. */
export function FilmDialog({
  details: { movie, setMovie, busy: detailBusy, error: detailError },
  changes: { optimistic, busy, saveFailure, changeShelf, save, remove, restoreRemovalFocus },
  ready,
  currentDay,
}: {
  details: ReturnType<typeof useMovieDetails>;
  changes: LibraryChanges;
  ready: boolean;
  currentDay: string;
}) {
  const phone = useSyncExternalStore(subscribePhoneLayout, phoneLayout, serverPhoneLayout);
  const { savedIds, shelving } = optimistic;
  const movieId = movie?.id;
  // Runs after the dialog's own effect, once it is open and can be measured.
  useLayoutEffect(() => {
    if (movieId) return flyPoster(document.querySelector<HTMLDialogElement>('.movie-dialog[open]'));
  }, [movieId]);
  return (
    <Dialog
      open={!!movie}
      label={movie ? `${movie.title} details` : 'Film details'}
      className="movie-dialog"
      swipeToClose
      mobileActions={
        phone &&
        movie && (
          <MovieActions
            compact
            movie={optimistic.movie || movie}
            saved={savedIds.has(movie.id)}
            ready={ready}
            busy={busy}
            pending={optimistic.pendingIds.has(movie.id)}
            saving={optimistic.pendingIds.has(movie.id) && savedIds.has(movie.id)}
            shelving={shelving?.id === movie.id}
            onShelf={(change) => void changeShelf([movie], change)}
            onSave={() => void save(movie)}
            onRemove={() => void remove([movie.id])}
          />
        )
      }
      onAfterClose={restoreRemovalFocus}
      onClose={() => setMovie(null)}
    >
      {movie && (
        <MovieDetails
          key={movie.id}
          actionsInFooter={phone}
          movie={optimistic.movie || movie}
          currentDay={currentDay}
          saved={savedIds.has(movie.id)}
          ready={ready}
          busy={busy}
          pending={optimistic.pendingIds.has(movie.id)}
          saving={optimistic.pendingIds.has(movie.id) && savedIds.has(movie.id)}
          shelving={shelving?.id === movie.id}
          onShelf={(change) => void changeShelf([movie], change)}
          loading={detailBusy}
          error={saveFailure?.id === movie.id ? saveFailure.message : detailError}
          onSave={() => void save(movie)}
          onRemove={() => void remove([movie.id])}
          onClose={() => setMovie(null)}
        />
      )}
    </Dialog>
  );
}
