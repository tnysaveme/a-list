/**
 * Copies of the content that is leaving. They fade away over the arriving content, so changing
 * lists never shows an empty page. They ignore touches and are hidden from assistive technology.
 */
const kept = 2;
const generations: HTMLElement[] = [];

type Copy = { copy: HTMLElement; opacity: number; top: number; first: number | null };
export type Outgoing = Copy[];

/** Parts of a card that show nothing in a copy, or only on hover. */
const unseen =
  "[hidden], .sr-only, .card-view-cue, .movie-title-button, [data-artwork='ready'] .card-artwork-placeholder";

/** Films out of view are left out, so a long list costs no more to copy than a short one. */
function copyGrid(grid: HTMLElement) {
  const copy = grid.cloneNode(false) as HTMLElement;
  const box = grid.getBoundingClientRect();
  let offset: number | null = null;
  for (const card of grid.children) {
    const rect = card.getBoundingClientRect();
    if (rect.top >= innerHeight) break;
    if (rect.bottom <= 0) continue;
    offset ??= rect.top - box.top;
    const film = card.cloneNode(true) as HTMLElement;
    for (const part of film.querySelectorAll(unseen)) part.remove();
    copy.append(film);
  }
  Object.assign(copy.style, {
    boxSizing: 'border-box',
    height: `${box.height}px`,
    paddingTop: `${offset || 0}px`,
    alignContent: 'start',
  });
  return copy;
}

function copyVisible(node: Node): Node {
  if (!(node instanceof HTMLElement)) return node.cloneNode(true);
  if (node.classList.contains('movie-grid')) return copyGrid(node);
  if (!node.querySelector('.movie-grid')) return node.cloneNode(true);
  const copy = node.cloneNode(false);
  for (const child of node.childNodes) copy.appendChild(copyVisible(child));
  return copy;
}

/** Copies what is on screen now. Call this before the update that replaces it. */
export function captureContent(nodes: Iterable<HTMLElement>): Outgoing {
  const outgoing: Outgoing = [];
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (!rect.height || rect.bottom <= 0 || rect.top >= innerHeight) continue;
    const opacity = Number(getComputedStyle(node).opacity);
    const copy = copyVisible(node) as HTMLElement;
    // A copied menu goes back to its first option, so give it the choice that was showing.
    const chosen = [...node.querySelectorAll('select')].map((select) => select.value);
    copy.querySelectorAll('select').forEach((select, index) => {
      select.value = chosen[index];
    });
    for (const element of [copy, ...copy.querySelectorAll<HTMLElement>('[id], [data-movie-id]')]) {
      element.removeAttribute('id');
      delete element.dataset.movieId;
    }
    // Artwork that is already on screen must not blink while its copy decodes.
    for (const image of copy.querySelectorAll('img')) image.decoding = 'sync';
    Object.assign(copy.style, {
      position: 'absolute',
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      margin: '0',
    });
    outgoing.push({
      copy,
      opacity,
      top: rect.top,
      first: node.firstElementChild?.getBoundingClientRect().top ?? null,
    });
  }
  return outgoing;
}

/** Puts the copies over the page. Doing this before the update lets one layout serve both. */
export function placeContent(outgoing: Outgoing) {
  const layer = document.querySelector<HTMLElement>('.content-ghosts');
  if (!layer || !outgoing.length) return null;
  const generation = document.createElement('div');
  generation.append(...outgoing.map(({ copy }) => copy));
  layer.append(generation);
  generations.push(generation);
  while (generations.length > kept) generations.shift()!.remove();
  return generation;
}

/** Fades the copies out. `shift` moves them aside as the new section arrives. */
export function fadeContent(
  generation: HTMLElement,
  outgoing: Outgoing,
  { duration, shift, easing }: { duration: number; shift: number; easing: string },
) {
  // The first child's margin moved the original's edge, but only moves the child in a copy.
  const moved = outgoing.map(({ copy, first }) =>
    first === null ? 0 : copy.firstElementChild!.getBoundingClientRect().top - first,
  );
  outgoing.forEach(({ copy, top }, index) => {
    if (moved[index]) copy.style.top = `${top - moved[index]}px`;
  });
  const opacity = Math.max(...outgoing.map((item) => item.opacity));
  const animations = [
    generation.animate([{ opacity }, { opacity: 0 }], { duration, fill: 'forwards' }),
  ];
  if (shift)
    animations.push(
      generation.animate([{ transform: 'none' }, { transform: `translateX(${shift}px)` }], {
        duration,
        easing,
        fill: 'forwards',
      }),
    );
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    generation.remove();
    const index = generations.indexOf(generation);
    if (index >= 0) generations.splice(index, 1);
  });
}

export function clearContentGhosts() {
  for (const generation of generations.splice(0)) generation.remove();
}
