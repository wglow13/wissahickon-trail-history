/* Shared engine for the leader's tool and the trail version:
   distances and directions, terrain, map tiles, trail routing, troop movements, route reports. */
const WK = (() => {
  'use strict';
  const RAD = Math.PI / 180, MI = 1609.344, FT = 3.28084;

  // ---------- distance and direction (points are [lat, lon])
  function dist(a, b) {
    const f1 = a[0] * RAD, f2 = b[0] * RAD, dl = (b[1] - a[1]) * RAD, df = f2 - f1;
    const h = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
    return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function bearing(a, b) {
    const f1 = a[0] * RAD, f2 = b[0] * RAD, dl = (b[1] - a[1]) * RAD;
    const y = Math.sin(dl) * Math.cos(f2), x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
    return (Math.atan2(y, x) / RAD + 360) % 360;
  }
  const DIRS = ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast', 'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'];
  const ABBR = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const slot = d => Math.round((((d % 360) + 360) % 360) / 22.5) % 16;
  const dir = d => DIRS[slot(d)], abbr = d => ABBR[slot(d)];
  function far(m) {
    const ft = m * FT, mi = m / MI;
    if (ft < 1000) { const s = ft < 200 ? 10 : 50; return Math.max(s, Math.round(ft / s) * s) + ' feet'; }
    if (mi < 0.95) return mi.toFixed(1) + ' mile';
    return mi.toFixed(1).replace('.0', '') + (mi.toFixed(1) === '1.0' ? ' mile' : ' miles');
  }
  function side(rel) { // direction relative to the way you're walking
    const r = ((rel % 360) + 360) % 360;
    return r < 30 || r > 330 ? 'straight ahead' : r < 150 ? (r < 65 ? 'ahead on your right' : r > 115 ? 'behind you on the right' : 'on your right')
      : r <= 210 ? 'behind you' : (r > 295 ? 'ahead on your left' : r < 245 ? 'behind you on the left' : 'on your left');
  }

  // ---------- a walked line
  class Line {
    constructor(pts) {
      this.p = pts; this.c = [0];
      for (let i = 1; i < pts.length; i++) this.c.push(this.c[i - 1] + dist(pts[i - 1], pts[i]));
      this.len = this.c[this.c.length - 1];
    }
    seg(m) { let a = 0, b = this.c.length - 1; while (b - a > 1) { const k = (a + b) >> 1; if (this.c[k] <= m) a = k; else b = k; } return a; }
    at(m) {
      m = Math.max(0, Math.min(this.len, m)); const i = this.seg(m), a = this.p[i], b = this.p[i + 1] || a, l = (this.c[i + 1] - this.c[i]) || 1, t = (m - this.c[i]) / l;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    brg(m) { return bearing(this.at(m - 18), this.at(m + 18)); }
    /* every place the line comes within r metres of q, one entry per pass */
    passes(q, r = 1e9, gap = 500) {
      const k = Math.cos(q[0] * RAD) * 111320, out = []; let best = null;
      for (let i = 0; i + 1 < this.p.length; i++) {
        const a = this.p[i], b = this.p[i + 1], ax = (a[1] - q[1]) * k, ay = (a[0] - q[0]) * 111133, dx = (b[1] - a[1]) * k, dy = (b[0] - a[0]) * 111133, L = dx * dx + dy * dy;
        const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy), m = this.c[i] + (this.c[i + 1] - this.c[i]) * t;
        if (d > r) continue;
        if (!best || m - best.last > gap) { if (best) out.push(best); best = { d, m, last: m }; }
        else if (d < best.d) { best.d = d; best.m = m; }
        best.last = m;
      }
      if (best) out.push(best);
      return out;
    }
    near(q) { return this.passes(q, 1e9, 1e12)[0]; }
    slice(a, b) { const o = [this.at(a)]; for (let i = 0; i < this.p.length; i++) if (this.c[i] > a && this.c[i] < b) o.push(this.p[i]); o.push(this.at(b)); return o; }
  }

  // ---------- loading
  let base = 'data/';
  const setBase = b => { base = b; };
  let onBytes = null; // set while the page starts, to show how much has arrived
  const onLoad = f => { onBytes = f; };
  async function bytes(f) {
    const r = await fetch(base + f); if (!r.ok) throw new Error(f + ' ' + r.status);
    if (!onBytes || !r.body || !r.body.getReader) return r.arrayBuffer();
    const g = r.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await g.read(); if (done) break; parts.push(value); n += value.length; if (onBytes) onBytes(value.length); }
    const o = new Uint8Array(n); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o.buffer;
  }
  const getBuf = bytes, getJSON = async f => JSON.parse(new TextDecoder().decode(await bytes(f)));
  const gunzip = b => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  /* packed data: a gzip file, or the same thing as text inside JSON where only common file types are served */
  async function unpack(f) {
    if (!/\.json$/.test(f)) return gunzip(await getBuf(f));
    const s = atob((await getJSON(f)).gz), u = new Uint8Array(s.length); for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i);
    return gunzip(u);
  }

  // ---------- terrain: one packed grid that feeds the 3D view, hill shading and the elevation profile
  function decodeGrid(ab) {
    const n = new DataView(ab).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 4, n)));
    let o = 4 + n; const hi = new Uint16Array(ab, o, h.big); o += h.big * 2; o += (4 - (h.big * 2) % 4) % 4;
    const lo = new Uint8Array(ab, o, h.w * h.h), q = new Int16Array(h.w * h.h), w = h.w; let b = 0, i = 0;
    for (let y = 0; y < h.h; y++) for (let x = 0; x < w; x++, i++) {
      let z = lo[i]; if (z === 255) z = hi[b++];
      const r = z & 1 ? -((z + 1) >> 1) : z >> 1;
      q[i] = r + (y ? (x ? q[i - 1] + q[i - w] - q[i - w - 1] : q[i - w]) : (x ? q[i - 1] : 0));
    }
    return { z: h.z, ox: h.ox, oy: h.oy, w, h: h.h, step: h.step, q };
  }
  function half(g) {
    const w = g.w >> 1, h = g.h >> 1, q = new Int16Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 2 * y * g.w + 2 * x; q[y * w + x] = (g.q[i] + g.q[i + 1] + g.q[i + g.w] + g.q[i + g.w + 1]) >> 2; }
    return { z: g.z - 1, ox: g.ox / 2, oy: g.oy / 2, w, h, step: g.step, q };
  }
  const px = (lon, z) => (lon + 180) / 360 * 512 * 2 ** z;
  const py = (lat, z) => (1 - Math.log(Math.tan(lat * RAD) + 1 / Math.cos(lat * RAD)) / Math.PI) / 2 * 512 * 2 ** z;
  class Dem {
    constructor(area, valley) { this.a = area; this.v = valley; this.mip = { [area.z]: area }; }
    static async load(area, valley) { const g = await Promise.all([area, valley].filter(Boolean).map(async f => decodeGrid(await unpack(f)))); return new Dem(g[0], g[1]); }
    static sample(g, x, y) {
      x = Math.max(0, Math.min(g.w - 1.001, x - g.ox - .5)); y = Math.max(0, Math.min(g.h - 1.001, y - g.oy - .5));
      const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * g.w + i, q = g.q;
      return ((q[k] * (1 - u) + q[k + 1] * u) * (1 - v) + (q[k + g.w] * (1 - u) + q[k + g.w + 1] * u) * v) * g.step;
    }
    inV(x, y) { const g = this.v; return g && x > g.ox + 1 && x < g.ox + g.w - 2 && y > g.oy + 1 && y < g.oy + g.h - 2; }
    elev(p) { if (this.v) { const x = px(p[1], this.v.z), y = py(p[0], this.v.z); if (this.inV(x, y)) return Dem.sample(this.v, x, y); } return Dem.sample(this.a, px(p[1], this.a.z), py(p[0], this.a.z)); }
    level(z) { let k = this.a.z; while (k > z) { if (!this.mip[k - 1]) this.mip[k - 1] = half(this.mip[k]); k--; } return this.mip[k]; }
    async tile(z, x, y) {
      const S = 512, d = new Uint8ClampedArray(S * S * 4), X = x * S, Y = y * S, v = this.v;
      const exact = v && z === v.z && X >= v.ox && Y >= v.oy && X + S <= v.ox + v.w && Y + S <= v.oy + v.h ? v : z <= this.a.z ? this.level(z) : null;
      let o = 0;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++, o += 4) {
        let e;
        if (exact) { const gx = Math.max(0, Math.min(exact.w - 1, X + i - exact.ox)), gy = Math.max(0, Math.min(exact.h - 1, Y + j - exact.oy)); e = exact.q[gy * exact.w + gx] * exact.step; }
        else { const f = 2 ** (this.a.z - z); e = Dem.sample(this.a, (X + i + .5) * f, (Y + j + .5) * f); }
        const t = e + 32768; d[o] = t >> 8; d[o + 1] = t & 255; d[o + 2] = (t - Math.floor(t)) * 256; d[o + 3] = 255;
      }
      return createImageBitmap(new ImageData(d, S, S), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    }
    /* bare-ground line of sight between two places */
    sight(a, b) {
      const L = dist(a, b), ea = this.elev(a) + 1.7, eb = this.elev(b) + 6, n = Math.max(8, Math.min(400, Math.round(L / 20))); let worst = 0, at = 0;
      for (let i = 1; i < n; i++) {
        const t = i / n, m = t * L; if (m < 25 || L - m < 40) continue;
        const e = this.elev([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) + t * (1 - t) * L * L / (2 * 6371008) * .87, over = e - (ea + (eb - ea) * t);
        if (over > worst) { worst = over; at = m; }
      }
      return { clear: worst <= 0, over: worst, at };
    }
    profile(line, step = 12) {
      const n = Math.max(2, Math.round(line.len / step)), raw = [], m = [];
      for (let i = 0; i <= n; i++) { m.push(line.len * i / n); raw.push(this.elev(line.at(m[i]))); }
      const e = raw.map((_, i) => { let s = 0, c = 0; for (let k = -3; k <= 3; k++) if (raw[i + k] !== undefined) { s += raw[i + k]; c++; } return s / c; });
      let up = 0, ref = e[0]; const cum = [0];
      for (let i = 1; i < e.length; i++) { if (e[i] > ref + 2) { up += e[i] - ref; ref = e[i]; } else if (e[i] < ref - 2) ref = e[i]; cum.push(up); }
      return { m, e, up, cum, lo: Math.min(...e), hi: Math.max(...e) };
    }
  }

  // ---------- map tiles, sixteen to a picture
  function tileStore(name) {
    const KEEP = 5, cache = new Map(); let index = null;
    const open = k => {
      let v = cache.get(k); if (v) cache.delete(k); else { v = getBuf(`${name}/${k}.webp`).then(b => createImageBitmap(new Blob([b], { type: 'image/webp' }))); v.catch(() => cache.delete(k)); }
      cache.set(k, v);
      if (cache.size > KEEP) { const [o, q] = cache.entries().next().value; cache.delete(o); q.then(b => setTimeout(() => b.close(), 5000), () => {}); }
      return v;
    };
    return async (z, x, y) => {
      const ix = await (index = index || getJSON(`${name}/index.json`));
      for (let u = 0; u < 4; u++) { // where there's no picture at this zoom, enlarge the one above it
        const X = x >> u, Y = y >> u, k = `${z - u}-${X >> 2}-${Y >> 2}`; if (!((ix[k] || 0) >> ((Y & 3) * 4 + (X & 3)) & 1)) continue;
        const s = 512 >> u, m = (1 << u) - 1, at = [(X & 3) * 512 + (x & m) * s, (Y & 3) * 512 + (y & m) * s, s, s], b = await open(k);
        return u ? createImageBitmap(b, ...at, { resizeWidth: 512, resizeHeight: 512, resizeQuality: 'high' }) : createImageBitmap(b, ...at);
      }
      return null;
    };
  }
  let blank = null;
  function protocol(ml, dem, stores) {
    const st = Object.fromEntries(stores.map(n => [n, tileStore(n)]));
    ml.addProtocol('wk', async r => {
      const [kind, z, x, y] = r.url.slice(5).split('/'); 
      if (kind === 'dem') return { data: await dem.tile(+z, +x, +y) };
      const d = await st[kind](+z, +x, +y);
      if (!d) { blank = blank || new ImageData(1, 1); return { data: await createImageBitmap(blank) }; }
      return { data: d };
    });
  }

  // ---------- trails and streets
  const isTrail = c => c >= 10;
  function decodeNet(d) {
    return d.w.map(w => {
      let a = w[3], b = w[4]; const p = [[a, b]];
      for (let i = 5; i < w.length; i += 2) { a += w[i]; b += w[i + 1]; p.push([a, b]); }
      return { c: w[0], n: d.n[w[1]], f: w[2], p };
    });
  }
  const LAT0 = 40, LON0 = -75.2, U = 1e5;
  const toLL = q => [LAT0 + q[0] / U, LON0 + q[1] / U], toXY = q => [LON0 + q[1] / U, LAT0 + q[0] / U];
  function netGeo(ways) {
    const f = [];
    for (const w of ways) {
      const g = w.p.map(q => [+(LON0 + q[1] / U).toFixed(5), +(LAT0 + q[0] / U).toFixed(5)]);
      const blaze = w.c === 11 ? (/Orange/.test(w.n) ? 'orange' : /White/.test(w.n) ? 'white' : /Yellow/.test(w.n) ? 'yellow' : 'lavender') : '';
      f.push({ type: 'Feature', properties: { c: w.c, n: w.n.replace(/;.*/, ''), b: w.f & 1, x: w.f & 4 ? 1 : 0, z: blaze }, geometry: { type: 'LineString', coordinates: g } });
    }
    return { type: 'FeatureCollection', features: f };
  }
  class Router {
    constructor(ways) {
      const id = new Map(), nx = [], ny = [], E = [];
      const node = q => { const k = (q[0] + 50000) * 100000 + (q[1] + 50000); let i = id.get(k); if (i === undefined) { i = nx.length; id.set(k, i); nx.push(q[0]); ny.push(q[1]); } return i; };
      for (const w of ways) { if (w.f & 2 || w.c === 0) continue; for (let i = 1; i < w.p.length; i++) { const a = node(w.p[i - 1]), b = node(w.p[i]); if (a !== b) E.push([a, b, dist(toLL(w.p[i - 1]), toLL(w.p[i])), w]); } }
      this.nx = nx; this.ny = ny; this.E = E;
      const deg = new Uint32Array(nx.length + 1); for (const e of E) { deg[e[0] + 1]++; deg[e[1] + 1]++; }
      for (let i = 1; i < deg.length; i++) deg[i] += deg[i - 1];
      const at = deg.slice(), adj = new Uint32Array(E.length * 2); E.forEach((e, i) => { adj[at[e[0]]++] = i; adj[at[e[1]]++] = i; });
      this.st = deg; this.adj = adj;
      this.grid = new Map(); const G = this.G = 200;
      E.forEach((e, i) => { const x0 = Math.min(nx[e[0]], nx[e[1]]), x1 = Math.max(nx[e[0]], nx[e[1]]), y0 = Math.min(ny[e[0]], ny[e[1]]), y1 = Math.max(ny[e[0]], ny[e[1]]);
        for (let a = Math.floor(x0 / G); a <= Math.floor(x1 / G); a++) for (let b = Math.floor(y0 / G); b <= Math.floor(y1 / G); b++) { const k = a * 4096 + b; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(i); } });
    }
    static w(c, f) { return (c >= 10 ? 1 : c === 5 ? 1.1 : c === 4 ? 1.25 : c === 3 ? 1.5 : 1.9) * (f & 4 ? 3 : 1); }
    snap(p, max = 70) {
      const X = (p[0] - LAT0) * U, Y = (p[1] - LON0) * U, G = this.G, k = Math.cos(p[0] * RAD), r = Math.ceil(max / 1.11 / G), a0 = Math.floor(X / G), b0 = Math.floor(Y / G); let best = null;
      for (let a = a0 - r; a <= a0 + r; a++) for (let b = b0 - r; b <= b0 + r; b++) for (const i of this.grid.get(a * 4096 + b) || []) {
        const e = this.E[i], ax = this.nx[e[0]] - X, ay = (this.ny[e[0]] - Y) * k, dx = this.nx[e[1]] - this.nx[e[0]], dy = (this.ny[e[1]] - this.ny[e[0]]) * k, L = dx * dx + dy * dy, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L));
        const d = Math.hypot(ax + t * dx, ay + t * dy) * 1.112 * (e[3].c >= 10 ? 1 : 1.35);
        if (d <= max && (!best || d < best.d)) best = { d, e: i, t, p: toLL([this.nx[e[0]] + dx * t, this.ny[e[0]] + (this.ny[e[1]] - this.ny[e[0]]) * t]), c: e[3].c, n: e[3].n };
      }
      return best;
    }
    path(A, B) {
      const { E, nx, ny, st, adj } = this, ea = E[A.e], eb = E[B.e];
      if (A.e === B.e) return [A.p, B.p];
      const T = B.p, g = new Map(), from = new Map(), done = new Set(), heap = [], cost = e => e[2] * Router.w(e[3].c, e[3].f);
      const push = (f, n) => { let i = heap.push([f, n]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
      const h = n => dist(toLL([nx[n], ny[n]]), T);
      const relax = (n, d, p) => { if (d < (g.has(n) ? g.get(n) : 1e18)) { g.set(n, d); from.set(n, p); push(d + h(n), n); } };
      relax(ea[0], cost(ea) * A.t, -1); relax(ea[1], cost(ea) * (1 - A.t), -1);
      const endc = { [eb[0]]: cost(eb) * B.t, [eb[1]]: cost(eb) * (1 - B.t) }; let bestN = -1, bestD = 1e18, steps = 0;
      while (heap.length) {
        const [f, n] = pop(); if (f >= bestD) break; if (done.has(n)) continue; done.add(n); if (++steps > 90000) break;
        if (n in endc) { const d = g.get(n) + endc[n]; if (d < bestD) { bestD = d; bestN = n; } }
        for (let i = st[n]; i < st[n + 1]; i++) { const e = E[adj[i]], m = e[0] === n ? e[1] : e[0]; if (!done.has(m)) relax(m, g.get(n) + cost(e), n); }
      }
      if (bestN < 0) return null;
      const o = [B.p]; let n = bestN; while (n !== -1) { o.push(toLL([nx[n], ny[n]])); n = from.get(n); } o.push(A.p); return o.reverse();
    }
  }

  // ---------- walking time
  const PACE = { trail: 2.2, road: 3.0, climb: 0.1 }; // miles an hour, and minutes per metre climbed
  function timing(line, prof, router, pace) {
    const P = { ...PACE, ...pace }, n = prof.m.length, t = [0]; let trail = 0, road = 0;
    for (let i = 1; i < n; i++) {
      const d = prof.m[i] - prof.m[i - 1], s = router && router.snap(line.at((prof.m[i] + prof.m[i - 1]) / 2), 25), slow = !s || (s.c >= 11 && s.c !== 13);
      if (slow) trail += d; else road += d;
      t.push(t[i - 1] + d / MI / (slow ? P.trail : P.road) * 60 + (prof.cum[i] - prof.cum[i - 1]) * P.climb);
    }
    return { t, total: t[n - 1], trail, road, at: m => { const x = m / line.len * (n - 1), i = Math.max(0, Math.min(n - 2, Math.floor(x))); return t[i] + (t[i + 1] - t[i]) * (x - i); } };
  }

  // ---------- troop movements
  class Battle {
    constructor(b) {
      Object.assign(this, b);
      for (const u of this.units) { const l = u.path[u.path.length - 1]; u.exit = l[0] > 40.15 || l[0] < 40.0085 || l[1] < -75.325; }
    }
    pos(u, t) {
      const p = u.path; if (t < p[0][2]) return u.arm === 'fort' || u.arm === 'hq' ? p[0] : null;
      const l = p[p.length - 1]; if (t >= l[2]) return (u.exit && t > l[2] + 1) || (u.end === 'captured' && t > l[2] + 25) || (u.ghost && t > l[2] + 700) || ((u.disputed || u.tmp) && t > l[2]) ? null : l;
      let a = 0, b = p.length - 1; while (b - a > 1) { const k = (a + b) >> 1; if (p[k][2] <= t) a = k; else b = k; }
      const A = p[a], B = p[b], f = B[2] > A[2] ? (t - A[2]) / (B[2] - A[2]) : 0; return [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, t, A[0] !== B[0] || A[1] !== B[1]];
    }
    /* mpp is metres per screen pixel: units in the same spot are nudged apart so each can be read */
    unitsGeo(t, mpp = 0) {
      const f = [], put = [], NUDGE = [[0, 0], [0, 14], [0, -14], [0, 28], [25, 0], [-25, 0], [0, -28], [25, 14], [-25, 14], [25, -14], [0, 42]];
      for (const u of this.units) { const p0 = this.pos(u, t); let p = p0; if (p0 && mpp) { const x = p0[1] * 85300 / mpp, y = -p0[0] * 111133 / mpp; for (const [a, b] of NUDGE) if (!put.some(q => Math.abs(q[0] - x - a) < 23 && Math.abs(q[1] - y - b) < 13)) { put.push([x + a, y + b]); p = [p0[0] - b * mpp / 111133, p0[1] + a * mpp / 85300]; break; } } if (p) f.push({ type: 'Feature', properties: { id: u.id, name: u.disputed ? 'Disputed advance' : u.name, icon: `u-${u.side}-${u.ghost ? 'ghost' : u.disputed ? 'disp' : u.arm}`, side: u.side, k: u.arm === 'hq' ? 9 : u.arm === 'fort' ? 8 : 1 }, geometry: { type: 'Point', coordinates: [p[1], p[0]] } }); }
      return { type: 'FeatureCollection', features: f };
    }
    tracksGeo(t, since) {
      const f = [];
      for (const u of this.units) {
        if (u.ghost) continue; const p = u.path, now = this.pos(u, t); if (!now) continue; let cur = null, q = -1;
        const add = (pt, k) => { if (k !== q || !cur) { const last = cur && cur[cur.length - 1]; cur = last ? [last] : []; q = k; f.push({ type: 'Feature', properties: { side: u.side, q: u.disputed ? 2 : k, id: u.id }, geometry: { type: 'LineString', coordinates: cur } }); } cur.push([pt[1], pt[0]]); };
        for (let i = 0; i < p.length && p[i][2] <= t; i++) if (p[i][2] >= since) { if (!cur && i) { const s = this.pos(u, since); if (s) add(s, u.q[i]); } add(p[i], u.q[i]); }
        if (cur) { const k = p.findIndex(z => z[2] > t); add(now, k > 0 ? u.q[k] : q); }
      }
      return { type: 'FeatureCollection', features: f.filter(x => x.geometry.coordinates.length > 1) };
    }
    scene(t) { let s = null; for (const x of this.scenes) if (t >= x.t0 - .01 && t <= x.t1) s = x; return s; }
    clock(t) { return clock(this.base, t); }
  }
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function clock(base, t) {
    const [y, m, d] = base.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, d, 0, Math.round(t))), h = x.getUTCHours(), mi = x.getUTCMinutes();
    return { day: MON[x.getUTCMonth()] + ' ' + x.getUTCDate(), time: `${h % 12 || 12}:${String(mi).padStart(2, '0')} ${h < 12 ? 'a.m.' : 'p.m.'}`, h, ymd: [x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()] };
  }
  /* sunrise and sunset in minutes after midnight, by the sun's own time at this longitude */
  function sun(y, m, d, lat = 40.06) {
    const N = Math.floor(275 * m / 9) - Math.floor((m + 9) / 12) * (1 + Math.floor((y - 4 * Math.floor(y / 4) + 2) / 3)) + d - 30;
    const B = 2 * Math.PI / 365 * (N - 81), eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B), g = 2 * Math.PI / 365 * (N - 1);
    const dec = .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g) - .002697 * Math.cos(3 * g) + .00148 * Math.sin(3 * g), la = lat * RAD;
    const H = a => Math.acos((Math.sin(a * RAD) - Math.sin(la) * Math.sin(dec)) / (Math.cos(la) * Math.cos(dec))) / RAD * 4, noon = 720 - eot;
    return { dawn: noon - H(-6), rise: noon - H(-.833), set: noon + H(-.833), dusk: noon + H(-6) };
  }

  // ---------- what's near, and the written report
  function point(from, story, heading) {
    const d = dist(from, story.at), b = bearing(from, story.at);
    return { d, b, here: d < 45, text: d < 45 ? 'You’re standing right by it.' : `Point ${dir(b)} (${Math.round(b)}°). It’s ${story.approx ? 'about ' : ''}${far(d)} away${heading == null ? '' : ', ' + side(b - heading)}.` };
  }
  function report(line, stories, { pass = 320, reach = 0, only = null } = {}) {
    const out = [];
    for (const s of stories) {
      if (only && !only.has(s.id)) continue;
      const ps = line.passes(s.at, pass);
      if (ps.length) { const b = ps.reduce((a, c) => c.d < a.d - 25 ? c : a); out.push({ s, m: b.m, d: b.d, on: true, again: ps.filter(x => x !== b).map(x => x.m) }); }
      else if (reach && ['germantown', 'whitemarsh', 'barrenhill'].includes(s.ev)) { const n = line.near(s.at); if (n.d <= reach) out.push({ s, m: n.m, d: n.d, on: false, again: [] }); }
    }
    return out.sort((a, b) => a.m - b.m || a.d - b.d);
  }

  // ---------- GPX
  function parseGPX(text) {
    const x = new DOMParser().parseFromString(text, 'application/xml'); if (x.querySelector('parsererror')) throw new Error('That file isn’t a readable GPX file.');
    const get = t => [...x.getElementsByTagNameNS('*', t)].map(n => [+n.getAttribute('lat'), +n.getAttribute('lon')]).filter(p => isFinite(p[0]) && isFinite(p[1]) && (p[0] || p[1]));
    let p = get('trkpt'); if (p.length < 2) p = get('rtept'); if (p.length < 2) throw new Error('That GPX file has no track or route in it.');
    const kid = t => { const n = x.getElementsByTagNameNS('*', t)[0]; return n && [...n.children].find(c => c.localName === 'name'); }, nm = kid('trk') || kid('rte') || kid('metadata'); return { name: nm ? nm.textContent.trim().slice(0, 80) : '', pts: thin(p, 2) };
  }
  function thin(p, min) { const o = [p[0]]; for (let i = 1; i < p.length; i++) if (dist(o[o.length - 1], p[i]) >= min || i === p.length - 1) o.push(p[i]); return o; }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function toGPX(name, pts, dem, wpts = []) {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Wissahickon history tool" xmlns="http://www.topografix.com/GPX/1/1">\n` +
      wpts.map(w => `<wpt lat="${w.p[0].toFixed(6)}" lon="${w.p[1].toFixed(6)}"><name>${esc(w.n)}</name></wpt>`).join('\n') +
      `\n<trk><name>${esc(name)}</name><trkseg>\n` + pts.map(p => `<trkpt lat="${p[0].toFixed(6)}" lon="${p[1].toFixed(6)}">${dem ? `<ele>${dem.elev(p).toFixed(1)}</ele>` : ''}</trkpt>`).join('\n') + '\n</trkseg></trk>\n</gpx>\n';
  }

  return { onLoad, MI, FT, dist, bearing, dir, abbr, far, side, Line, setBase, getJSON, getBuf, Dem, decodeGrid, gunzip, protocol, decodeNet, netGeo, Router, isTrail, timing, PACE, Battle, clock, sun, point, report, parseGPX, toGPX, thin, esc, toXY, MON };
})();
if (typeof module !== 'undefined') module.exports = WK;
