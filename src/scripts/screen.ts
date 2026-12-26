// What kind of screen this is. The same questions the stylesheet asks, so the 3D and the page always agree.
const is = (query: string) => { const media = matchMedia(query); return () => media.matches; };
export const phone = is('(max-width: 799px), (max-height: 500px)');
/** A phone on its side: the 3D is on the left, the words are on the right. */
export const flat = is('(max-height: 500px) and (orientation: landscape)');
/** A phone held upright: the life line runs down the screen. */
export const upright = is('(max-width: 599px) and (min-height: 501px)');
