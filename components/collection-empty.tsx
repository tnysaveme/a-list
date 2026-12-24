import { ArrowRight } from 'lucide-react';
import type { CollectionScene } from '../lib/collection-scene';
import { shelfLabel } from '../lib/library-changes';
import type { Shelf } from '../lib/library-shelf';

/** Says why a list is empty and offers the next step. */
export function CollectionEmpty({
  view,
  scene: { shelf, archived, nothingToWatch, controlsFilter, shelfTotals },
  total,
  onShelf,
  onFilter,
}: {
  view: 'library' | 'discover';
  scene: CollectionScene;
  /** Every saved film, whatever its shelf. */
  total: number;
  onShelf: (shelf: Shelf) => void;
  onFilter: (filter: string) => void;
}) {
  return (
    <div className="empty-state">
      <h3>
        {archived
          ? `No ${shelfLabel(shelf)} Films Yet`
          : nothingToWatch
            ? 'No Films to Watch'
            : controlsFilter !== 'all' || total || view === 'discover'
              ? 'No Films Match This Filter'
              : 'A good film is worth keeping.'}
      </h3>
      <p>
        {shelf === 'watched'
          ? 'Mark a saved film as watched to keep it here.'
          : shelf === 'downloaded'
            ? 'Mark a saved film as downloaded to keep it here, without calendar reminders.'
            : nothingToWatch
              ? shelfTotals.downloaded
                ? 'Every film in your library is downloaded or watched. Pick one to play or find something new.'
                : 'You’ve watched every film in your library. Find something new or revisit Watched.'
              : controlsFilter !== 'all'
                ? view === 'discover'
                  ? 'Try another filter to explore more films.'
                  : 'Try another filter to see more of your films.'
                : view === 'discover'
                  ? 'Search by title to find a film.'
                  : 'Find a film, save it here, and we’ll follow its journey home.'}
      </p>
      <button
        className="button primary"
        onClick={() =>
          archived
            ? onShelf('watchlist')
            : nothingToWatch
              ? onShelf(shelfTotals.downloaded ? 'downloaded' : 'watched')
              : controlsFilter !== 'all'
                ? onFilter('all')
                : document.querySelector<HTMLInputElement>('#film-search')?.focus()
        }
      >
        {archived
          ? 'Browse To Watch'
          : nothingToWatch
            ? `Browse ${shelfTotals.downloaded ? 'Downloaded' : 'Watched'}`
            : controlsFilter !== 'all'
              ? 'Show All Films'
              : view === 'library' && !total
                ? 'Find Your First Film'
                : 'Find a Film'}
        <ArrowRight aria-hidden="true" size={16} />
      </button>
    </div>
  );
}
