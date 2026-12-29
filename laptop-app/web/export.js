// Reads the export Instagram gives you: the zip itself, or the lists of saves out of it.
// It all happens on this device. Only the lists of saves are opened, never your messages or photos.

const ASK = 'Ask Instagram for a new one with only Saved, All time, and format JSON.';
const LIST = /saved_(posts|collections)[^/]*\.json$/i; // a phone may call it "saved_posts (1).json"
const LINK = /instagram\.com\/(?:[\w.]+\/)?(reels?|p|tv)\/(?!audio\/)([\w-]{1,40})/i;
const TOO_BIG = 500e6;

/** Whether a file starts like a zip, whatever it is called. */
export async function isZip(file) {
  return await file.slice(0, 2).text() === 'PK';
}

/**
 * Every saved reel in the files that were picked: one zip, or the unpacked lists.
 * Throws an Error with words fit to show.
 */
export async function readExport(files) {
  files = [...files];
  let lists;
  if (files.length === 1 && !/saved_\w+[^/]*\.(json|html)$/i.test(files[0].name ?? '')) {
    lists = await unzip(files[0]);
  } else {
    lists = files.map((file) => ({ name: file.name, text: () => file.text() }));
  }
  const wanted = lists.filter((f) => LIST.test(f.name) && !f.name.startsWith('__MACOSX'));
  if (!wanted.some((f) => /saved_posts/i.test(f.name))) {
    if (lists.some((f) => /saved_(posts|collections)[^/]*\.html$/i.test(f.name))) throw new Error(`This export is in HTML, which Dubki cannot read. ${ASK}`);
    throw new Error(`There are no saved reels in this export. ${ASK}`);
  }
  // The list of all saves comes first: it has the dates, which the collections leave out.
  wanted.sort((a, b) => /collections/i.test(a.name) - /collections/i.test(b.name));
  const reels = new Map();
  let unread = 0;
  for (const file of wanted) {
    let list;
    const text = await file.text();
    try { list = JSON.parse(text); } catch { throw new Error('The list of saves in this export is damaged. Download it from Instagram again.'); }
    if (!Array.isArray(list)) list = Object.values(list ?? {}).find(Array.isArray) ?? [];
    const dated = /saved_posts/i.test(file.name);
    for (const save of list) {
      const found = saves(save, dated);
      if (dated && !found.length) unread += 1;
      for (const reel of found) add(reels, reel);
    }
  }
  if (!reels.size) throw new Error(`There are no saved reels in this export. ${ASK}`);
  return { reels: [...reels.values()], unread };
}

/** One reel can be in the list twice, or in a collection too. Keep the first, and fill its gaps. */
function add(reels, reel) {
  const had = reels.get(reel.id);
  if (!had) { reels.set(reel.id, reel); return; }
  for (const key of ['by', 'caption', 'tags']) had[key] ||= reel[key];
  if (reel.saved && (!had.saved || reel.saved < had.saved)) had.saved = reel.saved;
}

// ---- Finding the reels in a list ----------------------------------------------------
// A save is a list of fields: { label: 'Caption', value } or { title: 'Owner', dict: [{ dict: [fields] }] }.
// Instagram has changed this before, so a link found anywhere else still counts, only with less known about it.

function* inside(top) {
  const waiting = [top];
  while (waiting.length) {
    const node = waiting.pop();
    if (!node || typeof node !== 'object') continue;
    if (!Array.isArray(node)) yield node;
    waiting.push(...Object.values(node).reverse());
  }
}

function saves(save, dated) {
  const full = [];
  const bare = [];
  for (const node of inside(save)) {
    const fields = [node.label_values, node.dict].find(Array.isArray);
    const link = fields && fields.map(linkIn).find(Boolean);
    if (link) full.push({ ...link, ...details(fields), saved: dated ? when(node.timestamp) : null });
    else if (linkIn(node)) bare.push({ ...linkIn(node), by: letters(save?.title), saved: dated ? when(node.timestamp) : null, caption: '', tags: '' });
  }
  const known = new Set(full.map((r) => r.id));
  return [...full, ...bare.filter((r) => !known.has(r.id))];
}

function linkIn(field) {
  for (const text of [field?.href, field?.value]) {
    // A link inside a caption is not the save itself.
    const m = typeof text === 'string' && /^\s*(https?:\/\/)?(www\.)?instagram\.com\/\S+\s*$/i.test(text) && text.match(LINK);
    if (m) return { id: m[2], kind: m[1].toLowerCase() === 'p' ? 'p' : 'reel' };
  }
  return null;
}

function details(fields) {
  const values = (list, label) => list.filter((f) => f?.label === label).map((f) => letters(f.value)).filter(Boolean);
  const group = (title, label) => values(fields.filter((f) => f?.title === title && Array.isArray(f.dict))
    .flatMap((f) => f.dict).flatMap((f) => (Array.isArray(f?.dict) ? f.dict : [])), label);
  return {
    by: group('Owner', 'Username')[0] ?? '',
    caption: values(fields, 'Caption').sort((a, b) => b.length - a.length)[0] ?? '', // sometimes there are two, one cut short
    tags: group('Hashtags', 'Name').join(' '),
  };
}

const when = (seconds) => (Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null);

/** Instagram writes every byte of the text as if it were a letter of its own. This puts Arabic, Urdu and emoji back. */
function letters(text) {
  if (typeof text !== 'string') return '';
  if (/[\x80-\xff]/.test(text) && !/[^\0-\xff]/.test(text)) {
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(text, (c) => c.charCodeAt(0)));
    } catch { /* it was right already */ }
  }
  return text.toWellFormed?.() ?? text;
}

// ---- The zip ------------------------------------------------------------------------
// The list of what is inside is at the end, so only that part and the lists of saves are read, however big the zip is.

async function unzip(file) {
  const bytes = async (from, to) => new DataView(await file.slice(from, to).arrayBuffer());
  const long = (view, at) => Number(view.getBigUint64(at, true));
  const damaged = () => new Error('This zip is damaged. Download it from Instagram again.');

  const start = Math.max(0, file.size - 65557);
  const tail = await bytes(start, file.size);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('This is not a zip file, or it was not downloaded completely. Pick the zip that Instagram gave you.');

  let size = tail.getUint32(end + 12, true);
  let from = tail.getUint32(end + 16, true);
  try {
    if (end >= 20 && tail.getUint32(end - 20, true) === 0x07064b50) { // a very big zip keeps these numbers elsewhere
      const at = long(tail, end - 12);
      const big = await bytes(at, at + 56);
      size = long(big, 40);
      from = long(big, 48);
    }
    const index = await bytes(from, from + size);
    const found = [];
    for (let at = 0; at < size;) {
      if (index.getUint32(at, true) !== 0x02014b50) throw damaged();
      const nameEnd = at + 46 + index.getUint16(at + 28, true);
      const entry = {
        name: new TextDecoder().decode(new Uint8Array(index.buffer, at + 46, nameEnd - at - 46)),
        way: index.getUint16(at + 10, true),
        packed: index.getUint32(at + 20, true), whole: index.getUint32(at + 24, true), at: index.getUint32(at + 42, true),
      };
      const extraEnd = nameEnd + index.getUint16(at + 30, true);
      for (let x = nameEnd; x + 4 <= extraEnd; x += 4 + index.getUint16(x + 2, true)) {
        if (index.getUint16(x, true) !== 1) continue;
        let y = x + 4;
        for (const key of ['whole', 'packed', 'at']) if (entry[key] === 0xffffffff) { entry[key] = long(index, y); y += 8; }
      }
      entry.text = () => unpack(entry);
      found.push(entry);
      at = extraEnd + index.getUint16(at + 32, true);
    }
    return found;
  } catch { throw damaged(); }

  async function unpack({ way, packed, whole, at }) {
    if (whole > TOO_BIG) throw new Error('The list of saves in this zip is far too big to be real.');
    if (way && typeof DecompressionStream === 'undefined') throw new Error('This browser is too old to open a zip. Unpack it first, then pick the file saved_posts.json.');
    try {
      const head = await bytes(at, at + 30);
      if (head.getUint32(0, true) !== 0x04034b50) throw damaged();
      const data = at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      const part = file.slice(data, data + packed);
      return await (way ? new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : part).text();
    } catch { throw damaged(); }
  }
}
