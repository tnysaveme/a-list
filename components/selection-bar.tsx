'use client';
import { CheckCheck, CircleCheck, Download, RotateCcw, Trash2, X } from 'lucide-react';
import type { SelectionStore } from '../hooks/use-selection';
import type { Shelf, ShelfChange } from '../lib/library-shelf';
import type { Movie } from '../lib/model';
import { FeedbackSurface } from './feedback-surface';

/** Ticks every film on screen. */
export function SelectAll({
  movies,
  selection: { selection, replace },
}: {
  movies: Movie[];
  selection: SelectionStore;
}) {
  return (
    <label className="select-all">
      <input
        className="select-mark"
        type="checkbox"
        checked={movies.length > 0 && movies.every((m) => selection.has(m.id))}
        onChange={(e) => replace(e.target.checked ? movies.map((m) => m.id) : [])}
      />
      {movies.length === 1 ? 'Select this film' : `Select these ${movies.length} films`}{' '}
      <span>{selection.size} selected</span>
    </label>
  );
}

/** What can be done with the ticked films. */
export function SelectionBar({
  selection: { selection, selecting, clear },
  shelf,
  disabled,
  onShelf,
  onRemove,
}: {
  selection: SelectionStore;
  shelf: Shelf;
  disabled: boolean;
  onShelf: (change: ShelfChange) => void;
  onRemove: (ids: string[]) => void;
}) {
  return (
    <FeedbackSurface open={selecting && selection.size > 0} className="batch-bar">
      <span>
        <CheckCheck aria-hidden="true" size={18} />
        <strong>{selection.size}</strong>
        <span className="batch-count-label"> selected</span>
      </span>
      {shelf !== 'watched' && (
        <button
          disabled={disabled}
          onClick={() => onShelf({ mark: 'downloaded', on: shelf !== 'downloaded' })}
        >
          {shelf === 'downloaded' ? (
            <RotateCcw aria-hidden="true" size={16} />
          ) : (
            <Download aria-hidden="true" size={16} />
          )}
          <span>
            <span className="batch-verb">{shelf === 'downloaded' ? 'Move to ' : 'Mark '}</span>
            {shelf === 'downloaded' ? 'To Watch' : 'Downloaded'}
          </span>
        </button>
      )}
      <button
        disabled={disabled}
        onClick={() => onShelf({ mark: 'watched', on: shelf !== 'watched' })}
      >
        {shelf === 'watched' ? (
          <RotateCcw aria-hidden="true" size={16} />
        ) : (
          <CircleCheck aria-hidden="true" size={16} />
        )}
        <span>
          <span className="batch-verb">Mark </span>
          {shelf === 'watched' ? 'Unwatched' : 'Watched'}
        </span>
      </button>
      <button disabled={disabled} onClick={() => onRemove([...selection])}>
        <Trash2 aria-hidden="true" size={16} />
        <span>Remove</span>
      </button>
      <button className="icon-button" aria-label="Clear selection" onClick={clear}>
        <X aria-hidden="true" size={18} />
      </button>
    </FeedbackSurface>
  );
}
