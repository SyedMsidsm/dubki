// The dirt on the first screen. Drag to dig, and the water finds its way down.
// It is only for fun: both choices work at once, whether you dig or not.

import { INK, asUrl, dirtTile } from './art.js';

export function digging({ canvas, prize, solid, onWin }) {
  const CELL = 8, REACH = 21;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const ctx = canvas.getContext('2d');
  const dirt = document.createElement('canvas');
  const mud = dirt.getContext('2d');
  const base = document.createElement('canvas');
  const paint = base.getContext('2d');
  const EMPTY = 0, DIRT = 1, ROCK = 2;
  let W, H, cols, rows, ground, wet, chamber, last, won, frame, still, scale, running;

  const at = (c, r) => r * cols + c;

  // Three layers of the same dug shape, each a little smaller: ink line, pale rim, hole.
  // Kept apart so a new scrape never draws over an older rim.
  const layers = [9, 5.5, 0].map((grow) => { const c = document.createElement('canvas'); return { grow, c, pen: c.getContext('2d') }; });
  function compose() {
    mud.setTransform(1, 0, 0, 1, 0, 0);
    mud.globalCompositeOperation = 'copy'; mud.drawImage(base, 0, 0);
    mud.globalCompositeOperation = 'source-over'; mud.drawImage(layers[0].c, 0, 0); mud.drawImage(layers[1].c, 0, 0);
    mud.globalCompositeOperation = 'destination-out'; mud.drawImage(layers[2].c, 0, 0);
  }
  function scrape(x, y, reach = REACH) {
    for (const { grow, pen } of layers) { pen.beginPath(); pen.arc(x, y, reach + grow, 0, 7); pen.fill(); }
    for (let r = Math.max(0, Math.floor((y - reach) / CELL)); r <= Math.min(rows - 1, (y + reach) / CELL); r++) {
      for (let c = Math.max(0, Math.floor((x - reach) / CELL)); c <= Math.min(cols - 1, (x + reach) / CELL); c++) {
        const dx = (c + 0.5) * CELL - x, dy = (r + 0.5) * CELL - y;
        if (dx * dx + dy * dy < (reach - 1) ** 2 && ground[at(c, r)] === DIRT) ground[at(c, r)] = EMPTY;
      }
    }
  }
  function tunnel(x0, y0, x1, y1, reach) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 7));
    for (let i = 0; i <= n; i++) scrape(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, reach);
  }
  const look = () => ({ rim: document.documentElement.dataset.look === 'night' ? '#C98563' : '#F6C184' });

  async function reset() {
    cancelAnimationFrame(frame);
    W = canvas.clientWidth; H = canvas.clientHeight;
    if (!W || !H) return;
    scale = Math.min(2, devicePixelRatio || 1);
    for (const c of [canvas, dirt, base, ...layers.map((l) => l.c)]) { c.width = W * scale; c.height = H * scale; }
    for (const pen of [ctx, paint, ...layers.map((l) => l.pen)]) pen.setTransform(scale, 0, 0, scale, 0, 0);
    layers.forEach((l, i) => { l.pen.fillStyle = [INK, look().rim, '#000'][i]; });
    cols = Math.ceil(W / CELL); rows = Math.ceil(H / CELL);
    ground = new Uint8Array(cols * rows).fill(DIRT);
    wet = new Uint8Array(cols * rows);
    won = false; still = 0; last = null;

    const tile = new Image();
    tile.src = asUrl(dirtTile(document.documentElement.dataset.look === 'night')).slice(5, -2);
    await tile.decode();
    paint.fillStyle = paint.createPattern(tile, 'repeat');
    paint.fillRect(0, 0, W, H);

    // The words and choices stay dry: water runs around them.
    const home = canvas.getBoundingClientRect();
    let low = 0;
    for (const el of solid()) {
      const b = el.getBoundingClientRect();
      if (!b.width) continue;
      low = Math.max(low, b.bottom - home.top);
      for (let r = Math.floor((b.top - home.top) / CELL); r <= (b.bottom - home.top) / CELL; r++)
        for (let c = Math.floor((b.left - home.left) / CELL); c <= (b.right - home.left) / CELL; c++)
          if (r >= 0 && c >= 0 && r < rows && c < cols) ground[at(c, r)] = ROCK;
    }

    // Where things sit: beside the words when there is room, under them when there is not.
    const wide = W > 640;
    const left = wide ? W * 0.62 : W * 0.06, right = W * (wide ? 0.95 : 0.94);
    const roof = wide ? H * 0.08 : Math.max(H * 0.665, low + 16);
    const room = wide ? H > 420 : H - roof > 190;
    canvas.parentElement.classList.toggle('no-dig', !room);
    if (!room) { compose(); draw(); return; } // a short screen keeps only the words
    const pool = { x: left + 40, y: roof + 34, w: (right - left) * (wide ? 0.62 : 0.3), h: wide ? 74 : 34 };
    chamber = { x: right - (wide ? 104 : 74), y: H - (wide ? 96 : 66), r: wide ? 74 : 50 };
    tunnel(pool.x, pool.y, pool.x + pool.w, pool.y + 6, pool.h / 2);
    scrape(chamber.x, chamber.y, chamber.r);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const y = (r + 0.5) * CELL, x = (c + 0.5) * CELL;
      if (ground[at(c, r)] === EMPTY && y < roof + pool.h * 1.5 && y > roof + pool.h * 0.3 && x < pool.x + pool.w + pool.h) wet[at(c, r)] = 1;
    }
    // A dotted line from the pool towards the bottle.
    paint.strokeStyle = look().rim; paint.lineWidth = 5; paint.lineCap = 'round'; paint.setLineDash([1, 15]);
    paint.beginPath(); paint.moveTo(pool.x + pool.w * 0.6, pool.y + pool.h * 0.5 + 24);
    paint.quadraticCurveTo(pool.x + pool.w * 0.35, (pool.y + chamber.y) / 2 + 20, chamber.x - 12, chamber.y - chamber.r - 14);
    paint.stroke(); paint.setLineDash([]);

    compose();
    prize.style.transform = `translate(${chamber.x - (wide ? 52 : 36)}px, ${chamber.y - (wide ? 62 : 44)}px)`;
    prize.style.width = `${wide ? 104 : 72}px`;
    prize.classList.remove('won');
    draw(); run();
  }

  let turn = 0;
  function step() {
    let moved = 0;
    turn ^= 1;
    for (let r = rows - 2; r >= 0; r--) for (let i = 0; i < cols; i++) {
      const c = turn ? i : cols - 1 - i;
      if (!wet[at(c, r)]) continue;
      const free = (cc, rr) => cc >= 0 && cc < cols && !ground[at(cc, rr)] && !wet[at(cc, rr)];
      let to = null;
      if (free(c, r + 1)) to = [c, r + 1];
      else {
        const side = Math.random() < 0.5 ? 1 : -1;
        if (free(c + side, r + 1) && free(c + side, r)) to = [c + side, r + 1];
        else if (free(c - side, r + 1) && free(c - side, r)) to = [c - side, r + 1];
        else for (const d of [side, -side]) { // look along the surface for somewhere lower
          let k = 1;
          while (k < 26 && free(c + d * k, r) && !free(c + d * k, r + 1)) k++;
          if (k > 1 && k < 26 && free(c + d * k, r)) { to = [c + d * Math.min(3, k), r]; break; }
          if (k === 1 && free(c + d, r)) { to = [c + d, r]; break; }
        }
      }
      if (to) { wet[at(c, r)] = 0; wet[at(...to)] = 1; moved++; }
    }
    return moved;
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const drops = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (wet[at(c, r)]) drops.push([(c + 0.5) * CELL, (r + 0.5) * CELL, r && !wet[at(c, r - 1)]]);
    for (const [size, colour, lift, topOnly] of [[10.5, INK, 0], [7.5, '#36C5E3', 0], [0, '#C5F4FA', 0, true]]) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      for (const [x, y, top] of drops) if (topOnly) { if (top) ctx.rect(x - 4.5, y - 5, 9, 3); } else { ctx.moveTo(x + size, y + lift); ctx.arc(x, y + lift, size, 0, 7); }
      ctx.fill();
    }
    ctx.drawImage(dirt, 0, 0, W, H);
  }

  function run() {
    cancelAnimationFrame(frame);
    if (calm.matches) return;
    let before = 0, moved = 1;
    const tick = (now) => {
      // The same speed on a slow screen and a fast one.
      const due = before ? Math.min(6, Math.round((now - before) / 14)) : 1;
      if (!due) { frame = requestAnimationFrame(tick); return; }
      before = now;
      for (let i = 0; i < due; i++) moved = step();
      draw();
      still = moved ? 0 : still + 1;
      if (!won) {
        let in_ = 0;
        for (let r = Math.floor((chamber.y - chamber.r) / CELL); r < Math.min(rows, (chamber.y + chamber.r) / CELL); r++)
          for (let c = Math.floor((chamber.x - chamber.r) / CELL); c < Math.min(cols, (chamber.x + chamber.r) / CELL); c++) in_ += wet[at(c, r)];
        if (in_ > (chamber.r / CELL) ** 2 * 0.9) { won = true; prize.classList.add('won'); onWin(); }
      }
      running = still < 40;
      if (running) frame = requestAnimationFrame(tick);
    };
    running = true;
    frame = requestAnimationFrame(tick);
  }

  const spot = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  canvas.addEventListener('pointerdown', (e) => { if (!ground) return; canvas.setPointerCapture(e.pointerId); last = spot(e); scrape(...last); compose(); wake(); });
  canvas.addEventListener('pointermove', (e) => { if (!last) return; const now = spot(e); tunnel(...last, ...now); compose(); last = now; wake(); });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { last = null; });
  function wake() { still = 0; if (calm.matches) draw(); else if (!running) run(); }

  return { reset, stop: () => { running = false; cancelAnimationFrame(frame); } };
}
