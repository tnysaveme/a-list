import { ArrowUpRight } from 'lucide-react';
import { catalogueFreshness } from '../lib/catalogue-fallback';
import type { CataloguePage } from '../lib/catalogue-view';
import { releaseLabels } from '../lib/release-labels';
import { Wordmark } from './wordmark';

/** What the wording on the cards means. */
export function DateLegend({ onAbout }: { onAbout: () => void }) {
  return (
    <aside className="legend">
      <p>
        <strong>A Note on the Dates</strong> Dates come from a source’s listing unless they say{' '}
        {releaseLabels.unconfirmed}. {releaseLabels.unknown} means no home release date yet.
      </p>
      <button className="text-link" onClick={onAbout}>
        How A-List Works <ArrowUpRight aria-hidden="true" size={14} />
      </button>
    </aside>
  );
}

/** Discover also says how fresh its list is. */
export function SiteFooter({ cataloguePage }: { cataloguePage: CataloguePage | null }) {
  return (
    <footer className="site-footer">
      <Wordmark className="footer-brand" />
      <p>Cinema at home</p>
      {cataloguePage && (
        <span>
          {catalogueFreshness(cataloguePage)}{' '}
          <span className={`source-dot ${cataloguePage.stale ? 'stale' : ''}`} />
        </span>
      )}
    </footer>
  );
}
