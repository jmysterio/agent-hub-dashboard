import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PICTURES } from './art';
import { prefersStill } from './canvas';
import { TRAVEL_MS } from './column';
import { isAway } from '../viewing';

const [W, H] = [96, 62];

/** Television static for `ms`, counting only time someone can see it. `ms` null means it never tunes in. Returns a function that stops it. */
function snow(canvas: HTMLCanvasElement, ms: number | null, onEnd: () => void): () => void {
  const g = canvas.getContext('2d');
  const still = prefersStill();
  if (ms !== null && (!g || still)) {
    onEnd();
    return () => {};
  }
  if (!g) return () => {};
  canvas.width = W;
  canvas.height = H;
  const data = g.createImageData(W, H);
  const draw = () => {
    const roll = Math.random() * H;
    for (let i = 0; i < data.data.length; i += 4) {
      const y = Math.floor(i / 4 / W);
      const q = Math.random() * (Math.abs(y - roll) < 6 ? 255 : 170);
      data.data.set([q * 0.92, q * 0.95, q, 255], i);
    }
    g.putImageData(data, 0, 0);
  };
  draw();
  if (still) return () => {};
  let onScreen = true;
  const seen = typeof IntersectionObserver === 'function' ? new IntersectionObserver((e) => void (onScreen = e[e.length - 1]!.isIntersecting)) : null;
  seen?.observe(canvas);
  const step = ms === null ? 180 : 45;
  let shown = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    // The cap: browsers slow the timers of a hidden page down, so the first tick back would otherwise count time away.
    if (!isAway()) shown += Math.min(now - last, step * 4);
    last = now;
    if (isAway()) return;
    if (ms !== null && shown >= ms) {
      stop();
      onEnd();
    } else if (onScreen) draw();
  }, step);
  const stop = () => {
    clearInterval(timer);
    seen?.disconnect();
  };
  return stop;
}

/**
 * A small monitor. `picture` null means there is nothing to tune in to, so it stays on static.
 * A new picture arrives behind static that lasts as long as a story takes to reach its layer. `bump` rises for a short flicker.
 */
export function Crt({ picture, bump = 0, children }: { picture: number | null; bump?: number; children?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const before = useRef<number | null | undefined>(undefined);
  const [snowing, setSnowing] = useState(true);
  useEffect(() => {
    const changed = before.current !== undefined && before.current !== picture;
    before.current = picture;
    setSnowing(true);
    return snow(canvas.current!, picture === null ? null : changed ? TRAVEL_MS : 420, () => setSnowing(false));
  }, [picture, bump]);
  return (
    <span className="crt">
      {picture !== null && <img alt="" src={PICTURES[picture % PICTURES.length]} data-picture={picture} />}
      <canvas ref={canvas} aria-hidden="true" className={snowing ? 'on' : ''} />
      {children}
    </span>
  );
}
