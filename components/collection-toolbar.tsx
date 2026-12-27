'use client';
import { SlidersHorizontal } from 'lucide-react';
import type { CollectionScene } from '../lib/collection-scene';
import { shelfLabel } from '../lib/library-changes';
import { releaseLabels } from '../lib/release-labels';
import { ChoiceControl } from './choice-control';
import type { Choice } from './choice-menu';
import { MovingTabs } from './moving-tabs';

const filmFilters: Choice[] = [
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
  const sorts: Choice[] = [
    ['release', 'Release Date'],
    ['title', 'Title A–Z'],
    ['theatrical', 'Theatrical Date'],
  ];
  if (view === 'library')
    sorts.push([
      'added',
      shelf === 'watchlist' ? 'Recently Added' : `Recently ${shelfLabel(shelf)}`,
    ]);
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
        <ChoiceControl
          className="mobile-filter"
          label="Filter Films"
          choices={filmFilters}
          value={controlsFilter}
          disabled={disabled}
          onChange={onFilter}
        />
      )}
      <div className="sort-layout">
        <ChoiceControl
          label="Sort Films"
          choices={sorts}
          value={controlsSort}
          disabled={disabled}
          icon={<SlidersHorizontal aria-hidden="true" size={14} />}
          align="end"
          onChange={onSort}
        />
      </div>
    </div>
  );
}
