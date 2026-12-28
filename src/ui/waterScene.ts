import { isAway, onBack } from './viewing';
import { WATER_FRAGMENT_SHADER, WATER_VERTEX_SHADER } from './waterShader';

export interface WaterSceneOptions {
  /** 0 is a calm moonlit night, 1 is amber dusk. */
  mood?: number;
  /** Draw one fixed frame at this many seconds and stop. For deterministic screenshots. */
  time?: number;
  /** Frame cap. Default 30. */
  fps?: number;
  /** Render scale against the device pixel ratio. Default 0.75: soft water costs less and looks right. */
  scale?: number;
  /** Called when the scene cannot run (no WebGL, shader failure, context lost), so the caller can show a plain panel. */
  onUnavailable?: (reason: string) => void;
}

export interface WaterScene {
  /** False when WebGL was not available. The other methods are then safe no-ops. */
  readonly ok: boolean;
  /** Eases to the new mood over about a second. */
  setMood(mood: number): void;
  stop(): void;
}

const NOOP: WaterScene = { ok: false, setMood() {}, stop() {} };

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Could not create a shader.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader failed to compile.');
  return shader;
}

/**
 * The Horizon water scene. Purely decorative and never behind data.
 * It caps its frame rate, pauses while the page is hidden or the canvas is off screen,
 * draws one still frame under reduced motion, and reports instead of throwing when WebGL is missing.
 */
export function startWaterScene(canvas: HTMLCanvasElement, options: WaterSceneOptions = {}): WaterScene {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true });
  } catch {
    gl = null;
  }
  if (!gl) {
    options.onUnavailable?.('WebGL is not available');
    return NOOP;
  }
  const ctx = gl;

  let program: WebGLProgram;
  let buffer: WebGLBuffer;
  let uRes: WebGLUniformLocation | null;
  let uTime: WebGLUniformLocation | null;
  let uMood: WebGLUniformLocation | null;
  try {
    program = ctx.createProgram();
    ctx.attachShader(program, compile(ctx, ctx.VERTEX_SHADER, WATER_VERTEX_SHADER));
    ctx.attachShader(program, compile(ctx, ctx.FRAGMENT_SHADER, WATER_FRAGMENT_SHADER));
    ctx.linkProgram(program);
    if (!ctx.getProgramParameter(program, ctx.LINK_STATUS)) throw new Error(ctx.getProgramInfoLog(program) ?? 'Shader program failed to link.');
    ctx.useProgram(program);
    buffer = ctx.createBuffer();
    ctx.bindBuffer(ctx.ARRAY_BUFFER, buffer);
    ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
    const loc = ctx.getAttribLocation(program, 'aPos');
    ctx.enableVertexAttribArray(loc);
    ctx.vertexAttribPointer(loc, 2, ctx.FLOAT, false, 0, 0);
    uRes = ctx.getUniformLocation(program, 'uRes');
    uTime = ctx.getUniformLocation(program, 'uTime');
    uMood = ctx.getUniformLocation(program, 'uMood');
  } catch (error) {
    options.onUnavailable?.(error instanceof Error ? error.message : String(error));
    return NOOP;
  }

  let mood = options.mood ?? 0;
  let target = mood;
  const scale = options.scale ?? 0.75;
  const fps = options.fps ?? 30;
  const fixed = typeof options.time === 'number';
  const reduce = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let raf = 0;
  let last = 0;
  let t0 = performance.now();
  let stopped = false;
  let onScreen = true;
  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => void (onScreen = entries[entries.length - 1]!.isIntersecting)) : null;
  observer?.observe(canvas);

  function draw(seconds: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * scale;
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.viewport(0, 0, w, h);
    ctx.uniform2f(uRes, w, h);
    ctx.uniform1f(uTime, seconds);
    ctx.uniform1f(uMood, mood);
    ctx.drawArrays(ctx.TRIANGLES, 0, 3);
  }

  function frame(now: number): void {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    if (isAway() || !onScreen || now - last < 1000 / fps) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    mood += (target - mood) * Math.min(1, dt * 2.5);
    draw((now - t0) / 1000 + 40);
  }

  function run(): void {
    cancelAnimationFrame(raf);
    if (stopped) return;
    if (fixed || reduce?.matches) {
      mood = target;
      draw(fixed ? options.time! : 40);
      return;
    }
    last = 0;
    raf = requestAnimationFrame(frame);
  }

  // The waves carry on from where they were, instead of jumping by the time away.
  const stopWaiting = onBack((ms) => {
    t0 += ms;
    if (last) last += ms;
  });
  const onLost = (e: Event) => {
    e.preventDefault();
    stopped = true;
    cancelAnimationFrame(raf);
    options.onUnavailable?.('The graphics context was lost');
  };
  canvas.addEventListener('webglcontextlost', onLost);
  reduce?.addEventListener?.('change', run);
  run();

  return {
    ok: true,
    setMood(next: number) {
      target = next;
      if (fixed || reduce?.matches) run();
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      stopWaiting();
      observer?.disconnect();
      reduce?.removeEventListener?.('change', run);
      canvas.removeEventListener('webglcontextlost', onLost);
      // Free GPU objects, but keep the context: React may hand the same canvas to a new scene.
      ctx.deleteBuffer(buffer);
      ctx.deleteProgram(program);
    },
  };
}
