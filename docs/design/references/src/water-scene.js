/*
 * NEON//OPS water scene: a moonlit sea that moves slowly.
 * Plain WebGL 1, no dependencies. Usage:
 *   const scene = NeonWater.start(canvasElement, { mood: 0 });  // 0 calm night, 1 amber dusk
 *   scene.setMood(1);   // eases over about a second
 *   scene.stop();
 * Options: mood (0..1), time (seconds, draws one fixed frame), fps (default 30), scale (render scale, default 0.75).
 * It draws one still frame when the person has asked for reduced motion, and pauses while the page is hidden
 * or the canvas is off screen.
 */
(function () {
  var FRAG = [
    'precision highp float;',
    'uniform vec2 uRes; uniform float uTime; uniform float uMood;',
    'float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }',
    'float noise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);',
    '  float a=hash(i), b=hash(i+vec2(1.0,0.0)), c=hash(i+vec2(0.0,1.0)), d=hash(i+vec2(1.0,1.0));',
    '  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }',
    'float fbm(vec2 p){ float v=0.0; float a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return v; }',
    'void main(){',
    '  vec2 uv = gl_FragCoord.xy / uRes;',
    '  float aspect = uRes.x / uRes.y;',
    '  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y);',
    '  float t = uTime;',
    '  float hz = 0.46;',
    '  vec2 sun = vec2(-0.08 * aspect, hz + 0.13);',
    '  vec3 sunCol = mix(vec3(1.0, 0.88, 0.76), vec3(1.0, 0.58, 0.22), uMood);',
    '  vec3 skyHor = mix(vec3(0.02, 0.075, 0.11), vec3(0.24, 0.09, 0.025), uMood);',
    '  vec3 skyTop = mix(vec3(0.006, 0.014, 0.022), vec3(0.02, 0.012, 0.02), uMood);',
    '  vec3 col;',
    '  vec2 d = p - sun; float r = length(d);',
    '  if (p.y > hz) {',
    '    float h = (p.y - hz) / (1.0 - hz);',
    '    col = mix(skyHor, skyTop, pow(h, 0.42));',
    '    col += skyHor * 0.7 * exp(-h * 16.0);',
    '    vec2 sp = p * 150.0; vec2 si = floor(sp); float sr = hash(si);',
    '    float tw = 0.55 + 0.45 * sin(t * 1.6 + sr * 60.0);',
    '    float star = step(0.9965, sr) * smoothstep(0.34, 0.0, length(fract(sp) - 0.5)) * tw;',
    '    col += vec3(0.8, 0.9, 1.0) * star * smoothstep(0.1, 0.45, h) * smoothstep(0.05, 0.25, r);',
    '    float cl = fbm(vec2(p.x * 1.6 + t * 0.01, p.y * 6.0));',
    '    col += (skyHor * 1.4 + sunCol * 0.05) * smoothstep(0.55, 0.85, cl) * 0.35 * (1.0 - h);',
    '  } else {',
    '    float z = hz - p.y; float zz = z + 0.02;',
    '    vec2 q = vec2(p.x / zz, 1.0 / zz);',
    '    float ws = t * 0.22;',
    '    float near = smoothstep(0.0, 0.04, z);',
    '    float H = fbm(q * vec2(0.9, 0.45) + vec2(ws * 0.3, -ws * 1.3));',
    '    float R = fbm(q * vec2(4.0, 2.2) + vec2(-ws * 0.6, -ws * 3.0));',
    '    float bw = 0.01 + z * 0.65;',
    '    float colm = exp(-pow((p.x - sun.x) / bw, 2.0));',
    '    float path = colm * (0.35 + 0.65 * exp(-z * 3.0));',
    '    float sp = noise(q * vec2(14.0, 6.0) + vec2(ws * 1.2, -ws * 5.0));',
    '    float glint = smoothstep(0.74, 0.97, sp * 0.5 + R * 0.62) * path * near;',
    '    float wide = exp(-pow((p.x - sun.x) / (bw * 3.5), 2.0));',
    '    float sheen = smoothstep(0.55, 0.85, R * 0.7 + H * 0.4) * near * (0.2 + 0.8 * wide);',
    '    vec3 base = vec3(0.008, 0.03, 0.05) + skyHor * 0.7 * exp(-z * 7.0);',
    '    base *= mix(1.0, 0.7 + 0.6 * H, near);',
    '    col = base + mix(vec3(0.0, 0.62, 0.78), sunCol, 0.35) * sheen * 0.12;',
    '    col += sunCol * (glint * 1.9 + path * 0.12 * (0.5 + 0.8 * R));',
    '    float ys = 0.12 + 0.012 * sin(t * 0.55 + p.x * 2.0) + 0.02 * fbm(vec2(p.x * 2.5, t * 0.08));',
    '    float foam = smoothstep(0.02, 0.0, abs(p.y - ys)) * smoothstep(0.4, 0.72, fbm(vec2(p.x * 9.0 - t * 0.25, p.y * 28.0)));',
    '    col += vec3(0.6, 0.74, 0.78) * foam * 0.7;',
    '    if (p.y < ys) { col = mix(col, vec3(0.01, 0.014, 0.016), 0.75); col += sunCol * colm * 0.06; }',
    '  }',
    '  col += sunCol * exp(-abs(p.y - hz) * 55.0) * exp(-abs(p.x - sun.x) * 2.5) * 0.22;',
    '  float core = smoothstep(0.02, 0.006, r);',
    '  float glow = 0.0032 / (r * r + 0.0032);',
    '  float a = atan(d.y, d.x);',
    '  float rays = pow(0.5 + 0.5 * cos(a * 22.0), 40.0) * 0.5 + pow(0.5 + 0.5 * cos(a * 7.0 + 0.7), 80.0);',
    '  rays *= exp(-r * 9.0) * smoothstep(0.0, 0.02, r) * (0.85 + 0.15 * sin(t * 0.7)) * 0.7;',
    '  float flare = exp(-abs(sin(a - 0.32)) * r * 300.0) * exp(-r * 2.4) * 0.16;',
    '  float streak = exp(-abs(d.y) * 120.0) * exp(-abs(d.x) * 2.2) * 0.25;',
    '  float sunL = core * 1.6 + glow * 0.45 + exp(-r * 4.5) * 0.16 + rays * 0.6 + flare + streak;',
    '  col += sunCol * sunL * (p.y > hz ? 1.0 : 0.15);',
    '  float edge = aspect * 0.5;',
    '  float region = smoothstep(edge - 0.35 * aspect, edge - 0.085 * aspect, p.x) * (1.0 - smoothstep(0.25, 0.78, p.y));',
    '  float leaf = (fbm(p * 9.0 + vec2(sin(t * 0.4) * 0.03, 0.0)) * 0.6 + noise(p * 70.0) * 0.08 + region * 0.75) * smoothstep(0.02, 0.25, region);',
    '  float m = smoothstep(0.5, 0.52, leaf);',
    '  float rim = smoothstep(0.46, 0.5, leaf) - m;',
    '  vec3 fol = vec3(0.006, 0.02, 0.016) + vec3(0.0, 0.87, 0.65) * 0.03 * smoothstep(0.62, 0.9, fbm(p * 36.0));',
    '  col = mix(col, fol, m) + mix(vec3(0.0, 0.87, 0.65), sunCol, 0.5) * rim * 0.02;',
    '  float g = 0.055 + 0.04 * fbm(vec2(p.x * 3.5, 0.0)) + 0.025 * fbm(vec2(p.x * 28.0, 1.0));',
    '  col = mix(col, vec3(0.004, 0.009, 0.008), smoothstep(g + 0.004, g, p.y));',
    '  col = 1.0 - exp(-col * 1.85);',
    '  col *= 0.94 + 0.06 * sin(gl_FragCoord.y * 1.7);',
    '  col += (hash(gl_FragCoord.xy + fract(t * 7.0) * 91.0) - 0.5) * 0.028;',
    '  col *= 1.0 - 0.5 * pow(length((uv - 0.5) * vec2(1.0, 1.15)), 2.2);',
    '  gl_FragColor = vec4(max(col, 0.0), 1.0);',
    '}'
  ].join('\n');
  var VERT = 'attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';

  function compile(gl, type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function start(canvas, opts) {
    opts = opts || {};
    var gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true });
    if (!gl) { canvas.style.background = '#050809'; return { setMood: function () {}, stop: function () {} }; }
    var prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog); gl.useProgram(prog);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'aPos'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var uRes = gl.getUniformLocation(prog, 'uRes'), uTime = gl.getUniformLocation(prog, 'uTime'), uMood = gl.getUniformLocation(prog, 'uMood');
    var mood = opts.mood || 0, target = mood, scale = opts.scale || 0.75, fps = opts.fps || 30;
    var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    var raf = 0, last = 0, t0 = performance.now(), stopped = false, onScreen = true, io = null;
    if (window.IntersectionObserver) {
      io = new IntersectionObserver(function (es) { onScreen = es[es.length - 1].isIntersecting; });
      io.observe(canvas);
    }

    function draw(seconds) {
      var dpr = Math.min(window.devicePixelRatio || 1, 2) * scale;
      var w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uRes, w, h); gl.uniform1f(uTime, seconds); gl.uniform1f(uMood, mood);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function frame(now) {
      if (stopped) return;
      raf = requestAnimationFrame(frame);
      if (document.hidden || !onScreen || now - last < 1000 / fps) return;
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
      mood += (target - mood) * Math.min(1, dt * 2.5);
      draw((now - t0) / 1000 + 40);
    }
    function run() {
      cancelAnimationFrame(raf);
      if (typeof opts.time === 'number' || reduce.matches) { mood = target; draw(typeof opts.time === 'number' ? opts.time : 40); return; }
      last = 0; raf = requestAnimationFrame(frame);
    }
    if (reduce.addEventListener) reduce.addEventListener('change', run);
    run();
    return {
      setMood: function (m) { target = m; if (typeof opts.time === 'number' || reduce.matches) run(); },
      stop: function () { stopped = true; cancelAnimationFrame(raf); if (io) io.disconnect(); if (reduce.removeEventListener) reduce.removeEventListener('change', run); }
    };
  }
  window.NeonWater = { start: start, fragmentShader: FRAG };
})();
