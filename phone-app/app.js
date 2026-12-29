import { CHOICE_ART, badge, bottle, cog, colourOf, diver, icon, paintTiles, wheel } from './art.js';
import { digging } from './dig.js';
import { isZip, readExport } from './export.js';
import { hits, search, snippet, warm, words } from './search.js';
import { LAST, guide } from './steps.js';
import { cardsFrom, join, keep, load, readCards } from './store.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const dark = matchMedia('(prefers-color-scheme: dark)');
const OUT = 'cubic-bezier(.23, 1, .32, 1)';
const ROWS = 60; // rows drawn at a time, so a long list stays fast

// ---- What the phone remembers ----------------------------------------------
// The app was called Maachis at first. That name stays in the places only the
// program sees, so nobody loses their cards or settings.

const memory = {
  read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`maachis.${key}`)) ?? fallback; } catch { return fallback; }
  },
  write(key, value) {
    try { localStorage.setItem(`maachis.${key}`, JSON.stringify(value)); } catch { /* private window: this visit only */ }
  },
};

let look = memory.read('look', 'auto');
let REELS = [];
let names = {};
let made = 0;       // when the laptop made the file
let demo = false;   // the 20 made-up reels, which are never kept

function use(cards) {
  demo = false;
  REELS = cards.reels;
  warm(REELS);
  made = cards.made;
  // Names changed on this phone win over the laptop's.
  names = { ...cards.names };
  for (const [id, name] of Object.entries(memory.read('names', {}))) if (Object.hasOwn(names, id)) names[id] = name;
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

/** Text with the searched words marked, built from text nodes only. */
function marked(text, wanted) {
  const out = document.createDocumentFragment();
  if (!wanted.length) { out.append(text); return out; }
  for (const bit of text.split(/([\p{L}\p{N}\p{M}]+)/u)) out.append(bit && hits(bit, wanted) ? make('mark', { textContent: bit }) : bit);
  return out;
}

// ---- Moving about ------------------------------------------------------
// The address holds the place (#/box/food, #/find, #/reel/abc, #/settings, #/export), so the
// phone's own back button closes a card, a search or the settings.

let place = null;   // where we are: { name, id }
let depth = 0;      // how many steps in from the start
let box = null;     // the box in the list, or null when it shows a search
let shown = [];     // the reels in the list right now
let chosen = null;  // the reel on the sign

const inBox = (id) => (id === 'all' ? REELS : id === 'gone' ? REELS.filter((r) => r.gone) : REELS.filter((r) => r.group === id));
const boxName = (id) => ({ all: 'All reels', gone: "Reels that won't open" }[id] ?? names[id]);

function readAddress() {
  const [name = '', id = ''] = location.hash.replace(/^#\/?/, '').split('/');
  if (name === 'export') return { name, id: '' };
  if (!REELS.length) return { name: 'first', id: '' };
  if (name === 'reel' && REELS.some((r) => r.id === id)) return { name, id };
  if (name === 'box' && (id === 'gone' || Object.hasOwn(names, id))) return { name, id };
  if (name === 'find' || name === 'settings') return { name, id: '' };
  return { name: 'box', id: 'all' };
}

function goTo(address, replace = false) {
  if (replace) history.replaceState({ depth }, '', address);
  else history.pushState({ depth: depth + 1 }, '', address);
  move();
}
function goBack() {
  if (depth > 0) history.back();
  else { history.replaceState({ depth: 0 }, '', '#/'); move(); }
}

function move() {
  const last = place;
  const back = (history.state?.depth ?? 0) < depth;
  depth = history.state?.depth ?? 0;
  place = readAddress();
  const { name, id } = place;
  const inside = back && ['reel', 'settings', 'export'].includes(last?.name); // the list is still there, at the same spot

  app.dataset.screen = name === 'first' ? 'first' : name === 'export' ? 'steps' : 'search';
  $('toast').classList.remove('on');
  dig.stop();
  if (name === 'first') startDig();
  else if (name === 'export') { if (last?.name !== 'export') { say(''); showStep(0); } }
  else if (name === 'find') { if (!inside || box !== null) showFound(); }
  else if (name === 'box') { if (!inside || box !== id) showBox(id); }
  else if (!shown.length && box === null) showBox('all'); // opened straight at a card

  const card = name === 'reel';
  if (card) showCard(REELS.find((r) => r.id === id), last?.name === 'reel');
  app.dataset.card = card ? 'on' : 'off';
  $('top').inert = $('boxes').inert = $('list').inert = card;

  const settings = name === 'settings';
  if (settings) drawSettings();
  $('sheet').classList.toggle('on', settings);
  $('sheet').inert = !settings;
  $('main').inert = settings;

  if (card && last?.name !== 'reel') $('card-shut').focus({ preventScroll: true });
  else if (settings) $('sheet-shut').focus({ preventScroll: true });
  else if (last?.name === 'reel') $('rows').querySelector(`[data-id="${CSS.escape(last.id)}"]`)?.focus({ preventScroll: true });
  else if (last?.name === 'settings') $('settings').focus({ preventScroll: true });
  paintBar();
}
addEventListener('popstate', move);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.isComposing && ['reel', 'settings', 'find', 'export'].includes(place?.name)) goBack();
});

// ---- Boxes and lists ------------------------------------------------------------------

function drawBoxes(found) {
  const boxes = $('boxes');
  const ids = ['all', ...Object.keys(names).filter((id) => inBox(id).length)];
  const key = JSON.stringify(ids.map((id) => [id, names[id]]));
  if (boxes.dataset.key !== key) {
    boxes.dataset.key = key;
    boxes.replaceChildren(...ids.map((id) => {
      const hatch = make('span', { className: 'hatch' }, make('i'));
      hatch.insertAdjacentHTML('beforeend', icon(id, names[id]));
      const button = make('button', { className: 'box', type: 'button' }, hatch, make('b', { dir: 'auto', textContent: boxName(id) }), make('small'));
      button.dataset.box = id;
      return make('li', {}, button);
    }));
  }
  for (const button of boxes.querySelectorAll('.box')) {
    const id = button.dataset.box;
    // While searching, each box says how many of the matches are in it, and its porthole fills up.
    const n = found ? (id === 'all' ? found : found.filter((r) => r.group === id)).length : inBox(id).length;
    button.querySelector('small').textContent = n;
    button.setAttribute('aria-label', `${boxName(id)}, ${plural(n)}`);
    button.querySelector('.hatch i').style.setProperty('--level', found && n ? 0.35 + 0.65 * n / found.length : 0);
    button.classList.toggle('none', Boolean(found) && !n && id !== 'all');
    current(button, found ? id === 'all' : id === box);
  }
}
$('boxes').addEventListener('click', (e) => {
  const id = e.target.closest('.box')?.dataset.box;
  if (!id || (place.name === 'box' && place.id === id)) return;
  // Back always leads to all reels, however many boxes you looked in.
  goTo(id === 'all' ? '#/' : `#/box/${id}`, !(place.name === 'box' && place.id === 'all'));
});

function showBox(id) {
  box = id;
  $('q').value = '';
  $('clear').hidden = true;
  $('fill').classList.remove('on');
  $('rename').hidden = ['all', 'gone', 'unsorted'].includes(id);
  $('name-form').hidden = true;
  $('list-name').textContent = $('count').textContent = boxName(id);
  drawBoxes();
  $('boxes').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  drawList(inBox(id), []);
}

function showFound() {
  box = null;
  const query = $('q').value.trim();
  const found = query ? search(REELS, names, query) : [];
  $('clear').hidden = !query;
  $('fill').classList.toggle('on', Boolean(query));
  $('rename').hidden = $('name-form').hidden = true;
  $('list-name').textContent = !query ? 'What was it about?' : found.length ? plural(found.length, 'match', 'matches') : 'No match yet';
  $('count').textContent = query ? $('list-name').textContent : '';
  drawBoxes(query ? found : undefined);
  drawList(found, query ? words(query) : []);
  if (!found.length) {
    $('rows').replaceChildren(make('li', { className: 'ideas' }, query
      ? 'Try fewer words, or the same words in another language.' : 'Type a place, a person, a food, or what you wanted it for.'));
  }
}

let listWords = [];
function drawList(reels, wanted) {
  shown = reels;
  listWords = wanted;
  $('made-up').hidden = !demo;
  $('rows').replaceChildren();
  $('rows').scrollTop = 0;
  moreRows();
}
function moreRows() {
  const have = $('rows').children.length;
  $('rows').append(...shown.slice(have, have + ROWS).map(makeRow));
}
$('rows').addEventListener('scroll', (e) => {
  const list = e.currentTarget;
  if (list.children.length < shown.length && list.scrollTop + list.clientHeight > list.scrollHeight - 1200) moreRows();
}, { passive: true });

function makeRow(reel) {
  const wanted = listWords;
  // When the word is only in the caption or the speech, show that bit.
  const heard = wanted.length && reel.text && !hits(`${reel.title} ${reel.why} ${reel.said ?? ''}`, wanted) ? snippet(reel.text, wanted) : '';
  const row = make('button', { className: `row${reel.gone ? ' gone' : ''}${reel.read === '' ? ' unread' : ''}`, type: 'button' },
    make('b', { dir: 'auto' }, marked(reel.title, wanted)),
    reel.said && wanted.length && hits(reel.said, wanted) ? make('small', { dir: 'auto' }, marked(reel.said, wanted)) : null,
    make('small', { dir: 'auto' }, marked(heard || reel.why || `By ${reel.by}`, wanted)));
  row.dataset.id = reel.id;
  return make('li', {}, row);
}
$('rows').addEventListener('click', (e) => {
  const id = e.target.closest('.row')?.dataset.id;
  if (id) goTo(`#/reel/${id}`);
});

// ---- Search ------------------------------------------------------------------------------

const q = $('q');
q.addEventListener('input', () => { if (place.name === 'find') showFound(); else goTo('#/find'); });
q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) q.blur(); });
$('clear').addEventListener('click', () => { q.value = ''; showFound(); q.focus({ preventScroll: true }); });
// While you type, the results get the room (see styles.css). It waits a moment on the way out,
// so nothing moves under a finger that is tapping a result.
let typed;
q.addEventListener('focus', () => { clearTimeout(typed); app.dataset.typing = 'on'; });
q.addEventListener('blur', () => { typed = setTimeout(() => { app.dataset.typing = 'off'; }, 400); });

// ---- One reel: the diver lifts its bottle ---------------------------------------------------

const fact = (name, text, props = {}) => make('div', {}, make('dt', { textContent: name }), make('dd', { textContent: text, ...props }));

function showCard(r, turned) {
  chosen = r;
  if (!shown.includes(r)) showBox(r.group);
  const card = $('card');
  const at = shown.indexOf(r);
  card.scrollTop = 0;
  card.style.setProperty('--colour', colourOf(r.group));
  card.replaceChildren(
    make('p', { className: 'card-top' }, drawn('span', '', icon(r.group, names[r.group])), make('bdi', { textContent: names[r.group] })),
    make('h2', { textContent: r.title, dir: 'auto', className: r.title.length > 40 ? 'long' : '' }),
    ...(r.said ? [make('p', { className: 'said', dir: 'auto', textContent: r.said })] : []),
    r.what ? make('dl', {}, fact('What it is', r.what), fact("What it's for", r.why))
      : make('dl', {}, fact(r.text ? 'What its caption says' : 'What it is', r.text || 'It has no caption. Open it to see.', { dir: 'auto', className: 'raw' })),
    make('p', { className: 'from', textContent: `By ${r.by}, saved ${r.saved}.${r.note ? ` ${r.note}, so this card is from its caption.` : ''}` }));
  $('open').hidden = Boolean(r.gone);
  $('gone').hidden = !r.gone;
  $('place').textContent = `${at + 1} of ${shown.length}`;
  $('before').disabled = at < 1;
  $('after').disabled = at > shown.length - 2;

  const b = drawn('span', 'bottle', bottle(colourOf(r.group), r.gone));
  b.style.setProperty('--lie', '80deg');
  b.style.setProperty('--rise', $('water').clientHeight - 82);
  $('bottles').replaceChildren(b);
  void b.offsetWidth; // so it rises from the bottom
  b.classList.add('up', 'picked');
  $('swimmer').style.transform = `translateX(${26 + 0.3 * $('bottles').clientWidth}px)`;
  if (turned && !calm.matches) card.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 160, easing: 'ease' });
}

const turnTo = (reel) => { if (reel && reel !== chosen) goTo(`#/reel/${reel.id}`, true); };
$('before').addEventListener('click', () => turnTo(shown[shown.indexOf(chosen) - 1]));
$('after').addEventListener('click', () => turnTo(shown[shown.indexOf(chosen) + 1]));
$('card-shut').addEventListener('click', goBack);

// A sideways swipe turns to the next reel.
let swipe = null;
$('sign').addEventListener('pointerdown', (e) => { if (e.isPrimary) swipe = { x: e.clientX, y: e.clientY }; });
$('sign').addEventListener('pointercancel', () => { swipe = null; });
$('sign').addEventListener('pointerup', (e) => {
  const by = swipe ? e.clientX - swipe.x : 0;
  if (Math.abs(by) > 60 && Math.abs(by) > 2 * Math.abs(e.clientY - swipe.y)) turnTo(shown[shown.indexOf(chosen) - Math.sign(by)]);
  swipe = null;
});

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 4500);
}

$('open').addEventListener('click', () => {
  if (chosen.url) window.open(chosen.url, '_blank', 'noopener'); // never make anyone wait for the valve
  else toast(demo ? "This is a sample reel, so there's nothing to open." : 'This reel has no link in your file.');
  if (calm.matches) return;
  $('open').querySelector('.wheel').animate([{ transform: 'none' }, { transform: 'rotate(270deg)' }], { duration: 520, easing: OUT });
  $('bottles').querySelector('svg').animate([{ transform: 'none' }, { transform: 'translateY(-14px) rotate(8deg)', offset: 0.35 }, { transform: 'none' }], { duration: 560, easing: OUT });
});

// ---- Naming a box ---------------------------------------------------------------------------------

$('rename').addEventListener('click', () => {
  const form = $('name-form');
  form.hidden = !form.hidden;
  $('name-error').textContent = '';
  if (form.hidden) return;
  $('name-input').value = names[box];
  $('name-input').focus({ preventScroll: true });
  $('name-input').select();
});
$('name-input').addEventListener('input', () => { $('name-error').textContent = ''; });
$('name-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('name-input').value.trim();
  if (!name) { $('name-error').textContent = 'Type a name first.'; return; }
  names = { ...names, [box]: name };
  if (!demo) memory.write('names', { ...memory.read('names', {}), [box]: name });
  $('name-form').hidden = true;
  $('list-name').textContent = name;
  drawBoxes();
  $('rename').focus({ preventScroll: true });
  $('list-name').animate(
    calm.matches ? [{ opacity: 0.3 }, { opacity: 1 }]
      : [{ transform: 'scale(1.12) rotate(-2deg)', opacity: 0.3 }, { transform: 'none', opacity: 1 }],
    { duration: 220, easing: OUT },
  );
});

// ---- Settings -----------------------------------------------------------------------------------------

function drawSettings() {
  document.querySelector(`[name=look][value=${look}]`).checked = true;
  $('s-say').textContent = '';
  $('made').textContent = demo ? 'You are looking at 20 made-up reels.'
    : `${plural(REELS.length)} on this phone.${made ? ` The file from your laptop was made on ${new Date(made * 1000).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}.` : ''}`;
  const n = inBox('gone').length;
  $('show-gone').hidden = !n;
  $('show-gone').textContent = `Show ${plural(n)} Instagram has removed`;
}
$('settings').addEventListener('click', () => goTo('#/settings'));
$('sheet-shut').addEventListener('click', goBack);
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) goBack(); });
$('show-gone').addEventListener('click', () => goTo('#/box/gone', true));

/** The phone's own bar at the top takes the colour of what is under it. */
function paintBar() {
  const night = document.documentElement.dataset.look === 'night';
  const dirt = app.dataset.screen !== 'search';
  document.querySelector('meta[name=theme-color]').content = dirt ? (night ? '#6E3F35' : '#C2713A') : night ? '#10282F' : '#1D4B4C';
}
function dress() {
  paintTiles(look === 'night' || (look === 'auto' && dark.matches));
  paintBar();
  if (app.dataset.screen === 'first') startDig();
}
document.querySelectorAll('[name=look]').forEach((r) => r.addEventListener('change', () => {
  look = r.value;
  memory.write('look', look);
  dress();
}));
dark.addEventListener('change', dress);

// ---- First open: dirt to dig through ----------------------------------------------------------------------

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

// ---- Bringing reels in ------------------------------------------------------------------------------
// Two ways: Instagram's own export, read right here on the phone, or the file with cards from the laptop.

for (const id of ['to-file', 'newer']) $(id).addEventListener('click', () => $('file').click());
$('own').addEventListener('click', () => { leaveDemo(); });
$('to-steps').addEventListener('click', () => goTo('#/export'));
$('more').addEventListener('click', () => goTo('#/export', true));
$('steps').querySelector('.back').addEventListener('click', goBack);

const showStep = guide({
  extras: {
    0: { words: "Open Instagram's export page", press: () => window.open('https://accountscenter.instagram.com/info_and_permissions/dyi/', '_blank', 'noopener') },
    [LAST]: { words: 'Already unpacked it? Pick saved_posts.json', press: () => $('zip').click() },
  },
  move() { say(''); },
  pick() { $('zip').click(); },
});

function say(text, bad = false) {
  const line = $({ first: 'w-say', export: 'steps-say', settings: 's-say' }[place.name] ?? 'toast');
  if (line === $('toast')) { if (text) toast(text); return; }
  line.textContent = text;
  line.classList.toggle('bad', bad);
  if (place.name === 'first') startDig(); // the pipe moves out of its way
}

/** Show the reels that just arrived, from the start. */
function arrive(text) {
  box = null;
  shown = [];
  depth = 0;
  history.replaceState({ depth: 0 }, '', '#/');
  move();
  toast(text);
}

/** Back to the first screen, where both ways in are. */
function leaveDemo() {
  demo = false;
  REELS = [];
  names = {};
  history.replaceState({ depth: 0 }, '', '#/');
  move();
}

for (const id of ['file', 'zip']) {
  $(id).addEventListener('change', async () => {
    const files = [...$(id).files];
    $(id).value = '';
    if (!files.length) return;
    say('Reading your reels…');
    try {
      // Either button takes either kind, because the two are easy to mix up.
      const ours = id === 'file' && !(await isZip(files[0])) && !/saved_/i.test(files[0].name);
      const cards = ours ? readCards(await files[0].text()) : cardsFrom(await readExport(files));
      const old = await load().catch(() => null);
      const had = new Set(old?.reels.map((r) => r.id));
      const all = join(old, cards);
      let kept = true;
      try {
        await keep(all);
        navigator.storage?.persist?.(); // ask the phone not to clear them when space is short
      } catch { kept = false; }
      const fresh = cards.reels.filter((r) => !had.has(r.id)).length;
      say('');
      use(all);
      arrive(!kept ? 'This phone would not keep them, so they are here only until you close Dubki.'
        : fresh ? `${plural(fresh, had.size ? 'new reel' : 'reel', had.size ? 'new reels' : 'reels')} on this phone.`
          : ours ? 'Your cards are up to date.' : 'You already had all of these.');
    } catch (problem) { say(problem.message, true); }
  });
}
$('demo').addEventListener('click', async () => {
  const { GROUPS, REELS: samples } = await import('./reels.js');
  demo = true;
  names = { ...GROUPS };
  REELS = samples;
  arrive('20 sample reels in the water.');
});

// ---- Start ---------------------------------------------------------------------------------------------------

$('badge').outerHTML = badge();
$('settings').innerHTML = cog();
$('open').insertAdjacentHTML('afterbegin', wheel());
$('choice-art').innerHTML = CHOICE_ART.zip;
$('step-next').insertAdjacentHTML('afterbegin', wheel());
$('iphone').hidden = navigator.standalone !== false; // only Safari on an iPhone or iPad says so, when Dubki is not on the Home Screen yet
$('swimmer').innerHTML = diver('happy', 'lift');
dress();
try {
  const cards = await load();
  if (cards) use(cards);
} catch { /* nothing kept yet, or a private window */ }
if (!history.state) history.replaceState({ depth: 0 }, '');
depth = history.state.depth ?? 0;
await document.fonts.ready; // the digging toy goes round the words, so they must have their size
move();
let width = app.clientWidth;
new ResizeObserver(() => { // turned on its side. The keyboard only changes the height, and changes nothing here.
  if (app.clientWidth === width) return;
  width = app.clientWidth;
  if (place.name === 'first') startDig();
  if (place.name === 'reel') showCard(chosen);
}).observe(app);
navigator.serviceWorker?.register('sw.js').catch(() => { /* it still works, only not without internet */ });
