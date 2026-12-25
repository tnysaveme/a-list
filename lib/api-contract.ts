import type { ReleaseHistoryEntry } from './release-history';
import type { Movie } from './model';
import type { CataloguePage } from './catalogue-view';
import type { LibraryPage } from './pagination';
import type { LibraryState } from './library-shelf';
export type LibraryInit = LibraryPage & {
  feedPath: string;
  feedPublic: boolean;
  includeRumors: boolean;
};
export type MovieResponse = { movie: Movie };
export type GetPath =
  | 'revision'
  | `movie/${string}/history`
  | `movie/${string}`
  | `library${'' | `?${string}`}`
  | `catalogue${'' | `?${string}`}`
  | `search?${string}`
  | `search/stored?${string}`
  | `library/membership?${string}`;
export type GetResponse<P extends GetPath> = P extends 'revision'
  ? {
      /** Discover; tabs opened before library revisions existed read only this. */ revision: string;
      library: string;
    }
  : P extends `movie/${string}/history`
    ? { entries: ReleaseHistoryEntry[] }
    : P extends `movie/${string}`
      ? MovieResponse
      : P extends `catalogue${string}`
        ? CataloguePage
        : P extends `library/membership?${string}`
          ? LibraryState
          : P extends `search${'' | '/stored'}?${string}`
            ? { movies: Movie[] }
            : LibraryPage;
export type PostRequests = {
  init: Record<string, never>;
  library: {
    action: 'add' | 'remove' | 'track' | 'watch' | 'unwatch' | 'download' | 'undownload';
    ids: string[];
    watchedAt?: Record<string, string | null>;
    downloadedAt?: Record<string, string | null>;
  };
  settings: { includeRumors: boolean };
  'date-changes': { through: string };
  'account/reset-calendar': { confirmation: 'RESET' };
  'account/delete': { confirmation: 'DELETE' };
};
export type PostResponses = {
  init: LibraryInit;
  library: { ok: true } & Partial<LibraryState>;
  settings: { ok: true };
  'date-changes': { ok: true };
  'account/reset-calendar': { feedPath: string };
  'account/delete': { deleted: true };
};
