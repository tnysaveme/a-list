'use client';
import { CheckCheck, Grid2X2, List, X } from 'lucide-react';
import type { CollectionLayout } from '../hooks/use-collection-view';
import type { CollectionScene } from '../lib/collection-scene';
import { shelfLabel, shelves } from '../lib/library-changes';
import { Spinner } from './spinner';

/** The list's name and count, with Select and the grid or list switch. */
export function CollectionHeading({
  view,
  scene: { shelf, requestedShelf, archived, changingShelf },
  total,
  updating,
  layout,
  onLayout,
  selecting,
  selectable,
  onSelecting,
}: {
  view: 'library' | 'discover';
  scene: CollectionScene;
  total: number;
  updating: boolean;
  layout: CollectionLayout;
  onLayout: (layout: CollectionLayout) => void;
  selecting: boolean;
  selectable: boolean;
  onSelecting: (selecting: boolean) => void;
}) {
  return (
    <div className="section-heading">
      <div className="collection-identity">
        <h2 id="collection-heading" tabIndex={-1}>
          {view === 'library' ? shelves.find(({ id }) => id === shelf)!.heading : 'All Films'}
          <span className="heading-count" data-updating={updating && !changingShelf}>
            <span>{total}</span>
            {/* A shelf that is opening has its own spinner, on its tab. */}
            <Spinner className="collection-pending-icon" />
          </span>
        </h2>
        {!archived && <span className="collection-market">US release dates</span>}
      </div>
      <span className="collection-status sr-only" role="status">
        {updating
          ? changingShelf
            ? `Opening ${shelfLabel(requestedShelf)}…`
            : 'Updating films…'
          : ''}
      </span>
      <div className="collection-actions">
        {view === 'library' && (
          <button
            className={`button subtle selection-button ${selecting ? 'selected' : ''}`}
            aria-label={selecting ? 'Cancel Selection' : 'Select Films'}
            title={selecting ? 'Cancel Selection' : 'Select Films'}
            disabled={!selectable}
            onClick={() => onSelecting(!selecting)}
          >
            {selecting ? (
              <X aria-hidden="true" size={16} />
            ) : (
              <CheckCheck aria-hidden="true" size={16} />
            )}
            <span>{selecting ? 'Cancel' : 'Select'}</span>
          </button>
        )}
        <div className="layout-toggle">
          <button
            aria-label="Grid View"
            aria-pressed={layout === 'grid'}
            onClick={() => onLayout('grid')}
          >
            <Grid2X2 aria-hidden="true" size={16} />
          </button>
          <button
            aria-label="List View"
            aria-pressed={layout === 'list'}
            onClick={() => onLayout('list')}
          >
            <List aria-hidden="true" size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
