'use client';
import { flushSync } from 'react-dom';
import { captureContent, clearContentGhosts, fadeContent, placeContent } from './content-ghosts';
import { durationMilliseconds } from './motion-duration';

type Kind = 'forward' | 'back' | 'results' | 'shelf';
/**
 * How a list comes into view. `switch` replaces the list on screen, so it always blends. `arrive`
 * comes with a section change, which has its own motion, so only a late list blends in.
 */
export type Arrival = 'none' | 'switch' | 'arrive';
let input: 'pointer' | 'keyboard' = 'keyboard';
let pressed: Element | null = null;
let active: { kind: Kind; version: number } | null = null;
let contentVersion = 0;
const layoutAnimations = new Set<Animation>();
const contentAnimations = new Set<Animation>();
let layoutVersion = 0;
let layoutGrid: HTMLElement | null = null;

function stopLayoutMotion() {
  layoutVersion++;
  for (const animation of layoutAnimations) animation.cancel();
  layoutAnimations.clear();
  if (layoutGrid) delete layoutGrid.dataset.layoutAnimating;
  layoutGrid = null;
}

function stopContentMotion() {
  contentVersion++;
  active = null;
  if (typeof document !== 'undefined') delete document.documentElement.dataset.contentMotion;
  for (const animation of contentAnimations) animation.cancel();
  contentAnimations.clear();
}

/** What the pointer last pressed. A key press clears it. */
export function lastPointerTarget() {
  return pressed;
}

export function pointerMotionAllowed() {
  return input === 'pointer';
}

export function installMotionInput() {
  input = 'keyboard';
  document.documentElement.dataset.motionInput = input;
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const stop = () => {
    stopLayoutMotion();
    stopContentMotion();
    clearContentGhosts();
  };
  const pointer = (event: PointerEvent) => {
    input = 'pointer';
    pressed = event.target instanceof Element ? event.target : null;
    if (document.documentElement.dataset.motionInput !== input)
      document.documentElement.dataset.motionInput = input;
  };
  const keyboard = () => {
    input = 'keyboard';
    pressed = null;
    if (document.documentElement.dataset.motionInput !== input)
      document.documentElement.dataset.motionInput = input;
    stop();
  };
  preference.addEventListener('change', stop);
  document.addEventListener('pointerdown', pointer, true);
  document.addEventListener('keydown', keyboard, true);
  return () => {
    document.removeEventListener('pointerdown', pointer, true);
    document.removeEventListener('keydown', keyboard, true);
    preference.removeEventListener('change', stop);
    stop();
  };
}

export function spatialMotionAllowed() {
  return input === 'pointer' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function timing(token: string, fallback: number) {
  return durationMilliseconds(
    getComputedStyle(document.documentElement).getPropertyValue(token),
    fallback,
  );
}
function easing() {
  return (
    getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim() ||
    'cubic-bezier(0.22, 1, 0.36, 1)'
  );
}
function animate(
  element: HTMLElement,
  frames: Keyframe[],
  duration: number,
  registry?: Set<Animation>,
  curve = easing(),
) {
  const animation = element.animate(frames, { duration, easing: curve });
  registry?.add(animation);
  void animation.finished.then(
    () => registry?.delete(animation),
    () => registry?.delete(animation),
  );
  return animation;
}

/**
 * Blends the content on screen into what `update` puts there. The arriving content is live
 * throughout, so image decoding and late data stay visible; a copy of the old content fades over
 * it. `settle` runs once the new content is laid out and before it is seen.
 */
export async function transitionContent(
  update: () => void,
  kind: Kind,
  { valid = () => true, settle }: { valid?: () => boolean; settle?: () => void } = {},
) {
  if (!valid()) return false;
  const apply = () => {
    flushSync(update);
    settle?.();
  };
  if (typeof document === 'undefined' || input === 'keyboard') {
    stopContentMotion();
    clearContentGhosts();
    apply();
    return true;
  }
  const section = kind === 'forward' || kind === 'back';
  // Let results arrive inside a running section transition without a second entrance.
  if (!section && active && (active.kind === 'forward' || active.kind === 'back')) {
    apply();
    return true;
  }
  const nodes = document.querySelectorAll<HTMLElement>(
    kind === 'shelf'
      ? '#main .library-content'
      : kind === 'results'
        ? '#main .collection-results'
        : '#main > .intro, #main > .section-content',
  );
  const outgoing = captureContent(nodes);
  stopLayoutMotion();
  stopContentMotion();
  const leaving = placeContent(outgoing);
  apply();
  const version = contentVersion;
  const reduced = !spatialMotionAllowed();
  const duration = reduced
    ? timing('--dur-short', 120)
    : section
      ? timing('--dur-view', 380)
      : timing('--dur-results', 280);
  const shift = reduced || !section ? 0 : kind === 'back' ? -24 : 24;
  const curve = easing();
  // The old content leaves first, before two lists of posters can read as one muddled picture.
  if (leaving)
    fadeContent(leaving, outgoing, { duration: duration * 0.42, shift: -shift, easing: curve });
  const animations: Animation[] = [];
  active = { kind, version };
  document.documentElement.dataset.contentMotion = kind;
  for (const node of nodes) {
    animations.push(
      animate(
        node,
        [
          { opacity: 0, transform: shift ? `translateX(${shift}px)` : 'none' },
          { opacity: 1, transform: 'none' },
        ],
        duration,
        contentAnimations,
        curve,
      ),
    );
  }
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    if (active?.version === version) {
      active = null;
      delete document.documentElement.dataset.contentMotion;
    }
  });
  return true;
}

/** FLIP positions and artwork only. Text is never scaled into a different layout. */
export function transitionLayout(update: () => void) {
  stopContentMotion();
  clearContentGhosts();
  const grid = document.querySelector<HTMLElement>('#main .movie-grid');
  if (!grid || !spatialMotionAllowed()) {
    stopLayoutMotion();
    flushSync(update);
    if (grid && input === 'pointer')
      animate(grid, [{ opacity: 0.65 }, { opacity: 1 }], 120, layoutAnimations);
    return;
  }
  const snapshots = [...grid.querySelectorAll<HTMLElement>('.movie-card[data-movie-id]')]
    .slice(0, 24)
    .map((card) => {
      const poster = card.querySelector<HTMLElement>('.poster-button')!;
      return {
        card,
        poster,
        before: card.getBoundingClientRect(),
        artwork: poster.getBoundingClientRect(),
      };
    });
  stopLayoutMotion();
  const version = layoutVersion;
  flushSync(update);
  // Batch all target reads before the first animation write.
  const targets = snapshots.map((snapshot) => ({
    ...snapshot,
    after: snapshot.card.getBoundingClientRect(),
    targetArtwork: snapshot.poster.getBoundingClientRect(),
  }));
  const duration = timing('--dur-layout', 420);
  const curve = easing();
  grid.dataset.layoutAnimating = 'true';
  layoutGrid = grid;
  const animations: Animation[] = [];
  const visible = (rect: DOMRect) => rect.bottom > 0 && rect.top < innerHeight;
  for (const { card, poster, before, artwork, after, targetArtwork } of targets) {
    // Long trips into/out of the viewport cause overlapping rows and flying controls.
    // Preserve spatial continuity only for films visible in both arrangements.
    if (!visible(before) || !visible(after)) {
      if (visible(after))
        animations.push(
          animate(card, [{ opacity: 0.65 }, { opacity: 1 }], 120, layoutAnimations, curve),
        );
      continue;
    }
    animations.push(
      animate(
        card,
        [
          { transform: `translate(${before.left - after.left}px, ${before.top - after.top}px)` },
          { transform: 'translate(0px, 0px)' },
        ],
        duration,
        layoutAnimations,
        curve,
      ),
    );
    poster.style.transformOrigin = 'top left';
    animations.push(
      animate(
        poster,
        [
          {
            transform: `translate(${artwork.left - before.left - targetArtwork.left + after.left}px, ${artwork.top - before.top - targetArtwork.top + after.top}px) scale(${artwork.width / targetArtwork.width})`,
          },
          { transform: 'translate(0px, 0px) scale(1)' },
        ],
        duration,
        layoutAnimations,
        curve,
      ),
    );
    for (const info of card.querySelectorAll<HTMLElement>(
      '.movie-info, .save-button, .poster-checkbox',
    )) {
      animations.push(
        animate(info, [{ opacity: 0 }, { opacity: 1 }], duration, layoutAnimations, curve),
      );
    }
  }
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    if (version === layoutVersion) {
      delete grid.dataset.layoutAnimating;
      layoutGrid = null;
    }
  });
}
