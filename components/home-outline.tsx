'use client';
import type { ReactNode } from 'react';
import type { CollectionLayout } from '../hooks/use-collection-view';
import { initialQuery } from '../lib/collection-query';
import { collectionScene } from '../lib/collection-scene';
import type { LibraryPage } from '../lib/pagination';
import { AppHeader } from './app-header';
import { CollectionHeading } from './collection-heading';
import { CollectionSkeleton } from './collection-skeleton';
import { CollectionToolbar } from './collection-toolbar';
import { SectionTabs, SectionTitle, ShelfTabs } from './collection-tabs';

const nothing = () => {};
const none: never[] = [];
const noIds = new Set<string>();

/** The main screen as it opens, with placeholders for the films. Shown while it loads again. */
export function HomeOutline({
  page,
  layout,
  summaries,
}: {
  page: LibraryPage;
  layout: CollectionLayout;
  /** Date changes and This Week, as they last looked. */
  summaries: ReactNode;
}) {
  // An empty library opens on Discover.
  const view = page.total ? 'library' : 'discover';
  const inLibrary = view === 'library';
  const scene = collectionScene({
    view,
    requested: initialQuery,
    displayed: initialQuery,
    page,
    pageBusy: false,
  });
  return (
    <div className="home-outline">
      <div inert>
        <AppHeader
          navigation={<SectionTabs view={view} total={page.total} onChange={nothing} />}
          ready
          onHome={nothing}
          catalogue={none}
          savedIds={noIds}
          membership={{}}
          pendingIds={noIds}
          onSelectMovie={nothing}
          onSave={nothing}
          onRemove={nothing}
          onCalendar={nothing}
          onAccount={nothing}
          onAbout={nothing}
        />
        <div className="main-content">
          <SectionTitle view={view} />
          <div className="section-content">
            {inLibrary && <ShelfTabs scene={scene} ready onChange={nothing} />}
            {inLibrary && summaries}
            <section className="collection" data-view={view}>
              {inLibrary && (
                <CollectionHeading
                  view={view}
                  scene={scene}
                  total={scene.shelfTotals.watchlist}
                  updating={false}
                  layout={layout}
                  onLayout={nothing}
                  selecting={false}
                  selectable
                  onSelecting={nothing}
                />
              )}
              <CollectionToolbar
                view={view}
                scene={scene}
                disabled={false}
                onFilter={nothing}
                onSort={nothing}
              />
              <CollectionSkeleton layout={layout} label="" />
            </section>
          </div>
        </div>
      </div>
      <p className="sr-only" role="status">
        {inLibrary ? 'Opening your library…' : 'Opening Discover…'}
      </p>
    </div>
  );
}
