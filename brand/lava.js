// Vendored from the Labs style kit (2026-12-06 style folder in our design research). Edit there, not here.
// Lava renderer: lava(canvas, style, {w, h, seed, bg, grain}) paints an opaque canvas at 2x: background, lava, grain.
// Every style is a field: 0 outside, rising to 1 at the core. The field is mapped through a palette
// with uneven stops (outer -> core), rendered at low resolution and blurred up, so edges stay liquid.

const LAVA = (() => {
  // ---------- seeded helpers ----------
  const rng = (seed) => () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  function makeNoise(seed) {
    const r = rng(seed), perm = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    const p = new Uint8Array(512); for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
    const g = (h, x, y) => { switch (h & 7) { case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y; case 4: return x; case 5: return -x; case 6: return y; default: return -y; } };
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), lerp = (a, b, t) => a + (b - a) * t;
    const n = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), X = xi & 255, Y = yi & 255; x -= xi; y -= yi;
      const u = fade(x), v = fade(y), a = p[X] + Y, b = p[X + 1] + Y;
      return lerp(lerp(g(p[a], x, y), g(p[b], x - 1, y), u), lerp(g(p[a + 1], x, y - 1), g(p[b + 1], x - 1, y - 1), u), v);
    };
    n.fbm = (x, y, oct = 3) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * n(x * f, y * f); f *= 2.03; a *= 0.5; } return s; };
    return n;
  }
  const parseColor = (c) => { const m = String(c).match(/rgba?\(([^)]+)\)/); return m ? m[1].split(",").slice(0, 3).map(Number) : hex(c); };
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

  // ---------- palettes (measured; outer -> core, [stop, hex]) ----------
  const PAL = {
    // refs 8, 9, 11: oil-slick streaks. brown-red rim, olive, green, teal, azure, pale-blue core
    iridescent: [[0, "#3a2422"], [0.16, "#91513f"], [0.3, "#928a4f"], [0.42, "#37ca60"], [0.54, "#20a6b3"], [0.68, "#2987de"], [0.84, "#51a8ed"], [1, "#9cc8f6"]],
    // ref 6 (share card): violet rim, periwinkle, sage, olive, then mint-ice-cream core
    marble: [[0, "#302b55"], [0.12, "#4d40a5"], [0.24, "#6d84d7"], [0.34, "#7aaabc"], [0.44, "#68947a"], [0.54, "#5a813d"], [0.64, "#9dcaac"], [0.76, "#c8f2f8"], [0.9, "#e6e2bd"], [1, "#e9dab0"]],
    // ref 12: violet drop, periwinkle ring, sky core
    dropCool: [[0, "#2f2854"], [0.2, "#4c39ab"], [0.45, "#5a50cf"], [0.65, "#6a81e4"], [0.85, "#749cea"], [1, "#80beee"]],
    // ref 12 / 6: green rings, amber core
    dropWarm: [[0, "#3b3273"], [0.18, "#5a58b6"], [0.36, "#7aaabc"], [0.52, "#6e8359"], [0.68, "#5e8239"], [0.84, "#cfd66a"], [1, "#f6cc7b"]],
    // refs 1, 2, 3, 4, 7: corner glow only
    haze: [[0, "#1c1b1c"], [0.45, "#28233f"], [0.75, "#3b2f7a"], [1, "#5951c9"]],
  };
  const prep = (pal) => pal.map(([s, h]) => [s, hex(h)]);
  function sample(pal, v, hard) {
    if (v <= pal[0][0]) return pal[0][1];
    for (let i = 1; i < pal.length; i++) {
      const [s1, c1] = pal[i];
      if (v <= s1) {
        const [s0, c0] = pal[i - 1];
        let f = (v - s0) / (s1 - s0);
        f = clamp((f - 0.5) * hard + 0.5); f = f * f * (3 - 2 * f);
        return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
      }
    }
    return pal[pal.length - 1][1];
  }

  // ---------- shape fields ----------
  // Elongated ellipse with optional bend: returns 1 at centre, 0 at rim, <0 outside.
  function ellipse(x, y, e) {
    const dx = x - e.x, dy = y - e.y, c = Math.cos(e.a), s = Math.sin(e.a);
    const u = dx * c + dy * s; let v = -dx * s + dy * c;
    if (e.bend) v += (e.bend * u * u) / e.l;
    return 1 - Math.sqrt((u / e.l) ** 2 + (v / e.w) ** 2);
  }

  // ---------- styles ----------
  // Each returns {sources:[{field, pal, hard}], warp, freq, blur, smear?, alpha?}
  const deg = Math.PI / 180;
  const STYLES = {
    // A fan of stretched oil-slick strokes radiating from a point above the top edge (refs 8, 9, 11).
    // Strokes differ in length, width and spacing so the fan never reads as a rope.
    ribbon(W, H, r) {
      const S = Math.sqrt(W * H), tall = H > W, out = [];
      const n = tall ? 4 : 3, a0 = tall ? 12 : 18, a1 = tall ? 44 : 42, D = (tall ? 0.62 : 0.95) * S;
      // C = where the fan lands in frame; the pivot sits back along the middle angle, off the top edge
      const C = tall ? { x: 0.55 * W, y: 0 } : { x: W - 0.2 * S, y: 0.02 * H }, am = ((a0 + a1) / 2) * deg;
      const P = { x: C.x - Math.cos(am) * D, y: C.y - Math.sin(am) * D };
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1) + (r() - 0.5) * 0.18, a = (a0 + (a1 - a0) * t) * deg;
        const dist = D * (0.9 + 0.25 * r());
        out.push({ x: P.x + Math.cos(a) * dist, y: P.y + Math.sin(a) * dist, a: a + (r() - 0.5) * 8 * deg,
          l: (tall ? 0.48 + 0.2 * r() : 0.36 + 0.2 * r()) * S, w: (tall ? 0.085 + 0.05 * r() : 0.06 + 0.05 * r()) * S, bend: 0.25 });
      }
      // phone only: a smaller answering fan rising from the bottom-left corner, as on ref 9
      if (tall) {
        const D2 = 0.55 * S, C2 = { x: 0.35 * W, y: 0.96 * H }, am2 = -25 * deg, P2 = { x: C2.x - Math.cos(am2) * D2, y: C2.y - Math.sin(am2) * D2 };
        for (let i = 0; i < 3; i++) {
          const a = (-38 + 26 * (i / 2) + (r() - 0.5) * 6) * deg, dist = D2 * (0.9 + 0.25 * r());
          out.push({ x: P2.x + Math.cos(a) * dist, y: P2.y + Math.sin(a) * dist, a, l: (0.34 + 0.12 * r()) * S, w: (0.06 + 0.03 * r()) * S, bend: -0.2 });
        }
      }
      return { sources: out.map((e) => ({ field: (x, y) => ellipse(x, y, e), pal: "iridescent", hard: 1.3 })),
        warp: 0.05 * S, freq: 1.1 / S, blur: 0.009 * S, fade: 0.15, bloom: 0.3, smear: { a: 30 * deg, len: 0.05 * S } };
    },
    // Topographic marble: contour bands of a slow warped noise field, pushed to the edges so the
    // middle stays dark (refs 1, 6, 12). Several lobes spread around instead of one big blob.
    marble(W, H, r, noise, o = {}) {
      const S = Math.sqrt(W * H), f = 1.6 / S, ox = r() * 50, oy = r() * 50, fc = o.focus;
      // focus {x, y, r} (fractions of W/H, r of W): pool the marble around one spot instead of all edges
      const field = fc ? (x, y) => {
        const d = Math.hypot(x - fc.x * W, y - fc.y * H) / (fc.r * W);
        return 1.2 * (2.0 * noise.fbm(x * f + ox, y * f + oy, 2) + 1.6 * (1 - d) - 0.45);
      } : (x, y) => {
        const ex = Math.abs(x / W - 0.5) * 2, ey = Math.abs(y / H - 0.5) * 2, e = Math.max(ex, ey) ** 2.2;
        return 1.2 * (2.0 * noise.fbm(x * f + ox, y * f + oy, 2) + 0.45 * e - 0.32);
      };
      return { sources: [{ field, pal: "marble", hard: 2.2 }],
        warp: 0.1 * S, freq: 0.7 / S, blur: 0.008 * S, fade: 0.15, bloom: 0.35, double: true, haze: true };
    },
    // Small separate drops scattered toward the edges, several cropped (ref 12).
    drops(W, H, r, noise, o = {}) {
      const S = Math.sqrt(W * H), out = [], n = H > W ? 7 : 6;
      for (let i = 0; i < n; i++) {
        let x = r() * W, y = r() * H;
        // push toward the nearest edge so the middle stays dark
        const ex = x < W / 2 ? -x : W - x, ey = y < H / 2 ? -y : H - y;
        if (Math.abs(ex) / W < Math.abs(ey) / H) x += ex * (0.3 + 0.5 * r()); else y += ey * (0.3 + 0.5 * r());
        const l = (0.08 + 0.13 * r()) * S;
        out.push({ x, y, a: r() * Math.PI, l, w: l * (0.45 + 0.3 * r()), pal: o.tone === "warm" ? "dropWarm" : o.tone === "cool" ? "dropCool" : r() < 0.6 ? "dropCool" : "dropWarm" });
      }
      return { sources: out.map((e) => ({ field: (x, y) => ellipse(x, y, e), pal: e.pal, hard: 1.2 })),
        warp: 0.05 * S, freq: 1.6 / S, blur: 0.012 * S, fade: 0.25, bloom: 0.4, haze: true };
    },
    // Violet glow pooling in two opposite corners, nothing else (refs 1, 2, 3, 4, 7).
    glow(W, H, r) {
      const S = Math.sqrt(W * H);
      const c = [{ x: 0.02 * W, y: 0.98 * H, l: 0.6 * S, w: 0.45 * S, a: -20 * deg }, { x: 0.98 * W, y: 0.02 * H, l: 0.42 * S, w: 0.3 * S, a: -20 * deg }];
      return { sources: c.map((e) => ({ field: (x, y) => ellipse(x, y, e), pal: "haze", hard: 0.6 })),
        warp: 0.08 * S, freq: 0.8 / S, blur: 0.04 * S, fade: 0.9, bloom: 0.2 };
    },
    // A single small drop barely entering one corner: the quietest lava (refs 2, 10 corners).
    peek(W, H, r) {
      const S = Math.sqrt(W * H), tall = H > W;
      const e = tall ? { x: 1.0 * W, y: 0.04 * H, a: 145 * deg, l: 0.34 * S, w: 0.14 * S, bend: 0.12 }
                     : { x: 1.0 * W, y: 0.0 * H, a: 160 * deg, l: 0.32 * S, w: 0.13 * S, bend: 0.12 };
      return { sources: [{ field: (x, y) => ellipse(x, y, e), pal: "iridescent", hard: 1.3 }],
        warp: 0.05 * S, freq: 1.2 / S, blur: 0.014 * S, fade: 0.25, bloom: 0.45, smear: { a: 160 * deg, len: 0.05 * S }, haze: true };
    },
  };

  // ---------- renderer ----------
  function lava(canvas, styleName, o = {}) {
    const W = o.w, H = o.h, dpr = o.dpr ?? 2, q = o.q ?? 0.5, seed = o.seed ?? 7;
    const r = rng(seed), noise = makeNoise(seed * 7 + 1);
    const st = STYLES[styleName](W, H, r, noise, o);
    const fx = !!o.flipX, fy = !!o.flipY, avoid = o.avoid || [], pad = o.pad ?? 0.07 * Math.sqrt(W * H);
    // keep-out: 1 inside a text box, easing to 0 at `pad` px outside it (rule: lava never sits behind body text)
    const keep = (x, y) => { let m = 0; for (const b of avoid) {
      const dx = Math.max(b.x - x, 0, x - b.x - b.w), dy = Math.max(b.y - y, 0, y - b.y - b.h);
      m = Math.max(m, 1 - smooth(0, pad, Math.sqrt(dx * dx + dy * dy))); } return m; };
    const pals = {}; for (const k in PAL) pals[k] = prep(PAL[k]);
    const bg = parseColor(o.bg ?? "#1c1b1c");
    const lw = Math.ceil(W * q), lh = Math.ceil(H * q);
    const low = document.createElement("canvas"); low.width = lw; low.height = lh;
    const lc = low.getContext("2d"), img = lc.createImageData(lw, lh), d = img.data;
    const sm = st.smear, sTaps = sm ? 5 : 1;
    for (let j = 0; j < lh; j++) for (let i = 0; i < lw; i++) {
      const x0 = (i + 0.5) / q, y0 = (j + 0.5) / q;
      let R = 0, G = 0, B = 0, A = 0;
      for (let k = 0; k < sTaps; k++) {
        const off = sm ? (k / (sTaps - 1) - 0.5) * sm.len : 0;
        const m = avoid.length ? keep(x0, y0) : 0;
        // flips mirror the pattern into another corner without changing the style
        let x = (fx ? W - x0 : x0) + (sm ? Math.cos(sm.a) * off : 0), y = (fy ? H - y0 : y0) + (sm ? Math.sin(sm.a) * off : 0);
        // domain warp (double warp for marble = liquid folds)
        let wx = noise.fbm(x * st.freq, y * st.freq), wy = noise.fbm(x * st.freq + 31.7, y * st.freq + 17.3);
        if (st.double) { const qx = wx, qy = wy; wx = noise.fbm(x * st.freq + 2.1 * qx + 5.2, y * st.freq + 2.1 * qy + 1.3); wy = noise.fbm(x * st.freq + 2.1 * qx + 8.3, y * st.freq + 2.1 * qy + 2.8); }
        x += wx * st.warp * 2; y += wy * st.warp * 2;
        // paint sources in order, each over the last, so overlapping strokes keep their own rims
        let cr = 0, cg = 0, cb = 0, ca = 0;
        for (const s of st.sources) {
          const v = s.field(x, y) - m * 1.4; if (v <= 0) continue;
          const c = sample(pals[s.pal], v, s.hard), a = smooth(0, st.fade ?? 0.3, v);
          cr = c[0] * a + cr * (1 - a); cg = c[1] * a + cg * (1 - a); cb = c[2] * a + cb * (1 - a); ca = a + ca * (1 - a);
        }
        if (ca > 0) { R += cr; G += cg; B += cb; A += ca; }
      }
      const p = (j * lw + i) * 4; const a = A / sTaps;
      if (A > 0) { d[p] = R / A; d[p + 1] = G / A; d[p + 2] = B / A; }  // un-premultiply
      d[p + 3] = 255 * a;
    }
    lc.putImageData(img, 0, 0);

    canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + "px"; canvas.style.height = H + "px";
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = `rgb(${bg})`; ctx.fillRect(0, 0, canvas.width, canvas.height);
    // ambient violet wash at the edges, present on almost every reference screen
    if (st.haze || o.haze) {
      const S = Math.sqrt(W * H) * dpr, hx = fx ? canvas.width : 0, hy = fy ? 0 : canvas.height;
      const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, S * 0.7);
      g.addColorStop(0, "rgba(89,81,201,.32)"); g.addColorStop(1, "rgba(89,81,201,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.filter = `blur(${st.blur * dpr}px)`;
    ctx.drawImage(low, 0, 0, canvas.width, canvas.height);
    // bloom: the refs glow into the dark around every shape
    ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = st.bloom ?? 0.55;
    ctx.filter = `blur(${st.blur * dpr * 4 + 6 * dpr}px)`;
    ctx.drawImage(low, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; ctx.filter = "none";

    // film grain (monochrome), the refs show it clearly on the dark areas
    const amt = o.grain ?? 14, gi = ctx.getImageData(0, 0, canvas.width, canvas.height), gd = gi.data, gr = rng(seed + 99);
    for (let p = 0; p < gd.length; p += 4) { const n = (gr() - 0.5) * 2 * amt; gd[p] += n; gd[p + 1] += n; gd[p + 2] += n; }
    ctx.putImageData(gi, 0, 0);
  }

  // mount(stage, style, opts): fills a positioned container with a lava canvas behind its content.
  // opts: seed, flipX, flipY, tone ("warm"|"cool", drops), avoid: [selectors|elements] kept clear of lava, pad.
  function mount(stage, style, o = {}) {
    const W = stage.clientWidth, H = stage.clientHeight, sr = stage.getBoundingClientRect();
    if (!W || !H) return null;   // hidden container: nothing to paint
    let cv = stage.querySelector(":scope > canvas.lava");
    if (!cv) { cv = document.createElement("canvas"); cv.className = "lava"; stage.prepend(cv); }
    const avoid = (o.avoid || []).flatMap((a) => (typeof a === "string" ? [...stage.querySelectorAll(a)] : [a]))
      .flatMap((el) => {
        // measure the text itself (each line box), not the full-width block, so lava can sit beside a ragged line
        const rg = document.createRange(); rg.selectNodeContents(el);
        const boxes = [...rg.getClientRects()].filter((b) => b.width > 1 && b.height > 1);
        const own = el.getBoundingClientRect(), hasText = boxes.length && !/^(TABLE|IMG|CANVAS|SVG)$/i.test(el.tagName);
        return (hasText ? boxes : [own]).map((b) => ({ x: b.left - sr.left, y: b.top - sr.top, w: b.width, h: b.height }));
      });
    lava(cv, style, { ...o, w: W, h: H, avoid, bg: o.bg ?? getComputedStyle(stage).backgroundColor, dpr: o.dpr ?? Math.max(2, window.devicePixelRatio || 1) });
    return cv;
  }

  return { lava, mount, STYLES, PAL };
})();
if (typeof window !== "undefined") window.LAVA = LAVA;
