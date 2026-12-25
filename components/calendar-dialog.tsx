'use client';
import type { useMovieCalendar } from '../hooks/use-movie-calendar';
import type { Movie } from '../lib/model';
import type { LibraryPage } from '../lib/pagination';
import { CalendarSettings } from './calendar-settings';
import { Dialog } from './dialog';

export function CalendarDialog({
  state,
  page,
  ready,
  busy,
  currentDay,
  onOpenMovie,
}: {
  state: ReturnType<typeof useMovieCalendar>;
  page: LibraryPage;
  ready: boolean;
  busy: boolean;
  currentDay: string;
  onOpenMovie: (movie: Movie) => void;
}) {
  const close = () => state.setCalendar(false);
  return (
    <Dialog
      open={state.calendar}
      label="Your Movie Calendar"
      className="calendar-dialog"
      onClose={close}
    >
      <CalendarSettings
        state={state}
        page={page}
        ready={ready}
        busy={busy}
        currentDay={currentDay}
        onOpenMovie={(film) => {
          close();
          onOpenMovie(film);
        }}
      />
    </Dialog>
  );
}
