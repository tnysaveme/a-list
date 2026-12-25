'use client';
import { lastPointerTarget, spatialMotionAllowed } from './content-motion';
import { durationMilliseconds } from './motion-duration';

/** Where a film can be opened from, when its artwork is right beside the pointer. */
const origins = '.movie-card, .week-release, .date-change';

/**
 * Carries the pressed poster into the film's details while the sheet opens, so the artwork never
 * blinks out and back. Returns a function that ends the flight at once.
 */
export function flyPoster(dialog: HTMLDialogElement | null): (() => void) | undefined {
  const image = lastPointerTarget()?.closest(origins)?.querySelector('img');
  const frame = dialog?.querySelector<HTMLElement>('.film-poster-frame');
  const artwork = frame?.querySelector('img');
  if (!dialog || !image || !frame || !artwork || !image.naturalWidth) return;
  // A film without artwork holds an inline blank instead.
  if (image.currentSrc.startsWith('data:')) return;
  // The poster in hand stands in while the larger one downloads, with or without motion.
  artwork.style.background = `center / cover url("${image.currentSrc}")`;
  // Only the top layer rises above an open dialog.
  if (!spatialMotionAllowed() || !('popover' in HTMLElement.prototype)) return;
  const from = image.getBoundingClientRect();
  if (!from.width || from.bottom < 0 || from.top > innerHeight) return;
  // The dialog is still arriving, so work out where the frame will rest.
  const moving = dialog.getBoundingClientRect();
  const scale = moving.width / dialog.offsetWidth || 1;
  const offset = frame.getBoundingClientRect();
  const left = dialog.offsetLeft + (offset.left - moving.left) / scale;
  const top = dialog.offsetTop + (offset.top - moving.top) / scale;
  const width = frame.offsetWidth;
  const grow = from.width / width;
  const styles = getComputedStyle(document.documentElement);
  const radius = parseFloat(getComputedStyle(frame).borderRadius) || 0;

  const flying = document.createElement('div');
  flying.className = 'poster-flight';
  flying.setAttribute('aria-hidden', 'true');
  Object.assign(flying.style, {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${frame.offsetHeight}px`,
    backgroundImage: `url("${image.currentSrc}")`,
  });
  document.body.append(flying);
  flying.popover = 'manual';
  flying.showPopover();
  frame.style.opacity = '0';
  const animation = flying.animate(
    [
      {
        transform: `translate(${from.left - left}px, ${from.top - top}px) scale(${grow})`,
        borderRadius: `${radius / grow}px`,
      },
      { transform: 'none', borderRadius: `${radius}px` },
    ],
    {
      duration: durationMilliseconds(styles.getPropertyValue('--dur-sheet'), 460),
      easing: styles.getPropertyValue('--ease-sheet').trim() || 'ease-out',
      fill: 'both',
    },
  );
  const land = () => {
    frame.style.opacity = '';
    flying.remove();
    animation.cancel();
  };
  void animation.finished.then(land, () => {});
  return land;
}
