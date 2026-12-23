/* Trail version: what happened near you, which way to look, and how sure the story is.
   Everything runs on the phone. Your location is never sent anywhere. */
(() => {
  'use strict';
  const { MI, FT } = WK, $ = (s, r = document) => r.querySelector(s), root = document.documentElement;
  const INN = [40.05409, -75.21821], AREA = [-75.367, 39.976, -75.094, 40.178], VALLEY = [[-75.2385, 40.0395], [-75.2045, 40.0735]];
  const NEEDLE = -11.8; // a compass here points 11.8° west of true north (World Magnetic Model 2025, for 2027)
  const CACHE = 'wissahickon-trail';

  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'style') n.style.cssText = v; else if (k === 'checked' || k === 'selected' || k === 'disabled') n[k] = !!v; else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(4)) if (c != null && c !== false) n.append(c.nodeType ? c : String(c));
    return n;
  }
  const fill = (n, ...kids) => n.replaceChildren(...kids.flat(5).filter(c => c != null && c !== false));
  const svg = (inner, vb = '0 0 24 24', attrs = 'aria-hidden="true"') => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="${vb}" ${attrs}>${inner}</svg>`; return t.content.firstChild; };
  const IC = { back: '<path d="M15 5l-7 7 7 7"/>', layers: '<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/>', me: '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>', compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>' };
  const ic = k => svg(IC[k]);
  const calm = matchMedia('(prefers-reduced-motion:reduce)');

  // ---------- state, with small preferences kept on the phone
  const S = {
    tab: 'near', sel: null, loop: '', gps: 'off', ll: null, acc: 0, seenAt: 0, spot: null, pick: false, follow: false, compass: 'off', head: null, mile: null, met: new Set(), q: '', ev: [], cert: [],
    lay: { base: 'trail', old: true, pins: true, poi: true, montresor: 0, capitaine: 0, bonsall: 0 }, look: { size: 'm', theme: 'auto', long: false }, awake: false, off: { state: 'start', done: 0, total: 1 }
  };
  const KEY = 'wissahickon-trail';
  try { const p = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k of ['lay', 'look']) for (const j in p[k] || {}) if (S[k][j] !== undefined) S[k][j] = p[k][j]; S.loop = p.loop || ''; S.auto = !!p.gps; } catch (e) { /* fine without it */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ lay: S.lay, look: S.look, loop: S.loop, gps: S.auto })); } catch (e) { /* fine without it */ } };

  let C = null, byId = {}, srcById = {}, battles = {}, L = null, dem = null, net = null, land = null, poi = [], map = null, ready = false, meMk = null, spotMk = null, dark = null;
  const mq = matchMedia('(prefers-color-scheme:dark)');
  function theme() { const d = S.look.theme === 'dark' || (S.look.theme === 'auto' && mq.matches); root.dataset.size = S.look.size; if (d === dark) return; dark = d; root.dataset.mode = d ? 'dark' : 'light'; if (ready) { WM.clearIcons(map); map.setStyle(styleNow(), { diff: true }); map.once('idle', dress); } if (C) render(); }
  mq.addEventListener('change', theme);

  const CN = { documented: 'Documented', disputed: 'Disputed', legend: 'Legend' };
  const CW = { documented: 'Sources from the time, or careful histories built on them, agree on the main facts.', disputed: 'Sources contradict each other, or the main point rests on one later account.', legend: 'A story handed down, with nothing from the time to back it up.' };
  const cert = c => el('span', { class: 'cert ' + c }, el('i'), CN[c]);
  const pinName = (s, sel) => `p-${s.ev}-${s.cert}-${s.ev}${sel ? '-s' : ''}`;
  const iconCache = {}, icon = n => iconCache[n + dark] || (iconCache[n + dark] = WM.iconURL(n, dark));
  const undated = s => /^Undated/.test(s.date);
  function rich(t) {
    const f = document.createDocumentFragment(); let i = 0;
    t.replace(/\[\[([\w-]+)(?:\|([^\]]+))?\]\]/g, (m, id, lab, at) => { f.append(t.slice(i, at)); f.append(byId[id] ? el('button', { class: 'lk', onclick: () => open(id) }, lab || byId[id].title) : (lab || '')); i = at + m.length; return m; });
    f.append(t.slice(i)); return f;
  }
  function dial(deg, big) {
    let t = ''; for (let i = 0; i < 12; i++) if (i || !big) t += `<path class="t" d="M50 6v${i % 3 ? 5 : 9}" transform="rotate(${i * 30} 50 50)"/>`;
    return svg(`<circle class="r" cx="50" cy="50" r="47"/><g class="turn">${big ? t : ''}<text x="50" y="${big ? 17 : 18}">N</text><g class="ar" transform="rotate(${deg.toFixed(0)} 50 50)"><path class="a" d="M50 ${big ? 20 : 20}l13 25h-8v31h-10V45h-8z"/></g></g>`, '0 0 100 100', `class="dial${big ? ' big' : ''}" role="img" aria-label="Arrow pointing ${WK.dir(deg)}"`);
  }
  const turnTo = (n, deg) => { const a = $('.ar', n); if (a) { a.setAttribute('transform', `rotate(${deg.toFixed(0)} 50 50)`); n.setAttribute('aria-label', 'Arrow pointing ' + WK.dir(deg)); } };

  // ---------- messages on the map
  let noteT; function note(text, act, secs = 6) { const n = $('#notice'); fill(n, el('span', {}, text), act); n.hidden = false; clearTimeout(noteT); noteT = setTimeout(() => { n.hidden = true; }, secs * 1000); }

  // ---------- where you are
  const inReach = p => C.stories.some(s => WK.dist(p, s.at) < 3000);
  const ref = () => S.spot ? { p: S.spot, kind: 'spot' } : S.ll && inReach(S.ll) ? { p: S.ll, kind: 'gps' } : { p: INN, kind: S.ll ? 'far' : 'inn' };
  let watch = null;
  function startGPS(byHand) {
    if (!navigator.geolocation) { S.gps = 'none'; return render(); }
    if (watch != null) return; S.gps = 'looking'; S.follow = true; S.auto = true; keep();
    watch = navigator.geolocation.watchPosition(p => {
      const first = !S.ll; S.ll = [p.coords.latitude, p.coords.longitude]; S.acc = p.coords.accuracy || 0; S.seenAt = Date.now(); const was = S.gps; S.gps = 'on'; moved(first || was !== 'on');
    }, e => { if (e.code === 1) { stopGPS(); S.gps = 'denied'; S.auto = false; keep(); render(); } else if (S.gps !== 'on') { S.gps = 'looking'; S.slow = true; tick(); } }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 25000 });
    if (byHand) startCompass(true); else startCompass(false);
    render(); button();
  }
  function stopGPS() { if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; S.gps = 'off'; S.ll = null; S.follow = false; S.mile = null; if (meMk) { meMk.remove(); meMk = null; } if (ready) src('me', WM.FC); button(); }
  function moved(first) {
    drawMe(); const r = ref();
    if (first && r.kind === 'gps' && ready && S.follow) map[calm.matches ? 'jumpTo' : 'flyTo']({ center: [S.ll[1], S.ll[0]], zoom: Math.max(15.2, map.getZoom()), duration: 900, essential: true });
    else if (S.follow && ready && r.kind === 'gps' && !S.spot) map.easeTo({ center: [S.ll[1], S.ll[0]], duration: calm.matches ? 0 : 500, essential: true });
    if (r.kind === 'gps' && !S.spot) arrive(first);
    if (first) render(); else tick();
  }
  function arrive(first) { // a quiet word the first time you come up to a story, unless the list on screen already says so
    for (const s of C.stories) { if (!s.approx && !S.met.has(s.id) && WK.dist(S.ll, s.at) < 45) { S.met.add(s.id); if (!first && S.sel !== s.id && (S.tab !== 'near' || S.sel)) note('You’re at: ' + s.title, el('button', { class: 'lk', onclick: () => { $('#notice').hidden = true; open(s.id); } }, 'Read it'), 12); } }
  }
  function button() { const b = $('#locbtn'), on = S.gps === 'on' || S.gps === 'looking'; b.setAttribute('aria-pressed', String(on && S.follow)); b.setAttribute('aria-label', on ? 'Center the map on me' : 'Show where I am'); }

  // ---------- compass
  let raw = null, spin = 0;
  function onTurn(e) {
    let h = null; if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) h = e.webkitCompassHeading;
    else if (e.absolute && e.alpha != null) {
      const R = Math.PI / 180, a = e.alpha * R, b = (e.beta || 0) * R, g = (e.gamma || 0) * R;
      h = Math.abs(e.beta || 0) < 60 ? 360 - e.alpha : Math.atan2(-Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g), -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g)) / R; // held upright, use the way the camera faces
    }
    if (h == null) return; const turn = (screen.orientation && screen.orientation.angle) || 0; h = (h + turn + NEEDLE + 720) % 360;
    const x = Math.cos(h * Math.PI / 180), y = Math.sin(h * Math.PI / 180); raw = raw ? [raw[0] * .8 + x * .2, raw[1] * .8 + y * .2] : [x, y];
    if (S.compass !== 'on') { S.compass = 'on'; drawMe(); if (S.tab === 'near' && !S.sel) render(); else if (S.sel) aimBox(); }
    if (!spin) spin = requestAnimationFrame(() => { spin = 0; const d = (Math.atan2(raw[1], raw[0]) * 180 / Math.PI + 360) % 360; const from = S.head == null ? d : S.head; S.head = from + ((d - from + 540) % 360 - 180); root.style.setProperty('--hd', (-S.head).toFixed(1) + 'deg'); if (meMk) meMk.setRotation(S.head); });
  }
  const mayAsk = () => typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';
  function startCompass(byHand) {
    if (typeof DeviceOrientationEvent === 'undefined' || S.compass === 'on') return;
    const listen = () => { addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', onTurn); };
    if (!mayAsk()) return listen(); if (!byHand) { S.compass = 'ask'; return; }
    DeviceOrientationEvent.requestPermission().then(r => { if (r === 'granted') listen(); else { S.compass = 'no'; render(); } }).catch(() => { S.compass = 'ask'; render(); });
  }

  // ---------- keep the screen on
  let lock = null; async function awake(on, quiet) { S.awake = on; if (!quiet) render(); try { if (on && navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); else if (lock) { await lock.release(); lock = null; } } catch (e) { S.awake = false; note('This phone won’t let the page keep the screen on.'); render(); } }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.awake) awake(true, true); });

  // ---------- tabs
  const TABS = [['near', 'Near me'], ['loops', 'Loops'], ['stories', 'Stories'], ['read', 'History']];
  function tabs() { const t = $('#tabs'); fill(t, TABS.map(([k, n]) => el('button', { type: 'button', role: 'tab', id: 'tab-' + k, 'aria-selected': String(S.tab === k), 'aria-controls': 'view', tabindex: S.tab === k ? 0 : -1, onclick: () => go(k), onkeydown: e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { const i = TABS.findIndex(x => x[0] === k), j = TABS[(i + d + TABS.length) % TABS.length][0]; go(j); $('#tab-' + j).focus(); } } }, n))); }
  let where = ''; const mark = k => { if (where !== k) { where = k; location.hash = k; } };
  function follow() { const k = decodeURIComponent(location.hash.slice(1)); if (!k || k === where) return false; where = k; if (byId[k]) { open(k); return true; } if (k === 'about' || TABS.some(t => t[0] === k)) { go(k); return true; } return false; }
  function go(k) { S.tab = k; close(true); mark(k); tabs(); render(); $('#view').scrollTop = 0; }
  function render() { if (!C) return; const v = $('#view'), y = v.scrollTop; fill(v, { near: viewNear, loops: viewLoops, stories: viewStories, read: viewRead, about: viewAbout }[S.tab]()); v.scrollTop = y; }

  // ---------- near me
  function around() {
    const { p } = ref(), a = C.stories.map(s => ({ s, d: WK.dist(p, s.at), b: WK.bearing(p, s.at) })).sort((x, y) => x.d - y.d), r = Math.max(45, Math.min(80, S.spot ? 45 : S.acc));
    const here = a.filter(x => x.d <= r).sort((x, y) => y.s.w - x.s.w), rest = a.filter(x => x.d > r); let close = rest.filter(x => x.d <= 900).slice(0, 10); if (close.length < 4) close = rest.slice(0, 5);
    return { here, close, far: rest.filter(x => !close.includes(x) && x.s.t && x.s.w >= 4).slice(0, 7) };
  }
  const away = x => [el('strong', {}, WK.far(x.d)), ' ' + WK.dir(x.b)];
  const nearRow = x => el('li', { 'data-id': x.s.id }, el('button', { type: 'button', onclick: () => open(x.s.id) }, dial(x.b), el('b', {}, x.s.title), el('span', { class: 'd' }, away(x))));
  const sign = n => [n.here, n.close, n.far].map(a => a.map(x => x.s.id).join()).join('|') + ref().kind + S.gps + S.compass + (L ? L.id : '');
  let shown = '', touched = 0;
  function viewNear() {
    const n = around(), r = ref(); shown = sign(n);
    return [gpsBox(r), L ? el('div', { id: 'prog', class: 'gps' }, progText()) : null,
      n.here.length ? el('div', { class: 'here' }, el('p', { class: 'when2' }, r.kind === 'gps' ? 'You’re here' : r.kind === 'spot' ? 'At the spot you picked' : 'At the inn'), n.here.slice(0, 1).map(x => [el('h2', {}, x.s.title), el('p', { class: 'meta1', style: 'margin:0 0 .4rem' }, el('span', {}, x.s.date), cert(x.s.cert)), el('p', { style: 'margin:0 0 .6rem' }, x.s.s), el('button', { class: 'btn', type: 'button', onclick: () => open(x.s.id) }, 'More about this')]), n.here.length > 1 ? el('p', { style: 'margin:.8rem 0 0' }, 'Also here: ', n.here.slice(1).map((x, i) => [i ? ', ' : '', el('button', { class: 'lk', type: 'button', onclick: () => open(x.s.id) }, x.s.title)])) : null) : null,
      el('h3', { style: 'margin-top:.2rem' }, 'Close by'), el('ul', { class: 'near' }, n.close.map(nearRow)),
      n.far.length ? [el('h3', {}, 'Farther off, from the battles'), el('ul', { class: 'near' }, n.far.map(nearRow))] : null];
  }
  function gpsBox(r) {
    const live = S.gps === 'on' || S.gps === 'looking', sw = (n, on, f) => el('button', { class: 'chip', type: 'button', 'aria-pressed': String(on), onclick: f }, n);
    const compass = live ? [el('div', { class: 'chips', style: 'margin:.55rem 0 0' }, S.compass === 'ask' ? sw('Turn on compass', false, () => startCompass(true)) : null, navigator.wakeLock ? sw('Keep screen on', S.awake, () => awake(!S.awake)) : null), el('p', { class: 'small mute', style: 'margin:.45rem 0 0' }, S.compass === 'on' ? 'The arrows turn with your phone. Hold it flat. ' : 'North is at the top of each dial. ', el('button', { class: 'lk', type: 'button', onclick: pickSpot }, 'Look from another spot'))] : null;
    const spotBtn = el('button', { class: 'lk', type: 'button', onclick: pickSpot }, 'Pick a spot on the map');
    if (S.spot) return el('div', { class: 'gps' }, el('p', { class: 'fix wait2' }, el('i'), 'Measured from the spot you picked'), el('div', { class: 'btns', style: 'margin:0' }, el('button', { class: 'btn', type: 'button', onclick: dropSpot }, S.gps === 'on' ? 'Back to where I am' : 'Clear the spot'), el('button', { class: 'btn', type: 'button', onclick: pickSpot }, 'Pick another')));
    if (S.gps === 'off') return el('div', { class: 'gps' }, el('button', { class: 'btn main', type: 'button', style: 'width:100%', onclick: () => startGPS(true) }, ic('me'), 'Show where I am'), el('p', { class: 'small mute', style: 'margin:.6rem 0 0' }, 'Your location stays on your phone. For now this list is measured from Valley Green Inn. ', spotBtn, ' to look around from somewhere else.'));
    if (S.gps === 'denied') return el('div', { class: 'gps' }, el('p', { style: 'font-weight:600;margin-bottom:.3rem' }, 'Location is turned off for this page.'), el('p', { class: 'small' }, 'On an iPhone: Settings, Privacy & Security, Location Services, then your browser. On Android: tap the icon left of the address, then Permissions. Reload the page after that.'), el('p', { class: 'small mute' }, 'Until then this list is measured from Valley Green Inn. ', spotBtn, '.'));
    if (S.gps === 'none') return el('div', { class: 'gps' }, el('p', {}, 'This browser can’t tell the page where you are, so this list is measured from Valley Green Inn. ', spotBtn, '.'));
    if (S.gps === 'looking') return el('div', { class: 'gps' }, el('p', { class: 'fix wait2' }, el('i'), 'Looking for you…'), el('p', { class: 'small mute' }, 'This can take a minute or two under trees or with no signal. It’s quicker in the open.'), compass);
    if (r.kind === 'far') return el('div', { class: 'gps' }, el('p', { class: 'fix' }, el('i'), `You’re ${WK.far(WK.dist(S.ll, INN))} from Valley Green.`), el('p', { class: 'small mute' }, 'So this list is measured from the inn instead. ', spotBtn, ' to look around from somewhere else.'));
    return el('div', { class: 'gps' }, el('p', { class: 'fix', style: 'margin:0' }, el('i'), el('span', { id: 'acc' }, accText())), compass);
  }
  const accText = () => { const old = (Date.now() - S.seenAt) / 1000; if (old > 45) return `No new position for ${old < 90 ? 'a minute' : Math.round(old / 60) + ' minutes'}`; const f = S.acc * FT; return `Found you, to within about ${f < 100 ? Math.max(10, Math.round(f / 10) * 10) : Math.round(f / 50) * 50} feet`; };
  function tick() { // a new position: change the numbers in place, and only rebuild the list when its order changes
    if (S.sel) return aimBox(); if (S.tab === 'loops') { const p = $('#prog'); if (p) fill(p, progText()); return; } if (S.tab !== 'near' || !C) return;
    const n = around(), k = sign(n); if (k !== shown) { if (Date.now() - touched < 2500) return; return render(); }
    const a = $('#acc'); if (a) a.textContent = accText(); const g = $('#prog'); if (g) fill(g, progText());
    for (const x of [...n.close, ...n.far]) { const li = $(`.near li[data-id="${x.s.id}"]`); if (li) { fill($('.d', li), away(x)); turnTo($('.dial', li), x.b); } }
  }
  function pickSpot() { S.pick = true; S.follow = false; button(); note('Tap the map to look around from there.', el('button', { class: 'lk', onclick: () => { S.pick = false; $('#notice').hidden = true; } }, 'Never mind'), 30); if (ready) map.getCanvas().style.cursor = 'crosshair'; }
  function setSpot(p) { S.pick = false; $('#notice').hidden = true; map.getCanvas().style.cursor = ''; S.spot = p; if (spotMk) spotMk.remove(); spotMk = new maplibregl.Marker({ element: el('div', { class: 'spot' }), draggable: true }).setLngLat([p[1], p[0]]).addTo(map); spotMk.on('drag', () => { const l = spotMk.getLngLat(); S.spot = [l.lat, l.lng]; tick(); }); if (S.sel) aimBox(); else go('near'); }
  function dropSpot() { S.spot = null; if (spotMk) spotMk.remove(); spotMk = null; if (S.gps === 'on') { S.follow = true; moved(); } button(); render(); }

  // ---------- loops
  function useLoop(id) {
    const l = id && C.loops.find(x => x.id === id); L = l ? { ...l, line: new WK.Line(l.line) } : null; S.loop = l ? id : ''; S.mile = null; keep(); drawLoop(); if (L && S.gps !== 'on') fitLoop(); render();
  }
  function progress() {
    if (!L || !S.ll || ref().kind !== 'gps') return null; const ps = L.line.passes(S.ll, Math.max(45, Math.min(90, S.acc * 1.5)), 120);
    if (!ps.length) { const n = L.line.near(S.ll); return { off: n.d, b: WK.bearing(S.ll, L.line.at(n.m)) }; }
    let b = ps[0]; if (S.mile && Date.now() - S.mile.t < 9e5) { const cost = p => { const d = p.m - S.mile.m; return (d < -80 ? -3 * d : Math.abs(d)) + p.d * 2; }; b = ps.reduce((x, y) => cost(y) < cost(x) ? y : x); }
    S.mile = { m: b.m, t: Date.now() }; return { m: b.m, next: L.stops.find(s => s.mi * MI > b.m + 20), at: L.stops.find(s => Math.abs(s.mi * MI - b.m) <= 45) };
  }
  function progText() {
    const p = progress(), name = el('strong', {}, L.name); if (!p) return el('p', {}, name, ` is on the map. ${(L.line.len / MI).toFixed(1)} miles.`);
    if (p.off != null) return el('p', {}, name, `: you’re ${WK.far(p.off)} off the loop. It’s ${WK.dir(p.b)} of you.`);
    return el('p', {}, name, `: mile ${(p.m / MI).toFixed(1)} of ${(L.line.len / MI).toFixed(1)}. `, p.at ? `You’re at ${p.at.title}. ` : '', p.next ? `Next is ${p.next.title}, in ${WK.far(p.next.mi * MI - p.m)}.` : 'That was the last stop.');
  }
  function viewLoops() {
    const p = L && progress();
    return [el('h2', {}, 'Loops from Valley Green Inn'), C.loops.map(l => el('button', { class: 'rcard', type: 'button', 'aria-pressed': String(!!L && L.id === l.id), onclick: () => useLoop(L && L.id === l.id ? '' : l.id) }, el('b', {}, l.name), el('span', { class: 'mute' }, l.miles.toFixed(1) + ' miles'), el('span', { class: 'small' }, `${l.sub} About ${l.climb} feet of climbing and ${l.walk} minutes of walking, plus stops.`))),
      L ? [el('div', { id: 'prog', class: 'gps', style: 'margin-top:1rem' }, progText()), el('ol', { class: 'stops' }, L.stops.map((s, i) => el('li', { class: 'stop' + (p && p.next === s ? ' next' : ''), 'data-n': i + 1 }, el('header', {}, el('b', {}, s.title), el('span', { class: 'mute small' }, `Mile ${s.mi.toFixed(1)}`)), el('ul', {}, s.stories.map(id => el('li', {}, el('button', { class: 'lk', type: 'button', onclick: () => open(id) }, byId[id].title)))), el('button', { class: 'btn ghost small', type: 'button', style: 'min-height:40px', onclick: () => { S.follow = false; button(); fly(L.line.at(s.mi * MI), 16); } }, 'Show on the map')))), el('p', { class: 'small mute' }, 'Tap the loop again to take it off the map.')] : el('p', { class: 'mute' }, 'Tap one to put it on the map, with its stops in order.'),
      el('p', { class: 'small mute', style: 'margin-top:1rem' }, 'Walking times assume 2.2 miles an hour on trails and 3 on the Drive. The trails are rocky, and some are steep. In winter they can be icy.')];
  }

  // ---------- all the stories
  function viewStories() {
    const box = el('div'), chip = (key, k, n) => el('button', { class: 'chip', type: 'button', 'aria-pressed': String(S[key].includes(k)), onclick: e => { const i = S[key].indexOf(k); if (i < 0) S[key].push(k); else S[key].splice(i, 1); e.currentTarget.setAttribute('aria-pressed', String(i < 0)); list(); } }, n);
    function list() { const a = C.stories.filter(match).sort((x, y) => (undated(x) ? 9999 : x.y) - (undated(y) ? 9999 : y.y)), p = ref().p; fill(box, el('p', { class: 'small mute', role: 'status', style: 'margin:.2rem 0' }, a.length === C.stories.length ? `All ${a.length} stories, oldest first` : `${a.length} of ${C.stories.length} stories`), a.length ? el('ul', { class: 'rows' }, a.map(s => el('li', {}, el('button', { class: 'row', type: 'button', onclick: () => open(s.id) }, el('img', { src: icon(pinName(s)), alt: '' }), el('b', {}, s.title), el('span', { class: 'meta' }, el('span', {}, s.date), cert(s.cert), el('span', {}, WK.far(WK.dist(p, s.at)) + ' away')))))) : el('p', {}, 'Nothing matches. Try another word, or take off a filter.')); paint(); }
    list(); return [el('input', { type: 'search', value: S.q, placeholder: 'Search the stories', 'aria-label': 'Search the stories', oninput: e => { S.q = e.target.value.trim(); list(); } }), el('div', { class: 'chips', role: 'group', 'aria-label': 'What it’s about' }, C.events.map(e => chip('ev', e.id, e.name))), el('div', { class: 'chips', role: 'group', 'aria-label': 'How certain it is' }, Object.entries(CN).map(([k, n]) => chip('cert', k, n))), box];
  }
  const match = s => (!S.ev.length || S.ev.includes(s.ev)) && (!S.cert.length || S.cert.includes(s.cert)) && (!S.q || (t => S.q.toLowerCase().split(/\s+/).every(w => t.includes(w)))((s.title + ' ' + s.place + ' ' + s.s + ' ' + s.l.join(' ') + ' ' + s.date).toLowerCase()));

  // ---------- one story
  let backTo = 0;
  function open(id) {
    const s = byId[id]; if (!s) return; if (!S.sel) backTo = $('#view').scrollTop; S.sel = id; mark(id); const d = $('#detail'); d.hidden = false; $('#view').hidden = true;
    const lng = el('div', { class: 'long' }, s.l.map(p => el('p', {}, rich(p)))); lng.hidden = !S.look.long;
    fill(d, el('button', { class: 'btn ghost back', type: 'button', onclick: () => close() }, ic('back'), 'Back'), el('h2', { tabindex: -1, style: 'outline:0' }, s.title), el('div', { class: 'meta1' }, el('span', { style: 'font-weight:650' }, s.date), cert(s.cert), el('span', { class: 'mute', style: 'width:100%' }, s.place + (s.approx ? ' (approximate spot)' : ''))),
      el('p', { class: 'short' }, s.s),
      el('div', { class: 'box' }, el('h3', {}, 'Which way to look'), el('div', { class: 'aim', id: 'aim' })),
      el('div', { class: 'btns' }, el('button', { class: 'btn', type: 'button', 'aria-expanded': String(S.look.long), onclick: e => { S.look.long = lng.hidden; lng.hidden = !S.look.long; keep(); e.currentTarget.textContent = S.look.long ? 'Hide the longer version' : 'Longer version'; e.currentTarget.setAttribute('aria-expanded', String(S.look.long)); } }, S.look.long ? 'Hide the longer version' : 'Longer version'), el('button', { class: 'btn', type: 'button', onclick: () => both(s) }, 'Show on the map')), lng,
      s.t ? armies(s) : null,
      s.bg ? el('div', { class: 'box' }, el('h3', {}, 'Good to know first'), el('p', {}, rich(s.bg))) : null,
      s.see ? el('div', { class: 'box' }, el('h3', {}, 'What’s there now'), el('p', {}, rich(s.see))) : null,
      el('div', { class: 'box ' + s.cert }, el('h3', {}, cert(s.cert)), el('p', {}, s.cert === 'documented' ? CW.documented : null, s.why ? [s.cert === 'documented' ? ' ' : '', rich(s.why)] : s.cert !== 'documented' ? CW[s.cert] : null)),
      s.rel.length ? [el('h3', {}, 'Goes with'), el('ul', { class: 'rows' }, s.rel.map(i => byId[i]).map(r => el('li', {}, el('button', { class: 'row', type: 'button', onclick: () => open(r.id) }, el('img', { src: icon(pinName(r)), alt: '' }), el('b', {}, r.title), el('span', { class: 'meta' }, el('span', {}, r.date), cert(r.cert))))))] : null,
      el('h3', {}, 'Sources'), el('ul', { class: 'src' }, s.src.map(([i, f]) => { const x = srcById[i]; return el('li', {}, x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener' }, x.title) : el('b', { style: 'font-weight:600' }, x.title), ', ' + x.by + (f ? '. For ' + f.replace(/\.$/, '') + '.' : '.')); })));
    aimBox(); paint(); d.scrollTop = 0; $('h2', d).focus({ preventScroll: true });
    if (ready && !map.getBounds().contains([s.at[1], s.at[0]])) both(s);
  }
  function close(quiet) { if (!S.sel) return; S.sel = null; $('#detail').hidden = true; $('#view').hidden = false; troops(null); if (ready) src('aim', WM.FC); paint(); if (!quiet) { mark(S.tab); render(); $('#view').scrollTop = backTo; } }
  function aimBox() {
    const box = $('#aim'), s = byId[S.sel]; if (!box || !s) return; const r = ref(), q = WK.point(r.p, s, null), from = r.kind === 'gps' ? '' : r.kind === 'spot' ? 'From the spot you picked. ' : 'From Valley Green Inn. '; let sight = null;
    if (dem && q.d > 300 && q.d < 14000) { const v = dem.sight(r.p, s.at); sight = v.clear ? 'The ground between is clear. Only trees and buildings are in the way.' : `You can’t see it from here. The ground rises about ${Math.max(5, Math.round(v.over * FT / 5) * 5)} feet above your line of sight.`; }
    const old = $('.dial', box); fill(box, q.here ? el('img', { src: icon(pinName(s)), alt: '', width: 64, height: 64 }) : old || dial(q.b, true), el('div', {}, el('p', { style: 'font-weight:600;font-size:1.05rem' }, q.text), from || sight ? el('p', { class: 'small mute', style: 'margin-top:.25rem' }, from, r.kind === 'gps' || r.kind === 'spot' ? sight : null) : null)); if (old && !q.here) turnTo(old, q.b);
    if (ready) src('aim', r.kind === 'gps' || r.kind === 'spot' ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [r.p, s.at].map(p => [p[1], p[0]]) } }] } : WM.FC);
  }
  function both(s) { if (!ready) return; const r = ref(), p = r.kind === 'gps' || r.kind === 'spot' ? r.p : s.at; S.follow = false; button(); if (WK.dist(p, s.at) < 150) return fly(s.at, 16.2); fit([[Math.min(p[0], s.at[0]), Math.min(p[1], s.at[1])], [Math.max(p[0], s.at[0]), Math.max(p[1], s.at[1])]]); }

  // ---------- the armies at one moment of a battle
  function armies(s) {
    const b = battles[s.t[0]], sc = b.scene(s.t[1]) || b.scenes.reduce((a, c) => Math.abs(c.t0 - s.t[1]) < Math.abs(a.t0 - s.t[1]) ? c : a), clk = el('strong'), say = t => { const c = b.clock(t); clk.textContent = `${c.day}, ${c.time}`; };
    const t0 = Math.max(sc.t0, Math.min(sc.t1, s.t[1])), sl = el('input', { type: 'range', min: sc.t0, max: sc.t1, step: 2, value: t0, 'aria-label': 'Time of day', oninput: e => { say(+e.target.value); troops(b, +e.target.value, sc); } }); say(t0);
    return el('div', { class: 'box' }, el('h3', {}, 'Where the armies were'), el('p', { style: 'margin-bottom:.2rem' }, clk), sl, el('p', { class: 'small' }, sc.text), el('p', { class: 'small mute' }, 'Positions come from the sources. Most hours are estimates, and a broken line means the path is a guess.'), el('button', { class: 'btn', type: 'button', style: 'margin-top:.6rem', onclick: () => { S.follow = false; button(); troops(b, +sl.value, sc); fit(sc.view); } }, 'Show them on the map'));
  }
  const mpp = () => 78271.5 * Math.cos(map.getCenter().lat * Math.PI / 180) / 2 ** map.getZoom();
  let T = null; function troops(b, t, sc) { if (!ready) return; T = b ? { b, t, sc } : null; src('units', b ? b.unitsGeo(t, mpp()) : WM.FC); src('tracks', b ? b.tracksGeo(t, sc.t0) : WM.FC); src('marks', b ? WM.marksGeo(b.marks) : WM.FC); map.setLayoutProperty('routept', 'visibility', b ? 'none' : 'visible'); paint(); }

  // ---------- reading, and about this page
  const viewRead = () => C.chapters.map(c => el('section', { class: 'chap' }, el('h2', {}, c.title), c.paras.map(p => el('p', { class: 'para' }, rich(p.t)))));
  function viewAbout() {
    const o = S.off, size = o.bytes ? ` It takes up ${Math.round(o.bytes / 1e6)} MB.` : '';
    return [el('h2', {}, 'Using this without a signal'), el('p', { style: 'font-weight:600' }, OFFLONG()[o.state]),
      el('p', {}, o.state === 'ready' ? `You can switch to airplane mode and it will still open.${size}` : o.state === 'none' ? 'Private browsing windows can’t save pages. Open this page in an ordinary window.' : 'Keep the page open on Wi-Fi until the top of the screen says “Works offline.”'), o.state === 'bad' || o.state === 'part' ? el('button', { class: 'btn main', type: 'button', onclick: () => save(true) }, 'Try saving again') : null,
      el('p', {}, 'On an iPhone, Safari may clear a page you haven’t opened for a week. To keep it, tap Share, then Add to Home Screen, and open it once from there while you still have a signal.'),
      el('h3', {}, 'Your location'), el('p', {}, 'Your position is worked out on your phone and never leaves it. This page has no accounts, no tracking and no ads.', S.gps === 'on' || S.gps === 'looking' ? [' ', el('button', { class: 'lk', type: 'button', onclick: () => { stopGPS(); S.auto = false; keep(); render(); } }, 'Stop using my location'), '.'] : ''),
      el('p', {}, 'Phones are often off by 30 feet or more under trees, and a phone’s compass can be off by 20 degrees. Trust the ground over the arrow.'),
      el('h3', {}, 'What the labels mean'), Object.keys(CN).map(k => el('p', {}, cert(k), ' ', CW[k])),
      el('h3', {}, 'How it looks'), pick('Text size', 'size', [['s', 'Smaller'], ['m', 'Normal'], ['l', 'Larger']]), pick('Colors', 'theme', [['auto', 'Match my phone'], ['light', 'Light'], ['dark', 'Dark']]),
      el('h3', {}, 'Sources'), el('ul', { class: 'src' }, C.sources.map(x => el('li', {}, x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener' }, x.title) : el('b', { style: 'font-weight:600' }, x.title), ', ' + x.by + '.', x.note ? ' ' + x.note : ''))),
      el('h3', {}, 'Maps and software'), el('ul', { class: 'credits', style: 'padding-left:1.2rem;margin:0' }, el('li', {}, 'Streets, trails and landmarks © ', el('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, 'OpenStreetMap contributors'), ', available under the Open Database License.'), el('li', {}, 'Topographic maps and elevation: U.S. Geological Survey, The National Map.'), el('li', {}, 'Maps of 1777 and 1778: Library of Congress, Geography and Map Division.'), el('li', {}, 'Map drawing: MapLibre GL JS. Type: Libre Franklin and Libre Caslon Text.')),
      el('p', { class: 'small mute', style: 'margin-top:1rem' }, `Last updated ${C.built}.`)];
  }
  const pick = (name, k, v) => el('label', { class: 'field' }, el('span', {}, name), el('select', { onchange: e => { S.look[k] = e.target.value; keep(); theme(); if (ready) setTimeout(() => map.resize(), 60); } }, v.map(([a, b]) => el('option', { value: a, selected: S.look[k] === a }, b))));

  // ---------- the map
  const src = (id, d) => { const s = map.getSource(id); if (s) s.setData(d); };
  function fly(p, z) { if (ready) map[calm.matches ? 'jumpTo' : 'flyTo']({ center: [p[1], p[0]], zoom: z || map.getZoom(), duration: 900, essential: true }); }
  function fit(v, pad = 44) { if (!ready) return; const c = map.getContainer(), m = Math.min(c.clientHeight, c.clientWidth); map.fitBounds([[v[0][1], v[0][0]], [v[1][1], v[1][0]]], { padding: { top: Math.min(pad, m / 7), bottom: Math.min(pad, m / 7), left: Math.min(pad, m / 7), right: Math.min(70, m / 5) }, duration: calm.matches ? 0 : 900, essential: true }); }
  function fitLoop() { if (!L || !ready) return; const a = L.line.p.map(p => p[0]), o = L.line.p.map(p => p[1]); fit([[Math.min(...a), Math.min(...o)], [Math.max(...a), Math.max(...o)]]); }
  function paint() {
    if (!ready || !C) return; const on = s => S.sel === s.id || (T ? false : S.tab === 'stories' && !S.sel ? match(s) : true);
    src('pins', { type: 'FeatureCollection', features: C.stories.filter(on).map(s => ({ type: 'Feature', properties: { id: s.id, title: s.title, icon: pinName(s, s.id === S.sel), w: s.id === S.sel ? 9 : s.w, k: s.id === S.sel ? 99 : s.w, dim: 0 }, geometry: { type: 'Point', coordinates: [s.at[1], s.at[0]] } })) });
  }
  function drawLoop() {
    if (!ready) return; src('route', L ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: L.line.p.map(p => [p[1], p[0]]) } }] } : WM.FC);
    src('routept', L ? { type: 'FeatureCollection', features: L.stops.map((s, i) => { const p = L.line.at(s.mi * MI); return { type: 'Feature', properties: { icon: 'n-' + (i + 1), i, k: i }, geometry: { type: 'Point', coordinates: [p[1], p[0]] } }; }) } : WM.FC);
  }
  function drawMe() {
    if (!ready || !S.ll) return; const c = [S.ll[1], S.ll[0]]; if (!meMk) { meMk = new maplibregl.Marker({ element: el('div', { class: 'me' }), rotationAlignment: 'map' }).setLngLat(c).addTo(map); } meMk.setLngLat(c); meMk.getElement().classList.toggle('dir', S.compass === 'on'); meMk.getElement().classList.remove('old'); if (S.head != null) meMk.setRotation(S.head);
    const r = Math.min(400, S.acc), ring = []; for (let i = 0; i <= 40; i++) { const t = i / 40 * 2 * Math.PI; ring.push([c[0] + r * Math.cos(t) / 85200, c[1] + r * Math.sin(t) / 111130]); } src('me', r > 8 ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } } : WM.FC);
  }
  const styleNow = () => WM.style({ dark, net, land, maps: C.maps, rasters: [{ id: 'topo' }], bounds: AREA, mapFile: m => `data/maps/${m.id}.webp` });
  function layers() {
    if (!ready) return; const y = S.lay, vis = (id, on) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); }, topo = y.base === 'topo';
    vis('topo', topo); map.setPaintProperty('topo', 'raster-opacity', 1); for (const id of ['l-street', 'l-park']) vis(id, !topo); for (const id of ['old', 'l-old']) vis(id, y.old && !topo); vis('pin', y.pins); vis('poi', y.poi);
    for (const m of C.maps) { vis('m-' + m.id, y[m.id] > 0); if (y[m.id] > 0) map.setPaintProperty('m-' + m.id, 'raster-opacity', y[m.id]); }
  }
  function dress() { layers(); src('poi', WM.poiGeo(poi)); paint(); drawLoop(); drawMe(); if (T) troops(T.b, T.t, T.sc); if (S.sel) aimBox(); }
  function panel() {
    const box = $('#layers'); if (!box.hidden) { box.hidden = true; $('#laybtn').focus(); return; } const y = S.lay, done = () => { keep(); layers(); };
    const radio = (v, n) => el('label', { class: 'check' }, el('input', { type: 'radio', name: 'base', checked: y.base === v, onchange: () => { y.base = v; done(); } }), n), box1 = (k, n) => el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: y[k], onchange: e => { y[k] = e.target.checked; done(); } }), n);
    fill(box, el('div', { style: 'display:flex;justify-content:space-between;align-items:center' }, el('h2', { style: 'margin:0;font-size:1.2rem' }, 'Map layers'), el('button', { class: 'x', type: 'button', 'aria-label': 'Close map layers', onclick: panel }, '×')), radio('trail', 'Trail map'), radio('topo', 'Topographic map'),
      el('h3', {}, 'Old maps, lined up with today’s'), C.maps.map(m => { const id = 'ly-' + m.id, sl = el('input', { type: 'range', min: .1, max: 1, step: .05, value: y[m.id] || .8, 'aria-label': 'Fade: ' + m.name, oninput: e => { y[m.id] = +e.target.value; done(); } }), more = el('div', { class: 'more' }, sl, el('p', { class: 'small mute' }, m.note)); more.hidden = !y[m.id]; return el('div', { class: 'lay' }, el('input', { type: 'checkbox', id, checked: y[m.id] > 0, onchange: e => { y[m.id] = e.target.checked ? +sl.value : 0; more.hidden = !e.target.checked; done(); if (e.target.checked) { const [s, w, n, x] = m.core, c = map.getCenter(); if (c.lat < s || c.lat > n || c.lng < w || c.lng > x || map.getZoom() > 15.4) { S.follow = false; button(); fit([[s, w], [n, x]], 10); } } } }), el('label', { for: id }, m.name), more); }),
      el('h3', {}, 'On top'), box1('pins', 'Stories'), box1('poi', 'Signposts, restrooms, water'), box1('old', 'Main roads of 1777'));
    box.hidden = false; $('.x', box).focus();
  }
  async function initMap() {
    if (!window.maplibregl) throw new Error('nolib'); WK.protocol(maplibregl, dem, ['topo']); $('#map').replaceChildren();
    map = new maplibregl.Map({ container: 'map', style: styleNow(), bounds: VALLEY, maxBounds: [[-75.42, 39.94], [-75.04, 40.21]], minZoom: 9.6, maxZoom: 18.5, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: { compact: true, customAttribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, USGS, Library of Congress' }, fadeDuration: 150, locale: { 'Map.Title': 'Map of the Wissahickon valley' } });
    map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation(); WM.icons(map, () => dark); window.__map = map; map.on('error', e => { const m = String(e.error && e.error.message || ''); if (!/abort/i.test(m)) console.warn('map:', m.slice(0, 200)); });
    await new Promise((ok, no) => { map.once('load', ok); setTimeout(() => no(new Error('slow')), 60000); }); ready = true; dress();
    setTimeout(() => { const a = $('.maplibregl-ctrl-attrib'); if (a) { a.classList.remove('maplibregl-compact-show'); a.removeAttribute('open'); } }, 7000);
    const hit = (p, id, r = 12) => map.getLayer(id) ? map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: [id] }) : [];
    map.on('click', e => { if (S.pick) return setSpot([e.lngLat.lat, e.lngLat.lng]); const f = hit(e.point, 'pin'); if (f.length) { const d = q => { const p = map.project(q.geometry.coordinates); return Math.hypot(p.x - e.point.x, p.y - e.point.y); }; f.sort((a, b) => d(a) - d(b)); return open(f[0].properties.id); }
      const s = hit(e.point, 'routept')[0]; if (s && L) { if (S.tab !== 'loops' || S.sel) go('loops'); const n = document.querySelectorAll('.stop')[s.properties.i]; if (n) n.scrollIntoView({ block: 'center' }); return; }
      const u = hit(e.point, 'unit')[0]; if (u && T) { const x = T.b.units.find(q => q.id === u.properties.id); note(x.name + (x.men ? ', ' + x.men : '') + '. ' + x.note, null, 9); } });
    map.on('dragstart', () => { if (S.follow) { S.follow = false; button(); } }); map.on('zoomend', () => { if (T) src('units', T.b.unitsGeo(T.t, mpp())); });
  }

  // ---------- saving everything for use without a signal
  const pct = () => Math.min(99, Math.floor(S.off.done / S.off.total * 100)) + '%', OFF = () => ({ start: 'Getting ready…', saving: 'Saving, ' + pct(), ready: 'Works offline', part: 'Not saved yet', bad: 'Not all saved', none: 'Online only', fresh: 'Reload to update' });
  const OFFLONG = () => ({ start: 'Getting ready…', saving: `Saving everything to this phone: ${pct()} so far.`, ready: 'Everything is saved on this phone.', part: 'It isn’t saved on this phone yet.', bad: 'Some of it didn’t save.', none: 'This browser window can’t save it.', fresh: 'There’s a newer version. Reload the page to use it.' });
  function offline(state) { S.off.state = state; const b = $('#off'); $('span', b).textContent = OFF()[state]; b.className = state === 'ready' ? 'ready' : /part|bad|none/.test(state) ? 'bad' : ''; if (S.tab === 'about' && !S.sel) render(); }
  let saving = false;
  async function save(byHand) {
    if (!('serviceWorker' in navigator) || !window.caches) return offline('none'); if (saving) return; saving = true;
    try {
      await navigator.serviceWorker.register('sw.js'); const c = await caches.open(CACHE), had = await c.match('saved.json').then(r => r ? r.json() : {}).catch(() => ({}));
      let list; try { const r = await fetch('files.json', { cache: 'no-store' }); if (!r.ok) throw 0; list = await r.json(); } catch (e) { offline(had.complete ? 'ready' : 'part'); S.off.bytes = had.bytes; return; }
      const files = Object.entries(list.files); S.off.bytes = files.reduce((a, [, v]) => a + v[0], 0); const want = files.filter(([f, v]) => !had.files || had.files[f] !== v[1]);
      if (!want.length && had.complete) return offline('ready');
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      // new files wait in a second cache until all of them have arrived, so a half-finished update never mixes with the old page
      const next = await caches.open(CACHE + '-next'); S.off.total = want.reduce((a, [, v]) => a + v[0], 0) || 1; S.off.done = 0; if (!had.complete) offline('saving'); let i = 0, failed = 0;
      const one = async () => { while (i < want.length) { const [f, v] = want[i++]; try { const key = f + '?' + v[1]; let r = await next.match(key); if (!r) { r = await fetch(had.complete ? key : f, { cache: had.complete ? 'reload' : 'default' }); if (!r.ok) throw new Error(r.status); const b = await r.blob(); if (b.size !== v[0]) { r = await fetch(key, { cache: 'reload' }); if (!r.ok) throw new Error(r.status); await next.put(key, r); } else await next.put(key, new Response(b, { headers: { 'content-type': r.headers.get('content-type') || '' } })); } S.off.done += v[0]; if (!had.complete) offline('saving'); } catch (e) { failed++; } } };
      await Promise.all([one(), one(), one(), one()]); if (failed) return offline(had.complete ? 'ready' : 'bad');
      for (const [f, v] of want) { const k = f + '?' + v[1]; await c.put(f, await next.match(k)); } for (const k of await c.keys()) { const f = decodeURI(k.url.slice(new URL('./', location.href).href.length)); if (f !== 'saved.json' && !list.files[f]) await c.delete(k); }
      await c.put('saved.json', new Response(JSON.stringify({ complete: true, bytes: S.off.bytes, files: Object.fromEntries(files.map(([f, v]) => [f, v[1]])) }), { headers: { 'content-type': 'application/json' } })); await caches.delete(CACHE + '-next'); offline(had.complete ? 'fresh' : 'ready');
    } catch (e) { console.warn(e); offline('bad'); } finally { saving = false; }
  }

  // ---------- start
  async function main() {
    theme(); $('#laybtn').append(ic('layers')); $('#locbtn').append(ic('me')); $('#laybtn').addEventListener('click', panel);
    $('#locbtn').addEventListener('click', () => { if (S.gps === 'on') { if (S.spot) dropSpot(); S.follow = true; button(); const r = ref(); if (r.kind === 'gps') fly(S.ll, Math.max(15.2, map ? map.getZoom() : 15)); else note(`You’re ${WK.far(WK.dist(S.ll, INN))} away, off this map.`); } else if (S.gps !== 'looking') { startGPS(true); if (S.tab !== 'near' || S.sel) go('near'); } });
    $('#off').addEventListener('click', () => { if (S.off.state === 'fresh') location.reload(); else go('about'); });
    const sizes = ['42dvh', '66dvh', '20dvh'], names = ['Bigger map', 'Smaller map', 'Bigger map']; let si = 0; $('#sizer').addEventListener('click', () => { si = (si + 1) % 3; $('#app').style.setProperty('--mh', sizes[si]); $('#sizer').textContent = names[si]; });
    $('#view').addEventListener('touchstart', () => { touched = Date.now(); }, { passive: true }); $('#view').addEventListener('scroll', () => { touched = Date.now(); }, { passive: true });
    let got = 0; const need = Promise.all([WK.getJSON('net.json'), WK.getJSON('land.json'), WK.Dem.load('dem-area.bin', 'dem-valley.bin'), WK.getJSON('poi.json'), Promise.race([Promise.all(['500 24px "Libre Franklin"', '700 24px "Libre Franklin"', 'italic 400 24px "Libre Franklin"', '700 24px "Libre Caslon Text"'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 4000))])]);
    C = await WK.getJSON('content.json'); for (const s of C.stories) byId[s.id] = s; for (const s of C.sources) srcById[s.id] = s; for (const b of C.battles) battles[b.id] = new WK.Battle(b);
    const l = C.loops.find(x => x.id === S.loop); if (l) L = { ...l, line: new WK.Line(l.line) }; tabs(); addEventListener('hashchange', follow); if (!follow()) { where = 'near'; render(); }
    try { if (S.auto) startGPS(false); else if (navigator.permissions) navigator.permissions.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted') startGPS(false); }).catch(() => {}); } catch (e) { /* the button still works */ }
    setInterval(() => { if (S.gps === 'on') { const a = $('#acc'); if (a) a.textContent = accText(); if (meMk) meMk.getElement().classList.toggle('old', Date.now() - S.seenAt > 60000); } }, 15000);
    try { let nj; [nj, land, dem, poi] = await need; net = WM.markOld(WK.netGeo(WK.decodeNet(nj))); land = WM.landGeo(land); await initMap(); new ResizeObserver(() => map.resize()).observe($('#mapwrap')); if (S.gps === 'on') moved(true); else if (S.sel) { const s = byId[S.sel]; fly(s.at, 14); aimBox(); } else if (L) fitLoop(); } catch (e) { console.error(e); $('#map').replaceChildren(el('p', { class: 'nomap' }, 'The map couldn’t load here. The stories, distances and directions still work. Reloading often fixes it.')); }
    save();
  }
  main().catch(e => { console.error(e); $('#view').replaceChildren(el('p', {}, 'The stories couldn’t load. Reload the page to try again.')); offline('bad'); });
})();
