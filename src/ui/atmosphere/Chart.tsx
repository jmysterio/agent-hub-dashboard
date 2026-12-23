import { useEffect, useRef, useState } from 'react';
import { loadImage } from './art';
import { CANVAS_FONT } from './canvas';

export type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

/** A canvas that redraws when its data or its size changes. Decorative: whoever uses it puts the same facts in text beside it. */
export function Chart({ draw }: { draw: Draw }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    let live = true;
    const paint = () => {
      const g = canvas.getContext('2d');
      const [w, h] = [canvas.clientWidth, canvas.clientHeight];
      if (!live || !g || !w || !h) return;
      const d = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * d); // setting the size also clears it
      canvas.height = Math.round(h * d);
      g.scale(d, d);
      g.font = CANVAS_FONT;
      draw(g, w, h);
    };
    paint();
    void document.fonts?.load(CANVAS_FONT).then(paint);
    const resized = typeof ResizeObserver === 'function' ? new ResizeObserver(paint) : null;
    resized?.observe(canvas);
    return () => {
      live = false;
      resized?.disconnect();
    };
  }, [draw]);
  return <canvas ref={ref} aria-hidden="true" />;
}

/** Loaded images by address, for drawing. Missing until they arrive. */
export function useImages(urls: readonly string[]): Map<string, HTMLImageElement> {
  const [found, setFound] = useState<Map<string, HTMLImageElement>>(new Map());
  const key = urls.join('|');
  useEffect(() => {
    let live = true;
    void Promise.all(key.split('|').map(async (u) => [u, await loadImage(u)] as const)).then((all) => {
      if (live) setFound(new Map(all.flatMap(([u, img]) => (img ? [[u, img] as const] : []))));
    });
    return () => void (live = false);
  }, [key]);
  return found;
}
