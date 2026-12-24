import type { CollectionQuery } from './collection-query';
import { shelfForFilter, type Shelf } from './library-shelf';
import type { LibraryPage } from './pagination';

/** What the page shows while a requested list may still be loading behind the displayed one. */
export function collectionScene({
  view,
  requested: { filter, sort },
  displayed,
  page,
  pageBusy,
}: {
  view: 'library' | 'discover';
  requested: Required<Pick<CollectionQuery, 'filter' | 'sort'>>;
  /** The library list on screen. */
  displayed: Required<Pick<CollectionQuery, 'filter' | 'sort'>>;
  page: LibraryPage;
  pageBusy: boolean;
}) {
  const requestedShelf = shelfForFilter(filter);
  const shelf = view === 'library' ? shelfForFilter(displayed.filter) : 'watchlist';
  // Downloaded and Watched are out of the release calendar, so they show no release tools.
  const archived = shelf !== 'watchlist';
  const changingShelf = view === 'library' && requestedShelf !== shelf && pageBusy;
  const shelfTotals: Record<Shelf, number> = {
    watchlist: Math.max(0, page.total - (page.watchedTotal || 0) - (page.downloadedTotal || 0)),
    downloaded: page.downloadedTotal || 0,
    watched: page.watchedTotal || 0,
  };
  const controlsFilter = changingShelf ? displayed.filter : filter;
  const controlsSort = changingShelf ? displayed.sort : sort;
  const nothingToWatch =
    view === 'library' &&
    !archived &&
    controlsFilter === 'all' &&
    page.total > 0 &&
    shelfTotals.watchlist === 0;
  return {
    requestedShelf,
    shelf,
    archived,
    changingShelf,
    shelfTotals,
    controlsFilter,
    controlsSort,
    nothingToWatch,
  };
}
export type CollectionScene = ReturnType<typeof collectionScene>;
