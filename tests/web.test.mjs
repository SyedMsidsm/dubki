import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { icon } from '../laptop-app/web/art.js';
import { GROUPS, REELS } from '../laptop-app/web/reels.js';
import { warm, search, snippet, words } from '../laptop-app/web/search.js';
import { readExport } from '../phone-app/export.js';
import { cardsFrom, join, readCards } from '../phone-app/store.js';
import { files, fresh, stamped } from './stamp.mjs';

const phone = new URL('../phone-app/', import.meta.url);
const laptop = new URL('../laptop-app/web/', import.meta.url);
const find = (query, reels = REELS, names = GROUPS) => search(reels, names, query).map((r) => r.id);
const card = (id, more = {}) => ({ id, group: 'food', title: 'A reel', what: '', why: '', by: '@x', saved: '3 May 2024', at: 1, find: '', text: '', read: 'full', url: `https://www.instagram.com/reel/${id}/`, ...more });

test('finds a reel by what you remember, in three languages', () => {
  assert.equal(find('leaking tap')[0], find('dripping tap')[0]);
  assert.deepEqual(find('tired dinner')[0], 'pasta');
  assert.ok(find('لاہور').includes('lahore'));
  assert.ok(find('لاهور').includes('lahore'), 'an Arabic keyboard finds an Urdu word');
  assert.ok(find('لبنه').includes('labneh'));
  assert.deepEqual(find('zzzz'), []);
  assert.deepEqual(find('   '), []);
});

test('caption and speech count, but less than the card', () => {
  const reels = [card('heard', { text: 'then add the saffron slowly' }), card('titled', { title: 'Saffron rice' })];
  assert.deepEqual(find('saffron', reels), ['titled', 'heard']);
  assert.equal(snippet(reels[0].text, words('saffron')), 'then add the saffron slowly');
});

test('a rare word counts more than a common one', () => {
  const reels = [...Array.from({ length: 20 }, (_, n) => card(`how${n}`, { title: `How we use tool ${n}` })), card('pray', { text: 'learn the way to pray' })];
  assert.equal(find('how to pray', reels)[0], 'pray');
  assert.equal(find('how tool 7 pray', [...reels, card('both', { title: 'How to pray' })])[0], 'both');
});

test('Arabic "the" does not hide a word, and small words are skipped', () => {
  const reels = [card('coffee', { title: 'أفضل القهوة في عمان' }), card('other', { title: 'طريقة في المنزل' })];
  assert.deepEqual(find('قهوة', reels), ['coffee']);
  assert.deepEqual(find('القهوة في', reels), ['coffee']);
});

test('a search over 1,000 reels takes under 50 ms, the first one too', async () => {
  const long = 'some words of a caption and the speech in the reel گھر کی دال '.repeat(30);
  const reels = Array.from({ length: 1000 }, (_, n) => card(`r${n}`, { title: `Reel number ${n}`, text: `${long} unique${n}` }));
  await warm(reels);
  const times = ['unique777', 'speech caption', 'دال', 'r'].map((q) => {
    const start = performance.now();
    find(q, reels);
    return performance.now() - start;
  });
  assert.equal(find('unique777', reels)[0], 'r777');
  assert.ok(Math.max(...times) < 50, `took ${times.map(Math.round)} ms`);
});

test('a box name cannot carry code into its picture', () => {
  assert.ok(!icon('x', '<img src=x onerror=alert(1)>').includes('<img'));
  assert.ok(icon('constructor', 'Cars').includes('>C</text>'));
});

test('the phone takes only a good file, and only Instagram links', () => {
  const good = { app: 'maachis', version: 1, made: 5, names: { food: 'Khana' }, reels: [card('a'), card('b', { group: 'lost', url: 'javascript:alert(1)' }), { id: 'broken' }, null] };
  const got = readCards(JSON.stringify(good));
  assert.deepEqual(got.reels.map((r) => [r.id, r.group, r.url]), [['a', 'food', 'https://www.instagram.com/reel/a/'], ['b', 'unsorted', '']]);
  assert.equal(got.names.unsorted, 'Not sorted yet');
  for (const [bad, says] of [['{"app":', /not a Dubki file/], ['[]', /not a Dubki file/], ['null', /not a Dubki file/],
    [JSON.stringify({ ...good, version: 2 }), /newer Dubki/], [JSON.stringify({ ...good, reels: [] }), /no reels/]]) {
    assert.throws(() => readCards(bad), says);
  }
});

test('the phone reads an Instagram export by itself', async () => {
  const twice = (text) => String.fromCharCode(...new TextEncoder().encode(text)); // the way Instagram writes it
  const save = (code, when, caption) => ({ timestamp: when, label_values: [{ label: 'URL', value: `https://www.instagram.com/reel/${code}/` },
    ...(caption ? [{ label: 'Caption', value: twice(caption) }] : []), { title: 'Owner', dict: [{ dict: [{ label: 'Username', value: 'cook' }] }] }] });
  const old = { title: 'someone', string_map_data: { 'Saved on': { href: 'https://www.instagram.com/p/Older_shape/', timestamp: 7 } } };
  const list = [save('Old_one', 100, '\n🍝\nگھر کی دال'), save('New_one', 200), { nothing: 'here' }, old];
  const pick = (body, name = 'saved_posts (1).json') => [new File([JSON.stringify(body)], name)];
  const found = await readExport(pick({ saved_saved_media: list }));
  assert.equal(found.unread, 1);
  const cards = cardsFrom(found);
  const mine = join(null, cards);
  assert.deepEqual(mine.reels.map((r) => [r.id, r.title]), [['New_one', 'Reel by @cook'], ['Old_one', 'گھر کی دال'], ['Older_shape', 'Reel by @someone']]);
  assert.deepEqual(find('دال', mine.reels, mine.names), ['Old_one']);
  // What the laptop wrote is never swapped for a bare caption, and no reel is lost either way.
  const laptop = { made: 5, names: { food: 'Khana' }, reels: [card('Old_one', { title: 'Daal' }), card('Laptop_only')] };
  for (const both of [join(mine, laptop), join(laptop, cards)]) {
    assert.deepEqual(both.reels.map((r) => r.id).sort(), ['Laptop_only', 'New_one', 'Old_one', 'Older_shape']);
    assert.equal(both.reels.find((r) => r.id === 'Old_one').title, 'Daal');
    assert.deepEqual([both.made, both.names.food], [5, 'Khana']);
  }
  await assert.rejects(readExport([new File(['<html>'], 'saved_posts.html')]), /HTML/);
  await assert.rejects(readExport(pick([])), /no saved reels/);
});

test('the phone and laptop share the same files', () => {
  for (const file of ['styles.css', 'art.js', 'dig.js', 'export.js', 'steps.js', 'search.js', 'reels.js', 'fonts/fonts.css']) {
    assert.equal(readFileSync(new URL(file, phone), 'utf8'), readFileSync(new URL(file, laptop), 'utf8'), `${file} differs`);
  }
});

test('everything the phone needs offline is kept', () => {
  for (const file of files) assert.ok(existsSync(new URL(file, phone)), `${file} is missing`);
  const there = readdirSync(phone, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => /\.\w+$/.test(f) && !/OFL|sw\.js/.test(f));
  assert.deepEqual(there.filter((f) => !files.includes(f)), []);
  assert.equal(stamped, fresh, 'phone-app/ changed: run  npm run stamp');
});

test('nothing is loaded from the internet', () => {
  for (const folder of [phone, laptop]) {
    for (const file of ['index.html', 'styles.css', 'fonts/fonts.css']) {
      assert.doesNotMatch(readFileSync(new URL(file, folder), 'utf8'), /(src|href|url)\s*[=(]\s*["']?https?:/i, file);
    }
  }
});
