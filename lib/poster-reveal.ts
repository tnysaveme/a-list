/**
 * Runs in <head>. Server-rendered posters can finish downloading long before React starts, so this
 * reveals each one once it has loaded and decoded. MovieCardPoster takes over from hydration and
 * sets the same attribute; failed images keep their placeholder until then.
 * Image load events reach the document only while capturing.
 */
export const posterRevealScript = `document.addEventListener('load',e=>{const i=e.target;if(!(i instanceof HTMLImageElement))return;const c=i.closest('.movie-card-poster');if(c)i.decode().catch(()=>{}).then(()=>{if(i.naturalWidth&&c.dataset.artwork==='loading')c.dataset.artwork='ready'})},true)`;
