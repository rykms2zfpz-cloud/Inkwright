// The viewer inside the offline map (ADR 086). It is put into the file as text, so it imports nothing and asks for nothing.
// Every place is drawn inside the place around it. The camera always counts from one place (`cam.f`) and hands over to the
// next when you get close, so a galaxy and a tavern can be on one map without the numbers running out.
(() => {
  /** @type {(id: string) => any} */
  const $ = id => document.getElementById(id);
  const { title, places: P, stops, when = [], readers, AU } = JSON.parse($('data').textContent), LY = 9.4607e12;
  P.forEach((p, i) => { p.i = i; p.kids = []; if (p.up >= 0) P[p.up].kids.push(p); });
  let way = stops, onPath = new Set(stops);   // the path so far
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = $('map'), g = canvas.getContext('2d'), show = { layer: 'land', lines: true, path: true, names: true };
  let W = 0, H = 0, sel = -1, cam = { f: 0, x: 0, y: 0, s: 1 }, flight = 0, due = false;
  /** @type {any[]} */
  let hits = [];

  const el = (tag, text, more = {}) => { const e = Object.assign(document.createElement(tag), more); if (text != null) e.textContent = text; return e; };
  const fit = p => Math.min(W > 1000 ? W / 2 - 325 : W * 0.42, H * 0.42 / Math.max(p.tall, 0.3));
  // ---- the camera ----
  const outOf = c => { const p = P[c.f], s = c.s / p.r; return { f: p.up, x: c.x - p.x * s, y: c.y - p.y * s, s }; };
  const into = (c, k) => ({ f: k.i, x: c.x + k.x * c.s, y: c.y + k.y * c.s, s: c.s * k.r });
  const holds = (c, x, y) => Math.abs(x - c.x) <= c.s && Math.abs(y - c.y) <= c.s * P[c.f].tall;
  /** Hands over to the place around, or to the one inside that is under the mouse (or in the middle). */
  const settle = (ax = W / 2, ay = H / 2) => {
    while (P[cam.f].up >= 0 && cam.s < Math.min(200, fit(P[cam.f]) * 0.8)) cam = outOf(cam);   // on a small screen a whole place can be under 200
    for (;;) { const k = P[cam.f].kids.map(x => into(cam, x)).find(c => c.s > 320 && holds(c, ax, ay)); if (!k) break; cam = k; }
    const p = P[cam.f], most = Math.max(8000, ...p.kids.map(k => 500 / k.r)), s = Math.min(most, Math.max(p.up < 0 ? 80 : 0, cam.s));
    if (s !== cam.s) { const k = s / cam.s; cam = { ...cam, x: ax + (cam.x - ax) * k, y: ay + (cam.y - ay) * k, s }; }
  };
  const later = () => { if (!due) { due = true; requestAnimationFrame(() => { due = false; draw(); }); } };
  const zoom = (k, x, y) => {
    flight++;
    const near = k > 1 && hits.filter(h => h.s < 12 && Math.hypot(h.x - x, h.y - y) < 16).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    if (near) { cam.x -= near.x - x; cam.y -= near.y - y; }   // a far place is a dot: zoom to it, not past it
    cam = { ...cam, x: x + (cam.x - x) * k, y: y + (cam.y - y) * k, s: cam.s * k }; settle(x, y); later();
  };
  /** Flies to a place: out to the place both are in, then in, one step per place. */
  function fly(i) {
    const mine = ++flight, up = j => { const l = []; for (let k = j; k >= 0; k = P[k].up) l.push(k); return l; }, to = up(i), done = () => { cam = { f: i, x: W / 2, y: H / 2, s: fit(P[i]) }; draw(); };
    if (calm) return done();
    const from = up(cam.f), top = from.find(k => to.includes(k)), legs = [...from.slice(1, from.indexOf(top) + 1).map(k => ({ out: true, k })), ...(from[0] === top ? [{ out: true, k: top }] : []), ...to.slice(0, to.indexOf(top)).reverse().map(k => ({ out: false, k }))];
    const next = () => {
      if (mine !== flight) return;
      const leg = legs.shift();
      if (!leg) return done();
      if (leg.out && cam.f !== leg.k) cam = outOf(cam);
      const a = cam, p = P[leg.k], home = leg.out ? { f: leg.k, x: W / 2, y: H / 2, s: fit(p) } : null;
      const q = home ? { x: 0, y: 0 } : p, end = home ? home.s : fit(p) / p.r, start = performance.now(), time = Math.min(750, 160 + 60 * Math.abs(Math.log(end / a.s)));
      const step = now => {
        if (mine !== flight) return;
        const t = Math.min(1, (now - start) / time), s = a.s * (end / a.s) ** t, k = home && s > end ? 1 - (end / s) : 0;
        if (home && a.s > end) cam = { f: a.f, x: W / 2 + (a.x - W / 2) * (s / a.s) * k, y: H / 2 + (a.y - H / 2) * (s / a.s) * k, s };
        else if (end > a.s) cam = { f: a.f, x: W / 2 - q.x * s + (a.x - W / 2 + q.x * a.s) * (a.s / s) * (1 - t), y: H / 2 - q.y * s + (a.y - H / 2 + q.y * a.s) * (a.s / s) * (1 - t), s };
        else cam = { f: a.f, x: a.x + (W / 2 - q.x * end - a.x) * t, y: a.y + (H / 2 - q.y * end - a.y) * t, s };
        draw();
        if (t < 1) return requestAnimationFrame(step);
        if (!leg.out) cam = into(cam, p);
        next();
      };
      requestAnimationFrame(step);
    };
    next();
  }

  // ---- drawing ----
  const images = new Map();
  const image = src => { let m = images.get(src); if (!m) { m = new Image(); m.onload = later; m.src = src; images.set(src, m); } return m.complete && m.naturalWidth ? m : null; };
  /** Only the part of a picture that is on the screen. */
  function paint(src, x, y, s, h) {
    const m = image(src);
    if (!m) return;
    const a = Math.max(0, x - s), b = Math.max(0, y - h), c = Math.min(W, x + s), d = Math.min(H, y + h), kx = m.naturalWidth / (2 * s), ky = m.naturalHeight / (2 * h);
    if (c > a && d > b) g.drawImage(m, (a - x + s) * kx, (b - y + h) * ky, (c - a) * kx, (d - b) * ky, a, b, c - a, d - b);
  }
  /** One piece of a line, if any of it can be on the screen: far zoomed in, the rest would be endless dashes. */
  let open = false;
  const piece = (a, b, c, d, first) => {
    if ((a < 0 && c < 0) || (b < 0 && d < 0) || (a > W && c > W) || (b > H && d > H)) { open = false; return; }
    if (first || !open) g.moveTo(a, b);
    g.lineTo(c, d); open = true;
  };
  /** @type {any[]} */
  let words = [];
  const dot = (x, y, r, colour, ring) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = colour; g.fill(); if (ring) { g.strokeStyle = ring; g.lineWidth = 1.5; g.stroke(); } };
  function drawPlace(c) {
    const p = P[c.f], { x, y, s } = c, h = s * p.tall;
    if (x + s * 1.3 < 0 || x - s * 1.3 > W || y - h - 20 > H || y + h + s * 0.6 + 20 < 0) return;
    const colour = p.colour && p.colour !== '#000000' ? p.colour : p.scale === 'settlement' || p.scale === 'site' ? '#ffd76a' : '#8f95c9';
    if (p.up >= 0) hits.push({ i: p.i, x, y, s, h });
    if (p.up >= 0 && s < Math.min(W, H) * 0.3) words.push({ x, y: y + Math.max(h, 5) + 14, text: p.name + (show.path && onPath.has(p.i) && p.chapters.length ? ` · ${p.chapters[0].when.replace(/^Chapters? /, 'ch. ')}` : ''), rank: (p.canon ? 4 : 0) + (onPath.has(p.i) ? 4 : 0) + 3, bold: true });
    if (s < 5) { dot(x, y, 4.5, colour, '#fff'); if (p.i === sel) ring(x, y, 9); return; }
    const pic = p.pics && (p.pics[show.layer] || p.pics.land);
    if (pic) paint(pic, x, y, s, h);
    else if (s < 3e5) { g.beginPath(); g.arc(x, y, s, 0, 7); g.fillStyle = p.orbits ? 'rgba(4,5,12,.85)' : ['body', 'settlement', 'site'].includes(p.scale) ? colour : 'rgba(110,120,190,.10)'; g.globalAlpha = p.scale === 'settlement' ? 0.35 : 1; g.fill(); g.globalAlpha = 1; g.strokeStyle = 'rgba(170,178,230,.6)'; g.lineWidth = 1; g.stroke(); }
    if (p.i === sel && s < 4e3) { if (p.round) ring(x, y, s + 3); else { g.strokeStyle = '#ffd76a'; g.lineWidth = 2; g.strokeRect(x - s - 3, y - h - 3, 2 * s + 6, 2 * h + 6); } }
    if (p.orbits) sky(p, x, y, s);
    if (p.lines && show.lines && s > 130) for (const l of p.lines) { g.beginPath(); for (let i = 2; i < l.at.length; i += 2) piece(x + l.at[i - 2] * s, y + l.at[i - 1] * s, x + l.at[i] * s, y + l.at[i + 1] * s, i === 2); g.strokeStyle = l.kind === 'river' ? '#2f6fb0' : '#5b2d14'; g.lineWidth = Math.min(5, l.w * s / 420); g.setLineDash(l.kind === 'trail' ? [5, 4] : []); g.stroke(); }
    g.setLineDash([]);
    for (const t of p.names || []) {
      if (s < (t.big ? 170 : t.tier === 'city' ? 150 : t.tier === 'town' ? 330 : 800) || (t.big && (show.layer !== 'states' || s > 4000))) continue;
      const a = x + t.x * s, b = y + t.y * s;
      if (a < -50 || a > W + 50 || b < -20 || b > H + 20) continue;
      if (!t.big) dot(a, b, t.tier === 'city' ? 4 : 3, '#fff', '#111');
      words.push({ x: a, y: b + 14, text: t.name, note: t.note, rank: t.big ? 2 : t.tier === 'city' ? 1 : 0 });
    }
    if (s > 30) {
      if (show.lines) for (const k of p.kids) for (const w of k.ways) if (P[w].up === p.i) { g.beginPath(); g.moveTo(x + k.x * s, y + k.y * s); g.lineTo(x + P[w].x * s, y + P[w].y * s); g.strokeStyle = 'rgba(200,180,255,.55)'; g.lineWidth = 1.5; g.stroke(); }
      for (const k of p.kids) drawPlace(into(c, k));
    }
  }
  function sky(p, x, y, s) {
    const [a, b] = p.warm.map(v => v * s);
    if (b < 5e4) { g.beginPath(); g.arc(x, y, b, 0, 7); g.arc(x, y, a, 7, 0, true); g.fillStyle = 'rgba(60,150,90,.16)'; g.fill(); }
    for (const o of p.orbits) {
      if (o.r * s > 1e5) continue;
      g.beginPath(); g.arc(x, y, o.r * s, 0, 7); g.strokeStyle = 'rgba(150,160,205,.5)'; g.lineWidth = o.belt ? 5 : 1; g.setLineDash(o.belt && o.r * s < 3000 ? [2, 5] : []); g.stroke(); g.setLineDash([]);
      if (o.name && !o.belt) { const u = x + Math.cos(o.turn * 6.283185) * o.r * s, v = y + Math.sin(o.turn * 6.283185) * o.r * s; dot(u, v, 3, o.colour || '#999'); if (s > 90) words.push({ x: u, y: v + 13, text: o.name, rank: 0 }); }
    }
    dot(x, y, Math.max(4, 7e5 / p.km * s), p.sun === '#000000' ? '#222' : p.sun, p.sun === '#000000' ? '#ffb36b' : '');
  }
  const ring = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.strokeStyle = '#ffd76a'; g.lineWidth = 2; g.stroke(); };
  /** Where a place is on the screen, however far away. */
  function where(i) {
    const chain = new Map(); for (let c = cam; ; c = outOf(c)) { chain.set(c.f, c); if (P[c.f].up < 0) break; }
    const down = []; let k = i; while (!chain.has(k)) { down.push(P[k]); k = P[k].up; }
    return down.reverse().reduce(into, chain.get(k));
  }
  function road() {
    g.strokeStyle = '#ffb347'; g.lineWidth = 2.5; g.setLineDash([9, 6]);
    const at = way.map(where), seen = c => Math.abs(c.x - W / 2) < W * 3 && Math.abs(c.y - H / 2) < H * 3;
    for (let i = 1; i < at.length; i++) {
      let a = at[i - 1], b = at[i];
      if (!seen(a) && !seen(b)) continue;
      if (!seen(a)) [a, b] = [b, a];
      const d = Math.hypot(b.x - a.x, b.y - a.y), k = Math.min(1, 9000 / (d || 1));   // far away: only the direction
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k); g.stroke();
    }
    g.setLineDash([]);
  }
  function draw() {
    settle();
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); g.fillStyle = '#0b0c14'; g.fillRect(0, 0, W, H);
    hits = []; words = [];
    let c = cam;
    while (P[c.f].up >= 0 && c.s / P[c.f].r < 1e7) c = outOf(c);
    drawPlace(c);
    if (show.path) road();
    const full = [];
    if (show.names) for (const w of words.sort((a, b) => b.rank - a.rank)) {
      g.font = `${w.bold ? 600 : 400} ${w.rank ? 14 : 12.5}px system-ui, sans-serif`;
      const l = g.measureText(w.text).width / 2 + 3, box = [w.x - l, w.y - 12, w.x + l, w.y + 4];
      if (full.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      full.push(box); g.textAlign = 'center'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(5,6,12,.85)'; g.lineJoin = 'round'; g.strokeText(w.text, w.x, w.y); g.fillStyle = '#fff'; g.fillText(w.text, w.x, w.y);
    }
    scale(); trail();
  }
  function scale() {
    const p = P[cam.f], bar = $('bar');
    if (!p.km) { bar.textContent = 'Between planes there is no distance'; return; }
    const want = p.km / cam.s * 150, [unit, name] = want > LY * 0.05 ? [LY, 'light-years'] : want > AU * 0.02 ? [AU, 'AU (Earth to Sun)'] : want > 1 ? [1, 'km'] : [0.001, 'm'];
    const n = want / unit, ten = 10 ** Math.floor(Math.log10(n)), nice = ([5, 2, 1].find(k => k * ten <= n) || 1) * ten;
    bar.replaceChildren(`${Number(nice.toPrecision(2)).toLocaleString('en')} ${name}`, el('i', null)); bar.lastChild.style.width = `${nice * unit / p.km * cam.s}px`;
  }

  // ---- the panels ----
  const link = (i, extra) => { const li = el('li'), b = el('button', P[i].name, { onclick: () => go(i) }); li.append(b); if (extra) li.append(el('span', ` ${extra}`, { className: 'dim' })); return li; };
  const go = i => { pick(i); fly(i); };
  let last = -1;
  function trail() {
    if (cam.f === last) return;
    last = cam.f;
    const l = []; for (let k = cam.f; k >= 0; k = P[k].up) l.unshift(link(k));
    $('trail').replaceChildren(...l);
  }
  function pick(i) {
    sel = i; later();
    const box = $('right'); box.hidden = i < 0;
    if (i < 0) return;
    const p = P[i], part = (t, items) => (items.length ? [el('h3', t), ...items] : []), list = xs => { const u = el('ul'); u.append(...xs); return u; };
    box.replaceChildren(el('h2', p.name), el('p', p.what, { className: 'dim' }), ...(p.canon ? [el('p', 'In the story', { className: 'dim' })] : []),
      el('button', 'Go there', { onclick: () => fly(i) }), ' ', el('button', 'Close', { onclick: () => { pick(-1); canvas.focus(); } }), ...(p.sure ? [] : [el('p', 'No map says where this is. It is drawn at a free spot.', { className: 'dim' })]),
      ...(p.notes ? [el('p', p.notes, { className: 'pre' })] : []), ...part('Chapters', p.chapters.map(c => el('p', `${c.when}${c.goal ? `: ${c.goal}` : ''}`))), ...part('States', p.lives.length ? [el('p', p.lives.join(', '))] : []),
      ...part('Inside', p.kids.length ? [list(p.kids.map(k => link(k.i)))] : []), ...part('Ideas', p.ideas.map(h => el('p', `${h.title}: ${h.text}`))), ...part('Laws', p.laws.length ? [el('p', p.laws.join(', '), { className: 'dim' })] : []));
  }
  function find() {
    const q = $('find').value.trim().toLowerCase(), all = P.filter(p => !q || p.name.toLowerCase().includes(q));
    $('found').replaceChildren(...all.slice(0, 60).map(p => link(p.i, p.what)));
    $('count').textContent = all.length > 60 ? `${all.length - 60} more. Type a part of the name.` : all.length ? '' : 'No place has this name.';
  }
  const left = el('aside', null, { id: 'left' }), row = el('div', null, { className: 'row' }), choose = el('select', null, { id: 'layer' }), label = el('label', 'Show '), search = el('input', null, { id: 'find', type: 'search', placeholder: 'Find a place' });
  search.setAttribute('aria-label', 'Find a place');
  for (const [v, t] of [['land', 'Landscapes'], ['states', 'States'], ['magic', 'Magic']]) choose.append(el('option', t, { value: v }));
  choose.onchange = () => { show.layer = choose.value; later(); };
  label.append(choose); if (!readers) row.append(label);   // readers get the landscapes only
  for (const [k, t] of [['path', 'Path'], ['lines', 'Ways and rivers'], ['names', 'Names']]) { const l = el('label'), b = el('input', null, { type: 'checkbox', checked: true, onchange: () => { show[k] = b.checked; later(); } }); l.append(b, ` ${t}`); row.append(l); }
  const most = Math.max(0, ...when);
  if (most > 1) {   // the last step is the whole path, also the stops without a chapter
    const l = el('label', 'Path up to chapter ', { className: 'row' }), b = el('input', null, { id: 'upto', type: 'range', min: 1, max: most, value: most }), t = el('span', 'all');
    b.oninput = () => { const n = Number(b.value), all = n >= most; way = all ? stops : stops.filter((_, k) => when[k] && when[k] <= n); onPath = new Set(way); t.textContent = all ? 'all' : n; b.setAttribute('aria-valuetext', all ? 'the whole path' : `chapter ${n}`); later(); };
    l.append(b, t); row.append(l);
  }
  const more = el('details', null, { open: innerHeight > 600 }); more.append(el('summary', 'Places'), el('ul', null, { id: 'found' }), el('p', null, { id: 'count', className: 'dim' }));
  const zoomers = el('div', null, { className: 'row' });
  zoomers.append(el('button', 'Closer', { onclick: () => zoom(1.8, W / 2, H / 2) }), el('button', 'Further', { onclick: () => zoom(1 / 1.8, W / 2, H / 2) }), el('button', 'Whole map', { onclick: () => fly(0) }));
  left.append(el('h1', title), el('ul', null, { id: 'trail' }), row, zoomers, search, more, el('p', `Drag to move, scroll to zoom, click for details. Keys: arrows, + and −. ${readers ? `The places known by chapter ${readers}.` : 'This file holds all your notes: think before you share it.'}`, { className: 'dim' }));
  document.body.append(left, el('aside', null, { id: 'right', hidden: true }), el('div', null, { id: 'bar' }));
  $('right').setAttribute('aria-label', 'About this place'); left.setAttribute('aria-label', 'Places and layers'); $('right').setAttribute('aria-live', 'polite');
  search.oninput = find; find();

  // ---- hands ----
  const fingers = new Map(); let moved = 0;
  canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, e); if (fingers.size === 1) moved = 0; flight++; };
  canvas.onpointermove = e => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const other = [...fingers.values()].find(f => f.pointerId !== e.pointerId);
    if (other) zoom(Math.hypot(e.clientX - other.clientX, e.clientY - other.clientY) / (Math.hypot(was.clientX - other.clientX, was.clientY - other.clientY) || 1), (e.clientX + other.clientX) / 2, (e.clientY + other.clientY) / 2);
    cam.x += (e.clientX - was.clientX) / fingers.size; cam.y += (e.clientY - was.clientY) / fingers.size;
    moved += Math.abs(e.clientX - was.clientX) + Math.abs(e.clientY - was.clientY); fingers.set(e.pointerId, e); later();
  };
  canvas.onpointerup = canvas.onpointercancel = e => {
    fingers.delete(e.pointerId);
    if (moved > 5 || e.type !== 'pointerup') return;
    const near = hits.filter(h => h.s < 5000 && Math.abs(e.clientX - h.x) <= Math.max(10, h.s) && Math.abs(e.clientY - h.y) <= Math.max(10, h.h)).sort((a, b) => a.s - b.s)[0];
    pick(near ? near.i : -1);
  };
  canvas.ondblclick = e => zoom(2.5, e.clientX, e.clientY);
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-Math.max(-300, Math.min(300, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0022), e.clientX, e.clientY); }, { passive: false });
  canvas.onkeydown = e => {
    const d = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
    if (d) { cam.x += d[0]; cam.y += d[1]; flight++; later(); } else if (e.key === '+' || e.key === '=') zoom(1.4, W / 2, H / 2); else if (e.key === '-') zoom(1 / 1.4, W / 2, H / 2); else if (e.key === 'Escape') pick(-1); else return;
    e.preventDefault();
  };
  const size = () => { W = innerWidth; H = innerHeight; canvas.width = W * devicePixelRatio; canvas.height = H * devicePixelRatio; later(); };
  addEventListener('resize', size); size();
  cam = { f: 0, x: W / 2, y: H / 2, s: fit(P[0]) }; draw();
  Object.assign(window, { inkwrightMap: { go, at: () => ({ ...cam, name: P[cam.f].name }), where, P } });
})();
