import { CHOICE_ART, badge, bottle, cog, colourOf, diver, icon, paintTiles, wheel } from './art.js';
import { digging } from './dig.js';
import { readExport } from './export.js';
import { hits, search, snippet, warm, words } from './search.js';
import { LAST, guide } from './steps.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const dark = matchMedia('(prefers-color-scheme: dark)');
const OUT = 'cubic-bezier(.23, 1, .32, 1)';
const MOST_BOTTLES = 44; // more than this and they get too thin to see
const ROWS = 120;        // rows drawn at a time, so a long list stays fast

// ---- What the laptop remembers ----------------------------------------------
// The app was called Maachis at first. That name stays in the places only the
// program sees, so nobody loses their settings, library or phone file.

const memory = {
  read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`maachis.${key}`)) ?? fallback; } catch { return fallback; }
  },
  write(key, value) {
    try { localStorage.setItem(`maachis.${key}`, JSON.stringify(value)); } catch { /* private window: this visit only */ }
  },
};

let look = memory.read('look', 'auto');

// ---- Your reels ----------------------------------------------------------------

let REELS = [];
let names = {};      // each box's name, by its id
let demo = false;    // the 20 made-up reels, which never touch your library
let rev = 0;         // how far the list here has caught up with the library
let work = {};       // what the reading step is doing

/** Ask the program behind this window. Throws an Error with words fit to show. */
async function ask(what, body, headers = {}) {
  let answer;
  try {
    answer = await fetch(`api/${what}`, { method: body === undefined ? 'GET' : 'POST', body, headers: { 'X-App': 'maachis', ...headers } });
  } catch {
    throw new Error('Dubki has stopped. Close this window and open it again.');
  }
  const said = await answer.json().catch(() => ({}));
  if (!answer.ok) throw new Error(said.problem ?? 'Something went wrong. Close Dubki and open it again.');
  return said;
}

/** Fetch what changed. True when something did. */
async function catchUp() {
  const got = await ask(`library?since=${rev}`);
  const renamed = JSON.stringify(got.names) !== JSON.stringify(names);
  names = got.names;
  rev = got.rev;
  if (got.reels.length) {
    const all = new Map(REELS.map((r) => [r.id, r]));
    for (const r of got.reels) all.set(r.id, r);
    REELS = [...all.values()].sort((a, b) => b.at - a.at);
    warm(got.reels);
  }
  return got.reels.length > 0 || renamed;
}

async function openDemo() {
  const { GROUPS, REELS: made } = await import('./reels.js');
  demo = true;
  names = { ...GROUPS };
  REELS = made;
}

// ---- Small builders -----------------------------------------------------------

function make(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c != null));
  return el;
}
const drawn = (tag, className, svg) => make(tag, { className, innerHTML: svg });
const plural = (n, one = 'reel', many = 'reels') => `${n} ${n === 1 ? one : many}`;
const current = (el, on) => (on ? el.setAttribute('aria-current', 'true') : el.removeAttribute('aria-current'));
const narrow = () => app.clientWidth <= 640; // one column, and the card slides up over the list

/** Text with the searched words marked, built from text nodes only. */
function marked(text, wanted) {
  const out = document.createDocumentFragment();
  if (!wanted.length) { out.append(text); return out; }
  for (const bit of text.split(/([\p{L}\p{N}\p{M}]+)/u)) out.append(bit && hits(bit, wanted) ? make('mark', { textContent: bit }) : bit);
  return out;
}

// ---- Where we are ----------------------------------------------------------------
// The address holds the box and the reel (#/food/pasta), so Alt+Left goes back.

let box = 'all';     // 'all', 'gone', or a group's id
let query = '';
let shown = [];      // the reels in the list right now
let chosen = null;   // the reel on the sign

const inBox = (id) => (id === 'all' ? REELS : id === 'gone' ? REELS.filter((r) => r.gone) : REELS.filter((r) => r.group === id));
const boxName = (id) => ({ all: 'All reels', gone: "Reels that won't open" }[id] ?? names[id]);

function readAddress() {
  const [id = '', reel = ''] = location.hash.replace(/^#\/?/, '').split('/');
  box = id === 'gone' || Object.hasOwn(names, id) ? id : 'all';
  query = '';
  $('q').value = '';
  refresh({ want: reel });
}

/** Work out the list again and redraw. `want` is the reel to keep on the sign.
    `clicked` lets the sign swing: keys and typing change things at once. */
function refresh({ want, clicked = false, stay = false } = {}) {
  const before = chosen;
  const top = $('rows').scrollTop;
  const held = stay && document.activeElement.closest?.('.row')?.dataset.id;
  const wanted = query ? words(query) : [];
  shown = query ? search(REELS, names, query) : inBox(box);
  chosen = shown.find((r) => r.id === want) ?? shown[0] ?? null;
  app.dataset.find = query && shown.length ? 'yes' : 'no';
  $('fill').classList.toggle('on', Boolean(query));
  drawBoxes();
  drawList(wanted, stay);
  if (stay) $('rows').scrollTop = top;
  if (held) $('rows').querySelector(`[data-id="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
  drawTank();
  if (chosen !== before || !chosen) drawCard(clicked);
  remember(false);
}

function choose(reel, clicked) {
  if (!reel || reel === chosen) return;
  chosen = reel;
  for (const row of $('rows').querySelectorAll('.row')) current(row, row.dataset.id === reel.id);
  drawTank();
  drawCard(clicked);
  remember(false);
}

function openBox(id, clicked = false) {
  if (id === box && !query) return;
  box = id;
  query = '';
  $('q').value = '';
  shutForm();
  remember(true);
  refresh({ clicked });
  $('rows').scrollTop = 0;
}

function remember(newStep) {
  if (query) return;
  const address = `#/${box}${chosen && !newStep ? `/${chosen.id}` : ''}`;
  if (newStep) history.pushState(null, '', address);
  else history.replaceState(null, '', address);
}

// ---- Drawing -----------------------------------------------------------------------

function drawBoxes() {
  const boxes = $('boxes');
  const ids = ['all', ...Object.keys(names)];
  if (boxes.dataset.key !== ids.join()) {
    boxes.dataset.key = ids.join();
    boxes.replaceChildren(...ids.map((id) => {
      const hatch = make('span', { className: 'hatch' }, make('i'));
      hatch.insertAdjacentHTML('beforeend', icon(id, names[id]));
      const button = make('button', { className: 'box', type: 'button' }, hatch, make('b', { dir: 'auto' }), make('small'));
      button.dataset.box = id;
      return make('li', {}, button);
    }));
  }
  for (const button of boxes.querySelectorAll('.box')) {
    const id = button.dataset.box;
    // While searching, each box says how many of the matches are in it, and its porthole fills up.
    const n = query ? (id === 'all' ? shown : shown.filter((r) => r.group === id)).length : inBox(id).length;
    button.querySelector('b').textContent = button.title = boxName(id);
    button.querySelector('small').textContent = n;
    button.setAttribute('aria-label', `${boxName(id)}, ${plural(n)}`);
    button.querySelector('.hatch i').style.setProperty('--level', query && n ? 0.35 + 0.65 * n / shown.length : 0);
    button.classList.toggle('none', Boolean(query) && !n && id !== 'all');
    current(button, query ? id === 'all' : id === box);
  }
}

function drawList(wanted, stay) {
  $('clear').hidden = !query;
  $('rename').hidden = Boolean(query) || ['all', 'gone', 'unsorted'].includes(box);
  $('list-name').textContent = !query ? boxName(box) : shown.length ? plural(shown.length, 'match', 'matches') : 'No match yet';
  $('count').textContent = query ? $('list-name').textContent : '';
  if (!shown.length) {
    const ideas = query && demo ? ['leaking tap', 'tired dinner', 'لاہور', 'لبنة'] : [];
    $('rows').replaceChildren(make('li', { className: 'ideas' }, ideas.length ? 'Try one of these' : query ? 'Try fewer words, or the same words in another language.' : 'Nothing in here yet.'),
      ...ideas.map((idea) => {
        const button = make('button', { className: 'row', type: 'button' }, make('b', { textContent: idea, dir: 'auto' }));
        button.dataset.idea = idea;
        return make('li', {}, button);
      }));
    return;
  }
  const have = stay ? Math.max(ROWS, $('rows').children.length) : ROWS;
  $('rows').replaceChildren();
  moreRows(wanted, Math.max(have, shown.indexOf(chosen) + 1));
}

/** Draw rows until there are `upTo` of them. The rest wait until you scroll. */
function moreRows(wanted, upTo) {
  $('rows').append(...shown.slice($('rows').children.length, upTo).map((reel) => makeRow(reel, wanted)));
}

function makeRow(reel, wanted) {
  // When the word is only in the caption or the speech, show that bit.
  const heard = wanted.length && reel.text && !hits(`${reel.title} ${reel.why} ${reel.said ?? ''}`, wanted) ? snippet(reel.text, wanted) : '';
  const row = make('button', { className: `row${reel.gone ? ' gone' : ''}${reel.read === '' ? ' unread' : ''}`, type: 'button' },
    make('b', { dir: 'auto' }, marked(reel.title, wanted)),
    reel.said && wanted.length && hits(reel.said, wanted) ? make('small', { dir: 'auto' }, marked(reel.said, wanted)) : null,
    make('small', { dir: 'auto' }, marked(heard || reel.why || `By ${reel.by}`, wanted)));
  row.dataset.id = reel.id;
  current(row, reel === chosen);
  return make('li', {}, row);
}

/** Matches float. The rest lie on the bottom. The diver lifts the chosen one. */
function drawTank() {
  const holder = $('bottles');
  const many = shown.length ? shown : REELS;
  const from = Math.floor(Math.max(0, many.indexOf(chosen)) / MOST_BOTTLES) * MOST_BOTTLES; // the lot with the chosen one in it
  const all = REELS.length <= MOST_BOTTLES ? REELS : many.slice(from, from + MOST_BOTTLES);
  const key = all.map((r) => `${r.id} ${r.group} ${Boolean(r.gone)}`).join();
  if (holder.dataset.key !== key) {
    holder.dataset.key = key;
    holder.classList.toggle('crowd', all.length > 26);
    holder.replaceChildren(...all.map((r, i) => {
      const b = make('button', { className: 'bottle', type: 'button', tabIndex: -1, innerHTML: bottle(colourOf(r.group), r.gone) });
      b.dataset.id = r.id;
      b.style.setProperty('--x', (i + 0.5) / all.length);
      b.style.setProperty('--lie', `${(i % 2 ? -1 : 1) * (74 + (i * 7) % 14)}deg`);
      b.style.setProperty('--tilt', `${((i * 5) % 13) - 6}deg`);
      return b;
    }));
    void holder.offsetWidth; // so new bottles rise from the bottom
  }
  const up = new Set(shown.map((r) => r.id));
  const rise = $('water').clientHeight - 82;
  [...holder.children].forEach((b, i) => {
    b.style.setProperty('--rise', rise + (i * 5) % 9);
    b.classList.toggle('up', up.has(b.dataset.id));
    b.classList.toggle('picked', b.dataset.id === chosen?.id);
  });
  const mood = chosen ? 'happy' : 'worried';
  if ($('swimmer').dataset.mood !== mood) {
    $('swimmer').dataset.mood = mood;
    $('swimmer').innerHTML = diver(mood, chosen ? 'lift' : '');
  }
  const at = all.indexOf(chosen);
  const x = at < 0 ? 0.5 : narrow() ? 0.3 : (at + 0.5) / all.length;
  $('swimmer').style.transform = `translateX(${26 + x * holder.clientWidth}px)`;
}

const cardTop = (id, text) => make('p', { className: 'card-top' }, drawn('span', '', icon(id, names[id])), make('bdi', { textContent: text }));
const fact = (name, text, props = {}) => make('div', {}, make('dt', { textContent: name }), make('dd', { textContent: text, ...props }));

function drawCard(clicked) {
  const card = $('card');
  const r = chosen;
  card.scrollTop = 0;
  $('open').hidden = !r || Boolean(r.gone);
  $('gone').hidden = Boolean(r) && !r.gone;
  $('gone').textContent = r ? 'Instagram no longer shows this reel. Your card stays here.' : query ? 'Press Esc to see all your reels again' : 'Pick another box';
  card.style.setProperty('--colour', r ? colourOf(r.group) : 'var(--iron)');
  if (!r) {
    card.replaceChildren(...(query
      ? [cardTop('gone', 'Nothing came up'), make('h2', { textContent: 'No match yet' }),
        make('dl', {}, make('dd', {}, 'Nothing fits ', make('bdi', { textContent: `“${query}”` }), '. Try a place, a person, or what you wanted it for.'))]
      : [cardTop(box, boxName(box)), make('h2', { textContent: 'Empty box' }), make('dl', {}, make('dd', { textContent: 'There are no reels in here.' }))]));
    return;
  }
  const from = r.note ? ` ${r.note}, so this card is from its caption.` : r.read === 'caption' ? ' From its caption so far.'
    : r.what || demo ? '' : r.read ? ' The AI could not describe it.' : ' Not read yet.';
  card.replaceChildren(cardTop(r.group, names[r.group]),
    make('h2', { textContent: r.title, dir: 'auto', className: r.title.length > 40 ? 'long' : '' }),
    ...(r.said ? [make('p', { className: 'said', dir: 'auto', textContent: r.said })] : []),
    r.what ? make('dl', {}, fact('What it is', r.what), fact("What it's for", r.why))
      : make('dl', {}, fact(r.text ? 'What its caption says' : 'What it is', r.text || 'It has no caption. Open it to see.', { dir: 'auto', className: 'raw' })),
    make('p', { className: 'from', textContent: `By ${r.by}, saved ${r.saved}.${from}` }));
  // The sign swings on its chains, but only when a hand moved it.
  if (clicked && !calm.matches && !narrow()) {
    $('sign').getAnimations().forEach((a) => a.cancel());
    $('sign').animate([{ transform: 'rotate(1.6deg)' }, { transform: 'rotate(-.9deg)', offset: 0.35 }, { transform: 'rotate(.35deg)', offset: 0.68 }, { transform: 'none' }], { duration: 640, easing: 'ease-out' });
  }
}

// ---- Mouse ----------------------------------------------------------------------------

$('boxes').addEventListener('click', (e) => {
  const button = e.target.closest('.box');
  if (button) openBox(button.dataset.box, true);
});
$('rows').addEventListener('click', (e) => {
  const row = e.target.closest('.row');
  if (!row) return;
  if (row.dataset.idea) { $('q').value = row.dataset.idea; type(); $('q').focus(); return; }
  choose(shown.find((r) => r.id === row.dataset.id), true);
  if (narrow()) { app.dataset.card = 'on'; $('card-shut').focus({ preventScroll: true }); }
});
$('rows').addEventListener('dblclick', (e) => { if (e.target.closest('.row[data-id]')) openReel(); });

function shutCard() {
  app.dataset.card = 'off';
  $('rows').querySelector('[aria-current]')?.focus({ preventScroll: true });
}
$('card-shut').addEventListener('click', shutCard);

const hideTip = () => $('tip').classList.remove('on');
$('bottles').addEventListener('click', (e) => {
  const reel = REELS.find((r) => r.id === e.target.closest('.bottle')?.dataset.id);
  if (!reel) return;
  hideTip();
  if (!shown.includes(reel)) { // a bottle from another box: go to all reels, where it is
    query = '';
    $('q').value = '';
    box = 'all';
    shutForm();
    remember(true);
    refresh({ want: reel.id, clicked: true });
  } else choose(reel, true);
  showRow();
});
$('bottles').addEventListener('pointerover', (e) => {
  const b = e.target.closest('.bottle');
  const reel = REELS.find((r) => r.id === b?.dataset.id);
  if (!reel || reel === chosen) return hideTip();
  const tip = $('tip');
  tip.textContent = reel.title;
  const x = b.offsetLeft + 26 + b.offsetWidth / 2 - tip.offsetWidth / 2;
  tip.style.transform = `translateX(${Math.max(8, Math.min($('water').clientWidth - tip.offsetWidth - 8, x))}px)`;
  tip.classList.add('on');
});
$('bottles').addEventListener('pointerleave', hideTip);

// ---- Search ------------------------------------------------------------------------------

function type() {
  shutForm();
  query = $('q').value.trim();
  if (!query) box = 'all';
  refresh({ want: query ? undefined : chosen?.id });
  $('rows').scrollTop = 0;
}
$('q').addEventListener('input', type);
$('clear').addEventListener('click', () => { $('q').value = ''; type(); $('q').focus(); });

// ---- Keys -----------------------------------------------------------------------------------

function showRow() { $('rows').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.isComposing) {
    if ($('sheet').classList.contains('on')) return settings(false);
    if (['paste', 'steps'].includes(app.dataset.screen)) return bringing ? undefined : go('first');
    if (app.dataset.screen === 'first') return REELS.length ? go('search') : undefined;
    if (app.dataset.card === 'on') return shutCard();
  }
  if (app.dataset.screen !== 'search' || $('main').inert || app.dataset.card === 'on') return;
  if (e.ctrlKey && e.key !== 'k' || e.altKey || e.metaKey || e.isComposing) return;
  const inSearch = e.target === $('q');
  if (!inSearch && e.target.matches('input')) { if (e.key === 'Escape') { shutForm(); $('rename').focus(); } return; }

  if (e.ctrlKey || (e.key === '/' && !inSearch)) { e.preventDefault(); $('q').focus(); $('q').select(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const at = shown.indexOf(chosen) + (e.key === 'ArrowDown' ? 1 : -1);
    const next = Math.max(0, Math.min(shown.length - 1, at));
    if (next >= $('rows').children.length) moreRows(query ? words(query) : [], next + ROWS);
    choose(shown[next], false);
    showRow();
    if (e.target.closest('#rows')) $('rows').querySelector('[aria-current]')?.focus({ preventScroll: true });
  } else if (e.key === 'Enter' && (inSearch || e.target === document.body || e.target.matches('.row[aria-current][data-id]'))) {
    e.preventDefault();
    openReel();
  } else if (e.key === 'Escape') {
    if (query) { $('q').value = ''; type(); } else openBox('all');
  } else if (!inSearch && e.key.length === 1 && e.key !== ' ') {
    $('q').focus(); // the letter itself lands in the box
  }
});

// ---- Open in Instagram: the valve turns, and the bottle jumps ----------------------------------

let toastTimer;
function toast(text, ms = 5000) {
  $('toast').textContent = text;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), ms);
}

function spin(button, turn) {
  const valve = button.querySelector('.wheel');
  valve.getAnimations().forEach((a) => a.cancel());
  if (!calm.matches) valve.animate([{ transform: 'none' }, { transform: `rotate(${turn}deg)` }], { duration: 520, easing: OUT });
}

function openReel() {
  if (!chosen || chosen.gone) return;
  // It opens in the normal browser, where you are signed in. Nothing here makes anyone wait.
  if (demo) toast("This is a sample reel, so there's nothing to open.");
  else ask('open', JSON.stringify({ code: chosen.id })).catch((problem) => toast(problem.message));
  spin($('open'), 270);
  const top = $('bottles').querySelector('.picked svg');
  if (!top || calm.matches) return;
  top.animate([{ transform: 'none' }, { transform: 'translateY(-22px) rotate(8deg)', offset: 0.35 }, { transform: 'none' }], { duration: 560, easing: OUT });
}
$('open').addEventListener('click', openReel);

// ---- Naming a box ---------------------------------------------------------------------------------

function shutForm() { $('name-form').hidden = true; }
$('rename').addEventListener('click', () => {
  const form = $('name-form');
  form.hidden = !form.hidden;
  $('name-error').textContent = '';
  if (form.hidden) return;
  $('name-input').value = names[box];
  $('name-input').select();
  $('name-input').focus();
});
$('name-input').addEventListener('input', () => { $('name-error').textContent = ''; });
$('name-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('name-input').value.trim();
  if (!name) { $('name-error').textContent = 'Type a name first.'; return; }
  try {
    if (!demo) await ask('rename', JSON.stringify({ box, name }));
  } catch (problem) { $('name-error').textContent = problem.message; return; }
  names = { ...names, [box]: name };
  shutForm();
  $('boxes').dataset.key = ''; // a made-up box shows its first letter, so draw the portholes again
  refresh({ want: chosen?.id });
  drawCard(false);
  $('rename').focus();
  $('list-name').animate(
    calm.matches ? [{ opacity: 0.3 }, { opacity: 1 }]
      : [{ transform: 'scale(1.12) rotate(-2deg)', opacity: 0.3 }, { transform: 'none', opacity: 1 }],
    { duration: 220, easing: OUT },
  );
});

// ---- Moving between screens ------------------------------------------------------------------------------
// first: the two choices. paste and steps: the two ways in. search: the app itself.

const dig = digging({
  canvas: $('dig'), prize: $('dig-prize'),
  solid: () => $('first').querySelectorAll('.choice, .name b, .name span, .promise, .quiet'),
  onWin() {
    $('dig-prize').innerHTML = diver('happy', 'lift');
    $('dig-tip').textContent = 'You got one up!';
    $('dig-tip').classList.remove('done');
  },
});
$('dig').addEventListener('pointerdown', () => $('dig-tip').classList.add('done'));

function startDig() {
  $('dig-prize').innerHTML = diver('still');
  $('dig-tip').textContent = 'Drag through the dirt to let the water in';
  $('dig-tip').classList.remove('done');
  dig.reset();
}

function go(screen) {
  app.dataset.screen = screen;
  app.dataset.card = 'off';
  if ($('sheet').classList.contains('on')) settings(false);
  dig.stop();
  if (screen === 'first') {
    $('demo').hidden = REELS.length > 0;
    $('home').hidden = !REELS.length;
    $('home').textContent = demo ? 'Back to the sample reels' : 'Back to my reels';
    startDig();
  }
  if (screen === 'paste') { say(''); countLinks(); $('links').focus({ preventScroll: true }); }
  if (screen === 'steps') { say(''); showStep(0); }
  if (screen === 'search') { drawTank(); if (!narrow()) $('q').focus({ preventScroll: true }); }
}
$('to-paste').addEventListener('click', () => go('paste'));
$('to-steps').addEventListener('click', () => go('steps'));
$('home').addEventListener('click', () => go('search'));
for (const back of document.querySelectorAll('.scene .back')) back.addEventListener('click', () => { if (!bringing) go('first'); });

/** New reels tumble into the water. You can type or click from the first moment. */
function pour(text) {
  query = '';
  $('q').value = '';
  box = 'all';
  refresh();
  drawWork();
  go('search');
  toast(text);
  if (calm.matches || narrow()) return;
  const all = [...$('bottles').children];
  all.forEach((b, i) => b.firstChild.animate(
    [{ transform: `translateY(-${app.clientHeight}px) rotate(${(i % 5 - 2) * 40}deg)` }, { transform: 'translateY(26px)', offset: 0.72 }, { transform: 'none' }],
    { duration: 700, delay: 420 * (1 - (1 - i / all.length) ** 2), easing: OUT, fill: 'backwards' },
  ));
}
$('demo').addEventListener('click', async () => {
  await openDemo();
  pour('20 sample reels in the water.');
});

// ---- Settings ------------------------------------------------------------------------------------------

let cameFrom;
function settings(on) {
  if (on) cameFrom = document.activeElement;
  $('sheet').classList.toggle('on', on);
  $('sheet').inert = !on;
  $('main').inert = on;
  if (!on) return cameFrom?.focus?.({ preventScroll: true });
  document.querySelector(`[name=look][value=${look}]`).checked = true;
  const gone = inBox('gone').length;
  $('show-gone').textContent = gone ? `Show ${plural(gone)} Instagram has removed` : 'None that Instagram has removed';
  $('show-gone').disabled = !gone;
  $('again').textContent = work.again ? `Try ${plural(work.again)} again` : '';
  $('again').hidden = demo || !work.again;
  $('to-phone').hidden = demo;
  $('more').textContent = demo ? 'Bring in my own reels' : 'Bring in more reels';
  $('which').hidden = demo;
  if (!demo) showWhich();
  $('sheet-shut').focus({ preventScroll: true });
}
$('settings').addEventListener('click', () => settings(true));
$('sheet-shut').addEventListener('click', () => settings(false));
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) settings(false); });
$('show-gone').addEventListener('click', () => { settings(false); openBox('gone', true); });
$('more').addEventListener('click', () => go('first'));

function dress() {
  const night = look === 'night' || (look === 'auto' && dark.matches);
  paintTiles(night);
  document.querySelector('meta[name=theme-color]').content = night ? '#10282F' : '#1D4B4C';
  if (app.dataset.screen === 'first') startDig();
}
document.querySelectorAll('[name=look]').forEach((r) => r.addEventListener('change', () => {
  look = r.value;
  memory.write('look', look);
  dress();
}));
dark.addEventListener('change', dress);

$('to-phone').addEventListener('click', async () => {
  try {
    const file = new Blob([JSON.stringify(await ask('export'))], { type: 'application/json' });
    const link = make('a', { href: URL.createObjectURL(file), download: `dubki-cards-${new Date().toISOString().slice(0, 10)}.json` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    settings(false);
    toast('Saved in Downloads. Send it to your phone and open it in Dubki there.', 7000);
  } catch (problem) { settings(false); toast(problem.message, 7000); }
});

// ---- Which AI ------------------------------------------------------------------------------------------

let ai = { kind: 'ours' }; // the one in use
let trying = false;
const picked = () => document.querySelector('[name=ai]:checked')?.value ?? 'ours';

function aiSay(text, bad = false) {
  $('ai-say').textContent = text;
  $('ai-say').classList.toggle('bad', bad);
}

function drawWhich() {
  const kind = picked();
  for (const part of document.querySelectorAll('[data-ai]')) part.hidden = part.dataset.ai !== kind;
  $('own-other').hidden = $('own-pick').value !== '';
  $('ai-key').placeholder = ai.key && $('ai-address').value.trim() === ai.address ? 'Saved. Leave empty to keep it' : 'Paste it here';
  const same = kind === ai.kind && (kind === 'ours' || kind === 'own' && ownName() === ai.model);
  $('use-ai').textContent = trying ? 'Trying it on a made-up picture…' : kind === 'ours' ? "Use Dubki's AI" : 'Try it, then use it';
  $('use-ai').hidden = same;
  for (const part of $('which').elements) part.disabled = trying;
}
const ownName = () => $('own-pick').value || $('own-name').value.trim();

async function showWhich() {
  if (trying) return;
  aiSay('');
  $('ai-key').value = '';
  try {
    ai = await ask('ai');
    document.querySelector(`[name=ai][value=${ai.kind}]`).checked = true;
    if (ai.kind === 'online') { $('ai-address').value = ai.address; $('ai-model').value = ai.model; }
    fillModels(ai.kind === 'own' ? [ai.model] : []);
    drawWhich();
    if (ai.kind === 'own') findModels();
  } catch (problem) { aiSay(problem.message, true); }
}

function fillModels(models, want = ai.kind === 'own' ? ai.model : models[0]) {
  $('own-pick').replaceChildren(...models.map((name) => make('option', { value: name, textContent: name })), make('option', { value: '', textContent: 'Another one…' }));
  $('own-pick').value = models.includes(want) ? want : '';
}

let looked; // Ollama is asked only when someone wants a model of their own
async function findModels() {
  if (looked) return;
  looked = true;
  aiSay('Looking for models on this PC…');
  try {
    const { models } = await ask('models');
    if (ai.kind === 'own' && !models.includes(ai.model)) models.unshift(ai.model);
    fillModels(models);
    aiSay('');
  } catch (problem) { aiSay(problem.message, true); }
  looked = false;
  drawWhich();
}

document.querySelectorAll('[name=ai]').forEach((r) => r.addEventListener('change', () => {
  aiSay('');
  drawWhich();
  if (r.value === 'own') findModels();
}));
$('which').addEventListener('input', drawWhich);
$('which').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (trying) return;
  const kind = picked();
  const wish = { kind, model: kind === 'own' ? ownName() : $('ai-model').value, address: $('ai-address').value, key: kind === 'online' ? $('ai-key').value : '' };
  trying = true;
  aiSay(kind === 'ours' ? '' : 'This can take a minute or two.');
  drawWhich();
  try {
    ai = await ask('ai', JSON.stringify(wish));
    $('ai-key').value = '';
    aiSay(kind === 'ours' ? "Dubki's AI writes the next cards." : 'It works. It writes the next cards.');
    watch();
  } catch (problem) { aiSay(problem.message, true); }
  trying = false;
  drawWhich();
});

// ---- Pasting links ------------------------------------------------------------------------------

// The same rules as REEL and SHARE in engine/library.py, which has the last word.
const REEL = /instagram\.com\/(?!share\/)(?:[\w.]+\/)?(?:reels?|p|tv)\/([\w-]{9,40})/gi;
const SHARE = /instagram\.com\/share\/[\w/-]+/gi;

function countLinks() {
  const text = $('links').value;
  const n = new Set([...text.matchAll(REEL)].map((m) => m[1])).size;
  const hidden = new Set(text.match(SHARE)).size;
  const held = $('catch');
  while (held.children.length > Math.min(n, 16)) held.lastChild.remove();
  while (held.children.length < Math.min(n, 16)) { // one bottle drops in for each link
    const i = held.children.length;
    const b = drawn('span', '', bottle(colourOf(['food', 'places', 'fix', 'words', 'phone'][i % 5])));
    b.style.left = `${4 + i * 5.9}%`;
    b.style.rotate = `${(i * 7) % 11 - 5}deg`;
    b.style.transitionDelay = calm.matches ? '' : `${Math.min(i, 5) * 40}ms`;
    held.append(b);
  }
  $('add-links').disabled = !n || bringing;
  $('add-words').textContent = n ? `Add ${plural(n)}` : 'Add reels';
  const short = hidden ? ` ${plural(hidden, '"share" link', '"share" links')} can't be read. Open it in your browser, then copy the address from there.` : '';
  say((n ? `${plural(n)} found.` : text.trim() && !hidden ? 'No reel links in there yet. They look like instagram.com/reel/…' : '') + short);
}
$('links').addEventListener('input', countLinks);
$('paste-form').addEventListener('submit', (e) => {
  e.preventDefault();
  bring('links', () => $('links').value);
});

// ---- The export, step by step ------------------------------------------------------------------------

const showStep = guide({
  extras: {
    0: { words: "Open Instagram's export page", press: () => ask('open', JSON.stringify({ code: 'export-page' })).catch((problem) => say(problem.message, true)) },
    [LAST]: { words: 'Already unpacked it? Pick the folder', press: () => $('folder').click() },
  },
  move() { say(''); spin($('step-next'), 120); },
  pick() { $('zip').click(); },
});

// ---- Bringing them in -----------------------------------------------------------------------------------

let bringing = false;

function say(text, bad = false) {
  const line = app.dataset.screen === 'paste' ? $('links-say') : $('steps-say');
  line.textContent = text;
  line.classList.toggle('bad', bad);
}

// The export is read right here in the window. Only the list of reels goes on to the library.
const reelsIn = (files) => async () => JSON.stringify(await readExport(files));
$('zip').addEventListener('change', () => { if ($('zip').files[0]) bring('reels', reelsIn($('zip').files)); });
$('folder').addEventListener('change', () => { if ($('folder').files[0]) bring('reels', reelsIn($('folder').files)); });

for (const kind of ['dragover', 'drop']) {
  addEventListener(kind, (e) => { // a zip can also be dropped anywhere on the window
    if (![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (kind !== 'drop' || bringing || !file) return;
    go('steps');
    showStep(LAST);
    bring('reels', reelsIn([file]));
  });
}

async function bring(kind, read) {
  if (bringing) return;
  bringing = true;
  const buttons = app.querySelectorAll('.scene button, .scene textarea');
  for (const b of buttons) b.disabled = true;
  say(kind === 'links' ? 'Reading your links…' : 'Reading your export…');
  try {
    const got = await ask('import', await read(), { 'X-Kind': kind });
    if (demo) { demo = false; REELS = []; names = {}; rev = 0; }
    await catchUp();
    work = await ask('status');
    $('links').value = '';
    pour((got.new ? `${plural(got.new, 'new reel', 'new reels')} in the water.` : 'You already had all of these. Nothing changed.')
      + (got.unread ? ` ${plural(got.unread, 'link', 'links')} could not be read.` : ''));
    watch();
  } catch (problem) {
    say(problem.message, true);
  } finally {
    bringing = false;
    for (const b of buttons) b.disabled = false;
    $('zip').value = $('folder').value = '';
  }
}

// ---- Reading the reels: how far it is --------------------------------------------------------------------

const clock = (seconds) => new Date(seconds * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
function howLong(seconds) {
  const hours = Math.round(seconds / 3600);
  return hours > 1 ? `About ${hours} hours` : hours === 1 ? 'About an hour' : 'Less than an hour';
}
const NOW = {
  getting: (d) => `Getting ${d.what ?? 'the AI'}`,
  starting: () => 'Warming up the AI',
  opening: () => 'Opening a reel',
  listening: () => 'Listening to a reel',
  writing: () => 'Writing a card',
  drafting: () => 'Writing a card from a caption',
  waiting: (d) => `Next reel at ${clock(d.until)}`,
  resting: (d) => `Instagram said no a few times. Resting until ${clock(d.until)}`,
  offline: (d) => `No internet. Trying again at ${clock(d.until)}`,
};
const MOOD = { running: 'happy', resting: 'sleepy', stopped: 'still', problem: 'worried', done: 'happy' };

function drawWork() {
  const { total = 0, opened = 0, again = 0, waiting = 0, carded = 0, running, stopping, doing = {}, problem, left, needed = 0, spent } = work;
  const getting = running && doing.step === 'getting';
  const done = getting ? doing.part ?? 0 : total ? opened / total : 0;
  const size = needed > 1e8 ? `, ${Math.ceil(needed / 1e9)} GB` : '';
  const finished = !demo && !getting && opened === total && !waiting;
  const state = demo || finished ? 'done' : running ? (['resting', 'offline'].includes(doing.step) ? 'resting' : 'running') : problem ? 'problem' : 'stopped';
  $('work').hidden = !total && !demo;
  $('work').classList.toggle('demo', demo);
  $('bar').hidden = finished || demo;
  if (app.dataset.read !== state) {
    app.dataset.read = state;
    $('work-diver').innerHTML = diver(MOOD[state]);
  }
  if (demo) {
    $('work-count').textContent = 'These 20 reels are made up';
    $('work-now').textContent = '';
    $('go').hidden = $('go').disabled = false;
    $('go').textContent = 'Bring in my own reels';
    return;
  }
  $('work-count').textContent = getting ? `${Math.floor(done * 100)}% of the AI is here` : finished ? `All ${plural(total)} read` : `${opened} of ${plural(total)} opened`;
  $('bar').setAttribute('aria-valuemax', getting ? 100 : total);
  $('bar').setAttribute('aria-valuenow', getting ? Math.floor(done * 100) : opened);
  $('bar').firstElementChild.style.transform = `scaleX(${done})`;
  const asks = work.ask && !finished; // the first cards from an online AI are here
  const online = work.ai === 'online';
  $('work-now').textContent = problem && !running ? problem
    : asks ? `Your online AI wrote its first ${spent?.cards ?? 10} cards.${spent?.tokens ? ` Each took about ${Math.round(spent.tokens / spent.cards).toLocaleString('en')} tokens.` : ''} Look at a few, and at the price on its website.`
    : stopping ? 'Stopping after this step'
      : getting ? `${NOW.getting(doing)}. You can search meanwhile. Keep this window open.`
      : running ? `${(NOW[doing.step] ?? NOW.starting)(doing)}. ${howLong(left)} to go. Keep this window open.`
        : finished ? (again ? `${plural(again)} would not open, so ${again === 1 ? 'its card is' : 'their cards are'} from the caption` : '')
          : needed ? `You can search by caption now. The AI can also watch each reel and write a card. It is a big download${size}${online ? '. Your online AI writes the cards.' : ', and it runs only on this PC.'}`
          : opened || carded ? 'Paused. It carries on where it stopped.'
            : 'You can search by caption now. The AI can also watch each reel, slowly, and write a card.';
  $('go').hidden = finished;
  $('go').disabled = Boolean(stopping);
  $('go').textContent = running ? 'Stop' : asks && !problem ? 'Read the rest' : problem && !(needed && /Get the AI/.test(problem)) ? 'Try again' : needed ? 'Get the AI' : opened || carded ? 'Carry on' : 'Start reading';
}

async function tell(what) {
  try { await ask(what, ''); } catch (problem) { work = { ...work, problem: problem.message, running: false }; drawWork(); return; }
  watch();
}
$('go').addEventListener('click', () => { if (demo) go('first'); else tell(work.running ? 'stop' : work.ask && !work.problem ? 'rest' : 'start'); });
$('again').addEventListener('click', () => { settings(false); tell('retry'); });

let watching;
/** Look at the reading step every few seconds while it runs. */
async function watch() {
  clearTimeout(watching);
  if (demo) return;
  try {
    work = await ask('status');
    if (work.rev !== rev && await catchUp()) {
      if (box !== 'all' && box !== 'gone' && !Object.hasOwn(names, box)) box = 'all';
      refresh({ want: chosen?.id, stay: true });
    }
  } catch (problem) { work = { ...work, running: false, problem: problem.message }; }
  drawWork();
  watching = setTimeout(watch, work.running ? 2500 : 15000);
}

// ---- Start ---------------------------------------------------------------------------------------------------

$('badge').outerHTML = badge();
$('settings').innerHTML = cog();
for (const button of ['open', 'add-links', 'step-next']) $(button).insertAdjacentHTML('afterbegin', wheel());
for (const spot of document.querySelectorAll('[data-art]')) spot.innerHTML = CHOICE_ART[spot.dataset.art];
dress();

addEventListener('popstate', () => { shutForm(); readAddress(); });
$('rows').addEventListener('scroll', () => {
  const list = $('rows');
  if (list.children.length < shown.length && list.scrollTop + list.clientHeight > list.scrollHeight - 900) {
    moreRows(query ? words(query) : [], list.children.length + ROWS);
  }
});
try {
  await catchUp();
} catch (problem) { toast(problem.message); }
readAddress();
await document.fonts.ready; // the digging toy goes round the words, so they must have their size
go(REELS.length ? 'search' : 'first');
new ResizeObserver(() => { // the window changed size: put the bottles and the dirt back in place
  if (app.dataset.screen === 'first') startDig();
  else if (app.dataset.screen === 'search') drawTank();
}).observe(app);
watch();
