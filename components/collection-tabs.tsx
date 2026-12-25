'use client';
import { Bookmark, Film } from 'lucide-react';
import type { CollectionScene } from '../lib/collection-scene';
import { shelves } from '../lib/library-changes';
import type { Shelf } from '../lib/library-shelf';
import { MovingTabs } from './moving-tabs';
import { Spinner } from './spinner';

type Section = 'library' | 'discover';

/** The page title. */
export function SectionTitle({ view }: { view: Section }) {
  return (
    <section className="intro">
      <h1>{view === 'library' ? 'Your Library' : 'Discover'}</h1>
      <p className="intro-copy">
        {view === 'library'
          ? 'The films you’ve saved, all in one place.'
          : 'Find your next watch. We’ll follow the release dates.'}
      </p>
    </section>
  );
}

/** The switch between My Library and Discover: in the top bar, or floating at the thumb on phones. */
export function SectionTabs({
  view,
  total,
  onChange,
}: {
  view: Section;
  total: number;
  onChange: (view: Section) => void;
}) {
  return (
    <nav className="main-nav" aria-label="Your collection">
      <MovingTabs className="nav-tabs" value={view}>
        <button
          className={view === 'library' ? 'active' : ''}
          aria-pressed={view === 'library'}
          onClick={() => onChange('library')}
        >
          <Bookmark aria-hidden="true" size={16} /> My Library{' '}
          <span className="count">{total}</span>
        </button>
        <button
          className={view === 'discover' ? 'active' : ''}
          aria-pressed={view === 'discover'}
          onClick={() => onChange('discover')}
        >
          <Film aria-hidden="true" size={16} /> Discover
        </button>
      </MovingTabs>
    </nav>
  );
}

/** To Watch, Downloaded and Watched. */
export function ShelfTabs({
  scene: { requestedShelf, changingShelf, shelfTotals },
  ready,
  onChange,
}: {
  scene: CollectionScene;
  ready: boolean;
  onChange: (shelf: Shelf) => void;
}) {
  return (
    <MovingTabs className="library-sections" value={requestedShelf} label="Library Sections">
      {shelves.map(({ id, label }) => (
        <button
          key={id}
          className={requestedShelf === id ? 'active' : ''}
          aria-pressed={requestedShelf === id}
          aria-busy={changingShelf && requestedShelf === id}
          disabled={!ready}
          onClick={() => onChange(id)}
        >
          {label}{' '}
          <span className="count" aria-hidden="true">
            <span>{shelfTotals[id]}</span>
            {changingShelf && requestedShelf === id && (
              <Spinner className="shelf-pending-icon" size={14} />
            )}
          </span>
        </button>
      ))}
    </MovingTabs>
  );
}
