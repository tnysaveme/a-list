import type { Shelf, ShelfChange, ShelfDates, ShelfMark } from './library-shelf';
import type { Movie } from './model';

/** Where films were listed, so Undo can put them straight back. */
export type ListPlace = { scene: string; order: string[] };
export type NoticeUndo = { films: Movie[]; place: ListPlace } & (
  { action: 'remove' } | { action: 'shelf'; change: ShelfChange }
);
export type Notify = (message: string, error?: boolean, undo?: NoticeUndo) => void;
export type SaveFailure = { id: string; message: string };
export type Shelving = {
  mark: ShelfMark;
  /** Set when the change came from one film's details. */
  id: string | null;
  /** The dates these films will have once the change is confirmed. */
  dates: Record<string, ShelfDates>;
};
/** Poster and search taps awaiting confirmation, with the saved state each one asked for. */
export type CardChange = { film: Movie; saved: boolean };
/** Films that Undo is bringing back to the displayed list. */
export type Returning = { films: Movie[]; order: string[] };

export const shelves: { id: Shelf; label: string; heading: string }[] = [
  { id: 'watchlist', label: 'To Watch', heading: 'Saved Films' },
  { id: 'downloaded', label: 'Downloaded', heading: 'Downloaded' },
  { id: 'watched', label: 'Watched', heading: 'Watched Films' },
];
export const shelfLabel = (id: Shelf) => shelves.find((shelf) => shelf.id === id)!.label;
export const originalDates = (films: Movie[]): Record<string, ShelfDates> =>
  Object.fromEntries(
    films.map((film) => [
      film.id,
      { watchedAt: film.watchedAt || null, downloadedAt: film.downloadedAt || null },
    ]),
  );
