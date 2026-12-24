import { ArrowUpRight } from 'lucide-react';
import { catalogueFreshness } from '../lib/catalogue-fallback';
import type { CataloguePage } from '../lib/catalogue-view';
import { releaseLabels } from '../lib/release-labels';
import { Wordmark } from './wordmark';

/** What the date markers mean. */
export function DateLegend({ onAbout }: { onAbout: () => void }) {
  return (
    <aside className="legend">
      <div>
        <span className="legend-title">A Note on the Dates</span>
        <span className="status listed">
          <span /> Listed by a source
        </span>
        <span className="status rumored">
          <span /> {releaseLabels.unconfirmed}
        </span>
        <span className="status unknown">
          <span /> {releaseLabels.unknown}
        </span>
      </div>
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
