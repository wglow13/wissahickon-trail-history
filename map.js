/* Map drawing shared by the leader's tool and the trail version. */
const WM = (() => {
  'use strict';
  const FONT = ['Libre Franklin Medium', 'Libre Franklin'], BOLD = ['Libre Franklin Bold', 'Libre Franklin'], ITAL = ['Libre Franklin Italic', 'Libre Franklin'];
  const SIDE = { us: '#2a62a8', uk: '#b8352c', de: '#2f7a45', native: '#8a6410', local: '#66706a' };
  const TOPIC = { germantown: '#28332e', whitemarsh: '#28332e', barrenhill: '#28332e', mills: '#0c7480', settlers: '#8f5f00', park: '#47761d' };
  const CERT = { documented: '#1d6a4c', disputed: '#9a5a00', legend: '#7a4aa5' };
  const ROUTE = '#9a1f86';
  const BLAZE = { orange: '#e07a1a', white: '#ffffff', yellow: '#e8c61c', lavender: '#a78bd6' };
  const OLD = /^((East|West|North|South) )?(Germantown (Avenue|Pike)|Bethlehem Pike|Ridge (Avenue|Pike)|Skippack Pike|Church Road|Church Lane|Limekiln Pike|Old York Road|Washington Lane|School House Lane|Susquehanna Road|Butler Pike|Barren Hill Road)$/;
  const pal = dark => dark ? {
    land: '#1b221e', park: '#212d24', valley: '#26372a', water: '#2b4a57', st: '#3b4640', stc: '#141916', st2: '#4c5952', old: '#a98d5f', rail: '#4d5752', tr: '#a89a83', trc: '#161c18', fd: '#d7c08d', ink: '#dfe7e2', ink2: '#a7b4ac', halo: '#161c18', wink: '#9cc3d1', shadeS: '#070a08', shadeH: '#5d6f64', routec: '#161c18'
  } : {
    land: '#eceee7', park: '#dbe6d3', valley: '#cbdec3', water: '#a8c8d6', st: '#ffffff', stc: '#c6ccc4', st2: '#ffffff', old: '#8d6f3f', rail: '#a9b0aa', tr: '#86694a', trc: '#f7f8f4', fd: '#a4793c', ink: '#26302b', ink2: '#56635c', halo: '#f6f8f3', wink: '#2f6377', shadeS: '#3d4a41', shadeH: '#ffffff', routec: '#ffffff'
  };
  const FC = { type: 'FeatureCollection', features: [] };
  const z = (...a) => ['interpolate', ['exponential', 1.5], ['zoom'], ...a];

  function landGeo(L) {
    const f = [];
    for (const k of ['park', 'water', 'valley']) for (const [n, r] of L[k]) f.push({ type: 'Feature', properties: { k, n }, geometry: { type: 'Polygon', coordinates: r } });
    for (const k of ['river', 'stream', 'rail']) for (const [n, c] of L[k]) f.push({ type: 'Feature', properties: { k, n }, geometry: { type: 'LineString', coordinates: c } });
    return { type: 'FeatureCollection', features: f };
  }

  function style({ dark, net, land, maps, rasters = [], bounds, demMax = 14, mapFile = m => `data/maps/${m.id}.webp` }) {
    const p = pal(dark), st = c => ['==', ['get', 'c'], c], srcs = {
      land: { type: 'geojson', data: land, tolerance: .2, maxzoom: 15 }, net: { type: 'geojson', data: net, tolerance: .25, maxzoom: 15 },
      dem: { type: 'raster-dem', tiles: ['wk://dem/{z}/{x}/{y}'], tileSize: 512, encoding: 'terrarium', minzoom: 9, maxzoom: demMax, bounds },
      dem3: { type: 'raster-dem', tiles: ['wk://dem/{z}/{x}/{y}'], tileSize: 512, encoding: 'terrarium', minzoom: 9, maxzoom: demMax, bounds },
      edge: { type: 'geojson', data: edgeGeo(bounds) },
      route: { type: 'geojson', data: FC }, routept: { type: 'geojson', data: FC }, aim: { type: 'geojson', data: FC }, tracks: { type: 'geojson', data: FC }, units: { type: 'geojson', data: FC }, marks: { type: 'geojson', data: FC }, pins: { type: 'geojson', data: FC }, poi: { type: 'geojson', data: FC }, me: { type: 'geojson', data: FC }
    };
    for (const r of rasters) srcs[r.id] = { type: 'raster', tiles: [`wk://${r.id}/{z}/{x}/{y}`], tileSize: 512, minzoom: r.min || 10, maxzoom: 15, bounds, attribution: 'USGS The National Map' };
    for (const m of maps) { const [s, w, n, e] = m.bbox; srcs['m-' + m.id] = { type: 'image', url: new URL(mapFile(m), document.baseURI).href, coordinates: [[w, n], [e, n], [e, s], [w, s]] }; }
    const hid = { visibility: 'none' }, ras = r => ({ id: r.id, type: 'raster', source: r.id, layout: hid, paint: { 'raster-opacity': .9, 'raster-fade-duration': 120 } }), L = [
      { id: 'bg', type: 'background', paint: { 'background-color': p.land } },
      { id: 'park', type: 'fill', source: 'land', filter: ['==', ['get', 'k'], 'park'], paint: { 'fill-color': p.park } },
      { id: 'valley', type: 'fill', source: 'land', filter: ['==', ['get', 'k'], 'valley'], paint: { 'fill-color': p.valley } },
      { id: 'shade', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': .45, 'hillshade-shadow-color': p.shadeS, 'hillshade-highlight-color': p.shadeH, 'hillshade-accent-color': p.shadeS } },
      ...rasters.filter(r => r.id !== 'topo').map(ras),
      { id: 'edge', type: 'fill', source: 'edge', paint: { 'fill-color': p.land, 'fill-antialias': false } }, // nothing was collected past here
      { id: 'water', type: 'fill', source: 'land', filter: ['==', ['get', 'k'], 'water'], paint: { 'fill-color': p.water } },
      { id: 'stream', type: 'line', source: 'land', filter: ['==', ['get', 'k'], 'stream'], minzoom: 11, paint: { 'line-color': p.water, 'line-width': z(11, .6, 16, 3.5) } },
      { id: 'river', type: 'line', source: 'land', filter: ['==', ['get', 'k'], 'river'], paint: { 'line-color': p.water, 'line-width': z(10, 1.6, 13, 3, 16, 11) } },
      { id: 'rail', type: 'line', source: 'land', filter: ['==', ['get', 'k'], 'rail'], minzoom: 12, paint: { 'line-color': p.rail, 'line-width': 1, 'line-dasharray': [4, 2] } },
      { id: 'st-case', type: 'line', source: 'net', filter: ['<=', ['get', 'c'], 5], minzoom: 12.5, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.stc, 'line-width': z(12.5, ['match', ['get', 'c'], [0, 1, 2], 3, 3, 2, .8], 16, ['match', ['get', 'c'], [0, 1, 2], 14, 3, 12, 4, 9, 6]) } },
      { id: 'st-line', type: 'line', source: 'net', filter: ['<=', ['get', 'c'], 5], minzoom: 9.5, layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['-', 5, ['get', 'c']] }, paint: { 'line-color': ['case', ['<=', ['get', 'c'], 2], p.st2, p.st], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, ['match', ['get', 'c'], [0, 1, 2], 1, 3, .7, .0], 12.6, 1], 'line-width': z(10, ['match', ['get', 'c'], [0, 1, 2], 1, .4], 12.5, ['match', ['get', 'c'], [0, 1, 2], 2.2, 3, 1.4, .5], 16, ['match', ['get', 'c'], [0, 1, 2], 11, 3, 9.5, 4, 7, 4.5]) } },
      ...rasters.filter(r => r.id === 'topo').map(ras), // it has its own streets, so it covers these
      { id: 'old', type: 'line', source: 'net', filter: ['==', ['get', 'o'], 1], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.old, 'line-opacity': .75, 'line-width': z(10, 1.6, 13, 3, 16, 7) } },
      { id: 'tr-case', type: 'line', source: 'net', filter: ['all', ['>=', ['get', 'c'], 10], ['!=', ['get', 'c'], 13]], minzoom: 13, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.trc, 'line-opacity': .7, 'line-width': z(13, 1.6, 16, ['match', ['get', 'c'], 10, 10, 11, 7, 4.5]) } },
      { id: 'tr-foot', type: 'line', source: 'net', filter: ['==', ['get', 'c'], 13], minzoom: 13.5, paint: { 'line-color': p.tr, 'line-opacity': .55, 'line-width': z(13.5, .5, 17, 2), 'line-dasharray': [3, 1.5] } },
      { id: 'tr-path', type: 'line', source: 'net', filter: ['any', st(12), st(14)], minzoom: 12, paint: { 'line-color': p.tr, 'line-width': z(12, .6, 16, 2.6), 'line-dasharray': [2.2, 1.3] } },
      { id: 'tr-blazec', type: 'line', source: 'net', filter: st(11), minzoom: 12, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': dark ? '#0d110f' : '#4a4032', 'line-width': z(12, 1.8, 16, 6) } },
      { id: 'tr-blaze', type: 'line', source: 'net', filter: st(11), minzoom: 11.5, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'z'], 'orange', BLAZE.orange, 'yellow', BLAZE.yellow, 'white', BLAZE.white, BLAZE.lavender], 'line-width': z(11.5, .9, 16, 3.8) } },
      { id: 'tr-fd', type: 'line', source: 'net', filter: st(10), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.fd, 'line-width': z(10, 1, 13, 2.6, 16, 7) } },
      ...maps.map(m => ({ id: 'm-' + m.id, type: 'raster', source: 'm-' + m.id, layout: hid, paint: { 'raster-opacity': .8, 'raster-fade-duration': 0 } })),
      { id: 'route-c', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.routec, 'line-width': z(10, 4, 16, 10), 'line-opacity': ['case', ['==', ['get', 'dim'], 1], 0, .95] } },
      { id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ROUTE, 'line-width': z(10, 2.2, 16, 5.5), 'line-opacity': ['case', ['==', ['get', 'dim'], 1], .35, 1] } },
      { id: 'route-dir', type: 'symbol', source: 'route', minzoom: 14.2, filter: ['!=', ['get', 'dim'], 1], layout: { 'symbol-placement': 'line', 'symbol-spacing': 110, 'icon-image': 'dir', 'icon-size': z(14, .42, 16, .68, 18, 1), 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
      { id: 'track-c', type: 'line', source: 'tracks', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.halo, 'line-width': z(10, 3.4, 15, 8), 'line-opacity': .75 } },
      { id: 'track', type: 'line', source: 'tracks', filter: ['==', ['get', 'q'], 0], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': sideX(), 'line-width': z(10, 1.8, 15, 4.5) } },
      { id: 'track-d', type: 'line', source: 'tracks', filter: ['==', ['get', 'q'], 1], paint: { 'line-color': sideX(), 'line-width': z(10, 1.8, 15, 4.5), 'line-dasharray': [2, 1.2] } },
      { id: 'track-q', type: 'line', source: 'tracks', filter: ['==', ['get', 'q'], 2], paint: { 'line-color': sideX(), 'line-width': z(10, 1.8, 15, 4.5), 'line-dasharray': [.6, 1.4] } },
      { id: 'aim', type: 'line', source: 'aim', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': ROUTE, 'line-width': 2, 'line-dasharray': [1.5, 1.5] } },
      { id: 'marks', type: 'symbol', source: 'marks', layout: { 'icon-image': 'mark', 'icon-allow-overlap': true, 'text-field': ['get', 'n'], 'text-font': ITAL, 'text-size': z(10, 11, 14, 14), 'text-variable-anchor': ['top', 'bottom', 'right', 'left'], 'text-radial-offset': .55, 'text-optional': true, 'text-max-width': 9 }, paint: { 'text-color': p.ink, 'text-halo-color': p.halo, 'text-halo-width': 1.8 } },
      { id: 'l-stream', type: 'symbol', source: 'land', filter: ['all', ['in', ['get', 'k'], ['literal', ['stream', 'river']]], ['!=', ['get', 'n'], '']], minzoom: 11.5, layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': ITAL, 'text-size': z(11.5, 11, 16, 15), 'symbol-spacing': 420, 'text-letter-spacing': .04 }, paint: { 'text-color': p.wink, 'text-halo-color': p.halo, 'text-halo-width': 1.4 } },
      { id: 'l-street', type: 'symbol', source: 'net', filter: ['all', ['<=', ['get', 'c'], 5], ['!=', ['get', 'n'], ''], ['!=', ['get', 'o'], 1]], minzoom: 13.2, layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': z(13, 10.5, 16, 13), 'symbol-spacing': 340, 'symbol-sort-key': ['get', 'c'] }, paint: { 'text-color': p.ink2, 'text-halo-color': p.halo, 'text-halo-width': 1.5, 'text-opacity': ['step', ['zoom'], ['match', ['get', 'c'], [0, 1, 2, 3], 1, 0], 14.6, 1] } },
      { id: 'l-old', type: 'symbol', source: 'net', filter: ['==', ['get', 'o'], 1], minzoom: 10.8, layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': z(10.8, 10.5, 16, 14), 'symbol-spacing': 380, 'text-max-angle': 40 }, paint: { 'text-color': dark ? '#e3cfa8' : '#5d451d', 'text-halo-color': p.halo, 'text-halo-width': 1.6 } },
      { id: 'l-trail', type: 'symbol', source: 'net', filter: ['all', ['in', ['get', 'c'], ['literal', [10, 11, 12]]], ['!=', ['get', 'n'], '']], minzoom: 13.2, layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': z(13, 10.5, 16, 13.5), 'symbol-spacing': 280, 'text-offset': [0, -.9], 'symbol-sort-key': ['get', 'c'] }, paint: { 'text-color': p.ink, 'text-halo-color': p.halo, 'text-halo-width': 1.7 } },
      { id: 'l-park', type: 'symbol', source: 'land', filter: ['all', ['==', ['get', 'k'], 'park'], ['!=', ['get', 'n'], ''], ['!=', ['get', 'n'], 'Wissahickon Valley Park']], minzoom: 13.6, layout: { 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': 11, 'text-max-width': 8 }, paint: { 'text-color': dark ? '#9dbd9a' : '#3f6b3a', 'text-halo-color': p.halo, 'text-halo-width': 1.4 } },
      { id: 'poi', type: 'symbol', source: 'poi', minzoom: 13.6, layout: { 'icon-image': ['concat', 'poi-', ['get', 'k']], 'icon-size': z(13.6, .7, 16.5, 1), 'icon-allow-overlap': ['step', ['zoom'], false, 15.5, true], 'text-field': ['step', ['zoom'], '', 15, ['get', 'n']], 'text-font': FONT, 'text-size': 10.5, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 7 }, paint: { 'text-color': p.ink2, 'text-halo-color': p.halo, 'text-halo-width': 1.4 } },
      { id: 'pin', type: 'symbol', source: 'pins', layout: { 'icon-image': ['get', 'icon'], 'icon-size': z(10, .62, 13, .85, 16, 1.05), 'icon-allow-overlap': true, 'icon-ignore-placement': false, 'symbol-sort-key': ['get', 'k'], 'text-field': ['step', ['zoom'], '', 12.4, ['case', ['>=', ['get', 'w'], 4], ['get', 'title'], ''], 14, ['get', 'title']], 'text-font': FONT, 'text-size': z(12, 11, 16, 13.5), 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1.35, 'text-justify': 'auto', 'text-optional': true, 'text-max-width': 9 }, paint: { 'text-color': p.ink, 'text-halo-color': p.halo, 'text-halo-width': 1.8, 'icon-opacity': ['case', ['==', ['get', 'dim'], 1], .35, 1], 'text-opacity': ['case', ['==', ['get', 'dim'], 1], 0, 1] } },
      { id: 'routept', type: 'symbol', source: 'routept', layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'k'] } },
      { id: 'unit', type: 'symbol', source: 'units', layout: { 'icon-image': ['get', 'icon'], 'icon-size': z(10, .7, 13, 1, 16, 1.3), 'icon-allow-overlap': true, 'icon-ignore-placement': false, 'symbol-sort-key': ['get', 'k'], 'text-field': ['get', 'name'], 'text-font': BOLD, 'text-size': z(10, 10.5, 13, 12, 16, 14), 'text-variable-anchor': ['left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'], 'text-radial-offset': 1, 'text-optional': true, 'text-justify': 'auto', 'text-max-width': 10 }, paint: { 'text-color': dark ? ['match', ['get', 'side'], 'us', '#9cc4f5', 'uk', '#f5a69f', 'de', '#97d6a7', '#ddd'] : sideX(), 'text-halo-color': p.halo, 'text-halo-width': 2 } },
      { id: 'me-r', type: 'fill', source: 'me', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#1f7ae0', 'fill-opacity': .14 } }
    ];
    return { version: 8, sources: srcs, layers: L, sky: { 'sky-color': dark ? '#0f1512' : '#cfdfe6', 'horizon-color': dark ? '#26312b' : '#eef2ee', 'fog-color': dark ? '#1b221e' : '#eef2ee', 'sky-horizon-blend': .6, 'horizon-fog-blend': .7, 'fog-ground-blend': .85 } };
  }
  const edgeGeo = ([w, s, e, n]) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-77, 39], [-73.5, 39], [-73.5, 41], [-77, 41], [-77, 39]], [[w, s], [w, n], [e, n], [e, s], [w, s]]] } });
  const sideX = () => ['match', ['get', 'side'], 'us', SIDE.us, 'uk', SIDE.uk, 'de', SIDE.de, SIDE.local];

  /* icons are drawn here, so nothing has to be downloaded */
  function draw(name, dark) {
    const R = 2, mk = (w, h) => { const c = document.createElement('canvas'); c.width = w * R; c.height = h * R; const g = c.getContext('2d'); g.scale(R, R); g.lineJoin = g.lineCap = 'round'; return [g, w, h]; };
    const out = ([g, w, h]) => g.getImageData(0, 0, w * R, h * R);
    let m;
    if ((m = name.match(/^p-(\w+)-(\w+)-(\w+)(-s)?$/))) { // story pin: topic glyph, certainty ring, colour, selected
      const [, ev, cert, ck, sel] = m, S = sel ? 44 : 32, a = mk(S, S), g = a[0], c = S / 2, r = sel ? 15 : 11.5, col = TOPIC[ck] || CERT[ck] || SIDE[ck] || '#333', solid = cert === 'documented';
      const lift = dark && col === '#28332e' ? '#e4ebe6' : dark ? mix(col, '#ffffff', .28) : col, inner = dark && col === '#28332e' ? '#1b221e' : '#ffffff', paper = dark ? '#1b221e' : '#ffffff';
      if (sel) { g.beginPath(); g.arc(c, c, r + 4.5, 0, 7); g.fillStyle = ROUTE; g.fill(); }
      g.beginPath(); g.arc(c, c, r + 1.6, 0, 7); g.fillStyle = paper; g.fill();
      g.beginPath(); g.arc(c, c, r, 0, 7); g.fillStyle = solid ? lift : paper; g.fill();
      if (!solid) { g.lineWidth = 2.4; g.strokeStyle = lift; g.setLineDash(cert === 'legend' ? [2.2, 3.6] : []); g.beginPath(); g.arc(c, c, r - 1, 0, 7); g.stroke(); g.setLineDash([]); }
      const k = solid ? inner : lift; g.fillStyle = g.strokeStyle = k; const q = r / 11.5; g.save(); g.translate(c, c); g.scale(q, q);
      glyph(g, ev); g.restore();
      if (cert === 'disputed') { g.beginPath(); g.arc(c + r * .78, c - r * .72, 5.4, 0, 7); g.fillStyle = lift; g.fill(); g.fillStyle = paper; g.font = '700 9px "Libre Franklin",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', c + r * .78, c - r * .72 + .5); }
      return out(a);
    }
    if ((m = name.match(/^u-(\w+)-(\w+)$/))) { // troops, in the manner of the old maps: coloured blocks
      const [, side, arm] = m, col = SIDE[side], a = mk(32, 26), g = a[0], halo = dark ? '#161c18' : '#ffffff';
      const block = (w, h, fill) => { g.fillStyle = halo; g.fillRect(16 - w / 2 - 2, 13 - h / 2 - 2, w + 4, h + 4); g.fillStyle = fill; g.fillRect(16 - w / 2, 13 - h / 2, w, h); g.lineWidth = 1.6; g.strokeStyle = col; g.strokeRect(16 - w / 2, 13 - h / 2, w, h); };
      if (arm === 'hq') { g.fillStyle = halo; g.fillRect(9, 2, 17, 13); g.lineWidth = 4.6; g.strokeStyle = halo; g.beginPath(); g.moveTo(11, 4); g.lineTo(11, 24); g.stroke(); g.lineWidth = 2; g.strokeStyle = col; g.beginPath(); g.moveTo(11, 3); g.lineTo(11, 24); g.stroke(); g.fillStyle = col; g.fillRect(12, 4, 12, 9); }
      else if (arm === 'fort') { g.beginPath(); for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4 - Math.PI / 8, r = i % 2 ? 7.5 : 11; g[i ? 'lineTo' : 'moveTo'](16 + r * Math.cos(t), 13 + r * Math.sin(t)); } g.closePath(); g.lineWidth = 4; g.strokeStyle = halo; g.stroke(); g.fillStyle = col; g.fill(); }
      else if (arm === 'ghost' || arm === 'disp') { block(20, 11, halo); g.strokeStyle = halo; g.lineWidth = 2; g.strokeRect(6, 7.5, 20, 11); g.setLineDash([2, 3]); g.strokeStyle = col; g.strokeRect(6, 7.5, 20, 11); g.setLineDash([]); g.fillStyle = col; g.font = '700 10px "Libre Franklin",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(arm === 'ghost' ? '–' : '?', 16, 13.5); }
      else {
        block(arm === 'light' || arm === 'rifle' ? 15 : 22, 11, col);
        const x = arm === 'light' || arm === 'rifle' ? 8.5 : 5, w = 32 - 2 * x;
        if (arm === 'mil') { g.fillStyle = halo; g.beginPath(); g.moveTo(x + .8, 18); g.lineTo(x + w - .8, 8); g.lineTo(x + w - .8, 18); g.closePath(); g.fill(); }
        if (arm === 'rifle') { g.strokeStyle = halo; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + 2, 13); g.lineTo(x + w - 2, 13); g.stroke(); }
      }
      return out(a);
    }
    if (name === 'mark') { const a = mk(10, 10), g = a[0]; g.fillStyle = dark ? '#161c18' : '#fff'; g.fillRect(1, 1, 8, 8); g.fillStyle = dark ? '#dfe7e2' : '#26302b'; g.fillRect(2.4, 2.4, 5.2, 5.2); return out(a); }
    if (name === 'dir') { const a = mk(12, 12), g = a[0]; g.strokeStyle = '#fff'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(4, 3); g.lineTo(8, 6); g.lineTo(4, 9); g.stroke(); return out(a); }
    if ((m = name.match(/^n-(\w+)(-s)?$/))) { const a = mk(30, 30), g = a[0]; g.beginPath(); g.arc(15, 15, m[2] ? 13 : 11.5, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(15, 15, m[2] ? 11.5 : 10, 0, 7); g.fillStyle = ROUTE; g.fill(); g.fillStyle = '#fff'; g.font = `700 ${m[1].length > 2 ? 9 : 12}px "Libre Franklin",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(m[1], 15, 15.6); return out(a); }
    if ((m = name.match(/^poi-(\w+)$/))) {
      const a = mk(20, 20), g = a[0], k = m[1]; g.fillStyle = dark ? '#161c18' : '#fff'; g.beginPath(); g.roundRect(1, 1, 18, 18, 4); g.fill(); g.fillStyle = k === 'sign' ? '#6b5433' : k === 'water' ? '#2f6f9b' : '#4e5b54'; g.beginPath(); g.roundRect(2, 2, 16, 16, 3); g.fill(); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 1.6;
      if (k === 'sign') { g.fillRect(9.2, 4, 1.6, 12); g.beginPath(); g.moveTo(5, 5); g.lineTo(13, 5); g.lineTo(15.5, 7); g.lineTo(13, 9); g.lineTo(5, 9); g.fill(); }
      else if (k === 'water') { g.beginPath(); g.moveTo(10, 4); g.quadraticCurveTo(15, 10.5, 13, 13.6); g.quadraticCurveTo(10, 17, 7, 13.6); g.quadraticCurveTo(5, 10.5, 10, 4); g.fill(); }
      else if (k === 'shelter') { g.beginPath(); g.moveTo(4, 10); g.lineTo(10, 5); g.lineTo(16, 10); g.stroke(); g.fillRect(6, 10, 1.6, 5.5); g.fillRect(12.4, 10, 1.6, 5.5); }
      else { g.font = '700 9px "Libre Franklin",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('WC', 10, 10.6); }
      return out(a);
    }
    return null;
  }
  function glyph(g, ev) {
    if (ev === 'germantown' || ev === 'whitemarsh' || ev === 'barrenhill') { g.font = '700 14px "Libre Caslon Text",Georgia,serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ev[0].toUpperCase(), 0, .8); return; }
    g.lineWidth = 1.7;
    if (ev === 'mills') { g.beginPath(); g.arc(0, 0, 5.4, 0, 7); g.stroke(); for (let i = 0; i < 4; i++) { const t = i * Math.PI / 4; g.beginPath(); g.moveTo(-7.4 * Math.cos(t), -7.4 * Math.sin(t)); g.lineTo(7.4 * Math.cos(t), 7.4 * Math.sin(t)); g.stroke(); } }
    else if (ev === 'settlers') { g.beginPath(); g.moveTo(-6.6, 0); g.lineTo(0, -6); g.lineTo(6.6, 0); g.stroke(); g.fillRect(-4.6, -.4, 9.2, 6); }
    else { g.beginPath(); g.moveTo(-7, 5); g.lineTo(-7, -1); g.lineTo(7, -1); g.lineTo(7, 5); g.lineTo(4.4, 5); g.arc(0, 5, 4.4, 0, Math.PI, true); g.closePath(); g.fill(); g.beginPath(); g.moveTo(-7.4, -4); g.lineTo(7.4, -4); g.stroke(); }
  }
  function mix(a, b, t) { const p = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), A = p(a), B = p(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
  function icons(map, isDark) { map.on('styleimagemissing', e => { if (map.hasImage(e.id)) return; const d = draw(e.id, isDark()); if (d) map.addImage(e.id, d, { pixelRatio: 2 }); }); }
  function clearIcons(map) { for (const id of map.listImages()) map.removeImage(id); }
  function markOld(net) { for (const f of net.features) if (f.properties.c <= 5 && OLD.test(f.properties.n)) f.properties.o = 1; return net; }
  const poiGeo = a => ({ type: 'FeatureCollection', features: a.map(([k, n, la, lo]) => ({ type: 'Feature', properties: { k, n }, geometry: { type: 'Point', coordinates: [lo, la] } })) });
  const iconURL = (name, dark) => { const d = draw(name, dark), c = document.createElement('canvas'); c.width = d.width; c.height = d.height; c.getContext('2d').putImageData(d, 0, 0); return c.toDataURL(); };
  const marksGeo = a => ({ type: 'FeatureCollection', features: (a || []).map(([n, la, lo]) => ({ type: 'Feature', properties: { n }, geometry: { type: 'Point', coordinates: [lo, la] } })) });
  return { marksGeo, style, draw, icons, clearIcons, landGeo, markOld, poiGeo, iconURL, SIDE, TOPIC, CERT, ROUTE, FC };
})();
