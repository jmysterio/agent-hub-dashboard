import bed from './art/bed.jpg';
import cloud from './art/cloud.jpg';
import deck from './art/deck.jpg';
import garden from './art/garden.jpg';
import sea from './art/sea.jpg';
import ch0 from './art/ch0.jpg';
import ch1 from './art/ch1.jpg';
import ch2 from './art/ch2.jpg';
import ch3 from './art/ch3.jpg';
import ch4 from './art/ch4.jpg';
import ch5 from './art/ch5.jpg';
import ch6 from './art/ch6.jpg';
import ch7 from './art/ch7.jpg';
import ch8 from './art/ch8.jpg';
import ch9 from './art/ch9.jpg';

/** The photographs the column is built from. */
export const LAYERS = { cloud, deck, garden, sea, bed } as const;
export type LayerName = keyof typeof LAYERS;

/** What a repository's monitor can show, 420 by 270 each. */
export const PICTURES = [ch0, ch1, ch2, ch3, ch4, ch5, ch6, ch7, ch8, ch9] as const;

const cache = new Map<string, Promise<HTMLImageElement | null>>();

/** Loads an image once. Resolves to null if it cannot load: art is decoration, so nothing fails over it. */
export function loadImage(url: string): Promise<HTMLImageElement | null> {
  let p = cache.get(url);
  if (!p) {
    p = new Promise((done) => {
      const img = new Image();
      img.onload = () => done(img);
      img.onerror = () => done(null);
      img.src = url;
    });
    cache.set(url, p);
  }
  return p;
}
