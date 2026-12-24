'use client';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import type { CollectionScene } from '../lib/collection-scene';
import { shelfLabel } from '../lib/library-changes';
import { releaseLabels } from '../lib/release-labels';
import { MovingTabs } from './moving-tabs';

const filmFilters = [
  ['all', 'All Films'],
  ['soon', releaseLabels.soon],
  ['available', releaseLabels.available],
  ['unknown', releaseLabels.unknown],
  ['rumored', releaseLabels.unconfirmed],
];

/** Filter and sort. The filters are tabs on wide screens and a menu on phones. */
export function CollectionToolbar({
  view,
  scene: { shelf, archived, controlsFilter, controlsSort },
  disabled,
  onFilter,
  onSort,
}: {
  view: 'library' | 'discover';
  scene: CollectionScene;
  disabled: boolean;
  onFilter: (filter: string) => void;
  onSort: (sort: string) => void;
}) {
  return (
    <div className={`toolbar ${archived ? 'archive-toolbar' : ''}`}>
      {!archived && (
        <MovingTabs className="filter-list" value={controlsFilter} label="Filter Films">
          {filmFilters.map(([id, label]) => (
            <button
              key={id}
              aria-label={label}
              disabled={disabled}
              aria-pressed={controlsFilter === id}
              className={controlsFilter === id ? 'active' : ''}
              onClick={() => onFilter(id)}
            >
              <span className="filter-label">{label}</span>
            </button>
          ))}
        </MovingTabs>
      )}
      {!archived && (
        <label className="sort-control mobile-filter">
          <span className="sr-only">Filter Films</span>
          <select
            aria-label="Filter Films"
            value={controlsFilter}
            disabled={disabled}
            onChange={(event) => onFilter(event.target.value)}
          >
            {filmFilters.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden="true" size={14} />
        </label>
      )}
      <div className="sort-layout">
        <label className="sort-control">
          <SlidersHorizontal aria-hidden="true" size={14} />
          <span className="sr-only">Sort Films</span>
          <select
            aria-label="Sort Films"
            value={controlsSort}
            disabled={disabled}
            onChange={(e) => onSort(e.target.value)}
          >
            <option value="release">Release Date</option>
            <option value="title">Title A–Z</option>
            <option value="theatrical">Theatrical Date</option>
            {view === 'library' && (
              <option value="added">
                {shelf === 'watchlist' ? 'Recently Added' : `Recently ${shelfLabel(shelf)}`}
              </option>
            )}
          </select>
          <ChevronDown aria-hidden="true" size={14} />
        </label>
      </div>
    </div>
  );
}
