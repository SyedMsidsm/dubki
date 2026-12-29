// Word search over the cards. It runs on this device, with no internet.
// The laptop app and the phone app use the same file (a test checks that they match).

// One spelling for letters people type in different ways: Arabic and Urdu
// keyboards send different codes for the same yeh, kaf and heh, and vowel
// marks are usually left out.
export function plain(text) {
  return text.normalize('NFKD').toLowerCase()
    .replace(/\p{M}|\u0640/gu, '')
    .replace(/[يىئ]/g, 'ی').replace(/ك/g, 'ک').replace(/[ةۃہھ]/g, 'ه').replace(/ؤ/g, 'و')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Words that say nothing about a reel.
const SKIP = new Set(`a an the of to for in on my i and that with reel video about
  کا کی کے میں ہے اور سے کو پر في من على عن`.split(/\s+/).map(plain));

export function words(query) {
  const all = plain(query).split(' ').filter(Boolean);
  const useful = all.filter((w) => w.length > 1 && !SKIP.has(w));
  return (useful.length ? useful : all).map(bare);
}

// Arabic "the" (ال) is written onto the word. قهوة and القهوة must find each other.
const bare = (word) => (word.length > 4 && word.startsWith('ال') ? word.slice(2) : word);
const ready = (text) => ` ${plain(text).split(' ').map((w) => (bare(w) === w ? w : `${w} ${bare(w)}`)).join(' ')}`;

// Getting the words of a reel ready is the slow part, so it is done once for each.
const known = new WeakMap();
function wordsOf(r) {
  let w = known.get(r);
  if (!w) {
    w = {
      title: ready(`${r.title} ${r.said ?? ''}`),
      card: ready([r.what, r.why, r.find, r.by, r.saved].join(' ')),
      text: r.text ? ready(r.text) : '', // caption, speech and on-screen words
    };
    known.set(r, w);
  }
  return w;
}

/** Get the words of many reels ready a few at a time, so the first search is as fast as the rest. */
export async function warm(reels) {
  for (let i = 0; i < reels.length; i += 40) {
    reels.slice(i, i + 40).forEach(wordsOf);
    await new Promise((done) => setTimeout(done));
  }
}

/** Best matches first: the most words found, the rarer ones above all, then a word in the title. */
export function search(reels, groups, query) {
  const wanted = words(query).map((w) => ` ${w}`);
  if (!wanted.length) return [];
  const boxes = Object.fromEntries(Object.entries(groups).map(([id, name]) => [id, ready(name)]));
  const found = reels.map((r) => {
    const { title, card, text } = wordsOf(r);
    const box = boxes[r.group] ?? '';
    // The start of a word, so "tap" finds "tap" and "taps" but not "staple".
    return wanted.map((w) => (title.includes(w) ? 12 : card.includes(w) || box.includes(w) ? 10 : text.includes(w) ? 8 : 0));
  });
  // A word that few reels have says more: in "how to pray" it is "pray" that counts.
  const worth = wanted.map((_, n) => Math.log(1 + reels.length / (1 + found.filter((points) => points[n]).length)));
  return reels
    .map((reel, i) => ({ reel, score: found[i].reduce((sum, points, n) => sum + points * worth[n], 0) }))
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score)
    // Next to a strong match, a weak one is noise: "leaking tap" is not "tape".
    .filter((x, _, all) => x.score >= all[0].score / 2)
    .map((x) => x.reel);
}

/** The bit of a reel's caption or speech that has a searched word in it. */
export function snippet(text, wanted) {
  const parts = text.split(/\s+/);
  const at = parts.findIndex((p) => hits(p, wanted));
  if (at < 0) return '';
  const from = Math.max(0, at - 4);
  return `${from ? '…' : ''}${parts.slice(from, at + 8).join(' ')}${at + 8 < parts.length ? '…' : ''}`;
}

/** Whether any word in `text` starts with a searched word. */
export const hits = (text, wanted) => { const has = ready(text); return wanted.some((w) => has.includes(` ${w}`)); };
