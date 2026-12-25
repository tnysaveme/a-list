import { getImageProps } from 'next/image';
import type { CollectionLayout } from '../hooks/use-collection-view';
import type { Movie } from './model';
import { optimizablePoster } from './poster';

/** The width a card gives its artwork. A preloaded poster must match it to be used again. */
export const posterSizes = (layout: string) =>
  layout === 'list'
    ? '(min-width: 56rem) 72px, 56px'
    : '(min-width: 1360px) 233.6px, (min-width: 70rem) calc((100vw - 192px) / 5), (min-width: 56rem) calc((100vw - 136px) / 4), (min-width: 40rem) calc((100vw - 112px) / 3), calc((100vw - 48px) / 2)';

/** Fetches the first posters of a list that is about to be opened, behind everything else. */
export function preloadPosters(movies: Movie[], layout: CollectionLayout, count = 6) {
  for (const { poster } of movies.slice(0, count)) {
    if (!poster) continue;
    const { props } = getImageProps({
      src: poster,
      alt: '',
      width: 300,
      height: 450,
      sizes: posterSizes(layout),
      unoptimized: !optimizablePoster(poster),
    });
    const image = new Image();
    image.fetchPriority = 'low';
    if (props.sizes) image.sizes = props.sizes;
    if (props.srcSet) image.srcset = props.srcSet;
    image.src = props.src;
  }
}
