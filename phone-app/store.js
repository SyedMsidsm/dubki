// Keeps your reels on this phone (IndexedDB), checks a file before it is kept, and puts new reels with the old.

const open = () => new Promise((done, fail) => {
  const ask = indexedDB.open('maachis', 1);
  ask.onupgradeneeded = () => ask.result.createObjectStore('files');
  ask.onsuccess = () => done(ask.result);
  ask.onerror = () => fail(ask.error);
});

async function use(mode, act) {
  const db = await open();
  try {
    return await new Promise((done, fail) => {
      const step = db.transaction('files', mode);
      const ask = act(step.objectStore('files'));
      step.oncomplete = () => done(ask.result);
      step.onerror = step.onabort = () => fail(step.error);
    });
  } finally { db.close(); }
}

export const load = () => use('readonly', (files) => files.get('cards'));
export const keep = (cards) => use('readwrite', (files) => files.put(cards, 'cards'));

const text = (value, most = 20000) => (typeof value === 'string' ? value.slice(0, most) : '');

/** The cards in a file from the laptop. Throws an Error with words fit to show. */
export function readCards(written) {
  let file;
  try { file = JSON.parse(written); } catch { throw new Error('This is not a Dubki file, or it did not arrive completely.'); }
  if (file?.app !== 'maachis' || !Array.isArray(file.reels)) throw new Error('This is not a Dubki file. On your laptop, use Save the file for your phone.');
  if (file.version !== 1) throw new Error('This file is from a newer Dubki. Reload this page, then open it again.');
  const names = {};
  for (const [id, name] of Object.entries(file.names ?? {})) if (text(name)) names[id] = text(name, 60);
  const reels = file.reels.filter((r) => r && text(r.id) && text(r.title)).map((r) => ({
    id: r.id, group: Object.hasOwn(names, r.group) ? r.group : 'unsorted', title: text(r.title, 300),
    what: text(r.what), why: text(r.why), said: text(r.said), by: text(r.by), saved: text(r.saved), at: Number(r.at) || 0,
    find: text(r.find), text: text(r.text), read: text(r.read), note: text(r.note), gone: r.gone === true,
    // Only Instagram is ever opened, whatever the file says.
    url: /^https:\/\/www\.instagram\.com\/(reel|p)\/[\w-]+\/$/.test(r.url) ? r.url : '',
  }));
  if (!reels.length) throw new Error('There are no reels in this file.');
  if (reels.some((r) => r.group === 'unsorted')) names.unsorted ??= 'Not sorted yet';
  return { made: Number(file.made) || 0, names, reels };
}

// ---- Straight from Instagram's export, with no laptop ----------------------------------
// The same words as Library.card in engine/library.py, for a reel the AI has not read.

function firstLine(caption, most = 70) {
  const line = caption.split('\n').map((l) => l.trim()).find((l) => /[\p{L}\p{N}]/u.test(l)) ?? '';
  if (line.length <= most) return line;
  const cut = line.slice(0, most);
  return `${cut.includes(' ') ? cut.slice(0, cut.lastIndexOf(' ')) : cut}…`;
}

/** Cards for what readExport found. They hold the caption only: the AI is on the laptop. */
export function cardsFrom({ reels }) {
  return {
    made: 0,
    names: { unsorted: 'Not sorted yet' },
    reels: reels.map((r) => {
      const by = r.by ? `@${r.by.replace(/^@+/, '')}` : 'someone';
      return {
        id: r.id, group: 'unsorted', title: firstLine(r.caption) || `Reel by ${by}`, what: '', why: '', said: '', by,
        saved: r.saved ? new Date(r.saved * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : 'some time ago',
        at: r.saved ?? 0, find: '', text: [r.caption, r.tags].filter(Boolean).join('\n').slice(0, 20000), read: '', note: '', gone: false,
        url: `https://www.instagram.com/${r.kind}/${r.id}/`,
      };
    }),
  };
}

/** New cards on top of the ones already here. No reel is lost, and a card the AI wrote is never swapped for a bare caption. */
export function join(old, fresh) {
  old ??= { made: 0, names: {}, reels: [] };
  const all = new Map(old.reels.map((r) => [r.id, r]));
  for (const r of fresh.reels) {
    const had = all.get(r.id);
    const worse = had && (r.read ? false : had.read || had.text.length > r.text.length);
    const card = worse ? had : r;
    all.set(r.id, card.at || !had ? card : { ...card, at: had.at || r.at, saved: (had.at ? had : r).saved });
  }
  return {
    made: fresh.made || old.made,
    names: { ...old.names, ...fresh.names },
    reels: [...all.values()].sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1)),
  };
}
