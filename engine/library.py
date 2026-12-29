"""The library: one SQLite file with a card for every saved reel. Standard Python only."""
import json
import os
import re
import sqlite3
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# When Dubki was put here by its installer, your things live outside the program, so an update leaves them alone.
INSTALLED = (ROOT / 'installed.txt').is_file()
HOME = Path(os.environ.get('DUBKI_HOME') or (Path(os.environ['LOCALAPPDATA'], (ROOT / 'installed.txt').read_text('utf-8').strip()) if INSTALLED else ROOT))
DATA = Path(os.environ.get('MAACHIS_DATA', HOME / 'data')).resolve()
HIKIDASHI = HOME / 'hikidashi'
TOOLS = HOME / 'tools'
WORKER_PYTHON = HOME / '.venv' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
# pythonw has no output, so programs are run with the python beside it.
PYTHON = Path(sys.executable).with_name(Path(sys.executable).name.replace('pythonw', 'python'))
# Tools you have already come first. The ones Dubki got are for when there are none.
os.environ['PATH'] = os.pathsep.join([os.environ.get('PATH', ''), str(TOOLS / 'ffmpeg'), str(TOOLS / 'ollama')])
BRIDGE = ROOT / 'engine' / 'hikidashi_bridge.py'
QUIET = getattr(subprocess, 'CREATE_NO_WINDOW', 0)  # no black windows flashing up

# Boxes with a drawn label (see art.js). The AI may use these or make its own.
DRAWN = {'food': 'Food', 'places': 'Places', 'fix': 'Fix it', 'move': 'Move', 'words': 'Words',
         'gifts': 'Gifts', 'phone': 'Phone tips', 'study': 'Study', 'faith': 'Faith'}
UNSORTED = 'unsorted'
NO_BOX = {'', 'other', 'none', 'new', 'new box', 'box', 'n a', 'unknown'}  # what the AI says when it has no idea
MOST_BOXES = 14
MOST_TRIES = 3

SCHEMA = """
CREATE TABLE IF NOT EXISTS reel (
  id TEXT PRIMARY KEY,            -- the code in the reel's link
  kind TEXT NOT NULL,             -- 'reel' or 'p', as in the link
  by TEXT, saved INTEGER, caption TEXT, tags TEXT NOT NULL DEFAULT '',
  speech TEXT NOT NULL DEFAULT '', screen TEXT NOT NULL DEFAULT '',
  title TEXT, what TEXT, why TEXT, said TEXT, find TEXT NOT NULL DEFAULT '', box TEXT,
  read TEXT NOT NULL DEFAULT '',  -- '' not yet, 'caption' from its caption only, 'full'
  step TEXT NOT NULL DEFAULT 'new', -- 'new', 'again' (would not open), 'done', 'gone' (deleted)
  note TEXT NOT NULL DEFAULT '', tries INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL            -- goes up with every change, so the app asks only for what is new
);
CREATE INDEX IF NOT EXISTS by_rev ON reel(rev);
CREATE TABLE IF NOT EXISTS box (id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT);
"""


class BadExport(Exception):
    """The file cannot be used. The message is shown to the user as it is."""


class MissingTool(Exception):
    """Something Dubki needs is not on this PC. The message is shown as it is."""


class NotSetUp(MissingTool):
    """A piece of the AI is not here. Pressing "Get the AI" puts that right."""

    def __init__(self, what):
        super().__init__(f'{what} is missing on this PC. Press "Get the AI" to put it back.')


class Trouble(Exception):
    """The AI did not answer at all. The reel can be tried again."""
    advice = 'The AI on this PC is not answering. Restart Ollama, then press Try again.'


def day(when):
    if not when:
        return 'some time ago'
    d = datetime.fromtimestamp(when, timezone.utc).astimezone()
    return f'{d.day} {d:%B %Y}'


def first_line(text, most=70):
    """A title for a reel nobody has read yet: the first words of its caption."""
    line = next((ln.strip() for ln in (text or '').splitlines() if re.search(r'\w', ln)), '')
    return line if len(line) <= most else line[:most].rsplit(' ', 1)[0] + '…'


def same(a, b):
    """Whether two box names are the same, apart from capitals, emoji, signs and vowel marks."""
    a, b = (re.sub(r'[\W_]+', '', x.casefold()) or x.strip() for x in (a, b))
    return bool(a) and a == b


class Library:
    def __init__(self, path=None):
        path = Path(path or DATA / 'maachis.db')
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, isolation_level=None, check_same_thread=False, timeout=15)
        self.db.row_factory = sqlite3.Row
        self.lock = threading.RLock()
        self.db.execute('PRAGMA journal_mode = WAL')
        self.db.executescript(SCHEMA)

    def close(self):
        self.db.close()

    def _all(self, sql, *args):
        with self.lock:
            return self.db.execute(sql, args).fetchall()

    def _one(self, sql, *args):
        with self.lock:
            return self.db.execute(sql, args).fetchone()

    # ---- Small notes shared by the window and the worker ----

    def get(self, key, fallback=None):
        row = self._one('SELECT value FROM state WHERE key = ?', key)
        return json.loads(row['value']) if row else fallback

    def put(self, key, value):
        with self.lock:
            self.db.execute('INSERT OR REPLACE INTO state VALUES (?, ?)', (key, json.dumps(value)))

    # ---- Filling it ----

    def add(self, reels):
        """Add saved reels. One that is already here only fills its gaps. Returns how many are new."""
        new = 0
        with self.lock, self.db:
            self.db.execute('BEGIN IMMEDIATE')
            for r in reels:
                kind = 'p' if '/p/' in (r['permalink'] or '') else 'reel'
                tags = ' '.join(json.loads(r['hashtags'] or '[]'))
                new += self.db.execute(
                    'INSERT OR IGNORE INTO reel (id, kind, by, saved, caption, tags, rev) VALUES (?,?,?,?,?,?,'
                    ' (SELECT COALESCE(MAX(rev), 0) + 1 FROM reel))',
                    (r['shortcode'], kind, r['author'], r['saved_at'], r['caption'], tags)).rowcount
                self.db.execute(
                    'UPDATE reel SET by = COALESCE(by, :by), caption = COALESCE(caption, :caption),'
                    " tags = CASE tags WHEN '' THEN :tags ELSE tags END, saved = COALESCE(MIN(saved, :saved), saved, :saved),"
                    ' rev = (SELECT MAX(rev) + 1 FROM reel) WHERE id = :id AND ((by IS NULL AND :by IS NOT NULL)'
                    " OR (caption IS NULL AND :caption IS NOT NULL) OR (tags = '' AND :tags != '')"
                    ' OR (:saved IS NOT NULL AND (saved IS NULL OR :saved < saved)))',
                    {'id': r['shortcode'], 'by': r['author'], 'caption': r['caption'], 'tags': tags, 'saved': r['saved_at']})
        return new

    # ---- What the app shows ----

    def names(self):
        return {r['id']: r['name'] for r in self._all('SELECT id, name FROM box ORDER BY rowid')}

    def rename(self, box, name):
        name = ' '.join(name.split())[:24]
        if not name:
            raise ValueError('Type a name first.')
        with self.lock:
            if not self.db.execute('UPDATE box SET name = ? WHERE id = ?', (name, box)).rowcount:
                raise ValueError('That box is not here any more.')

    def rev(self):
        return self._one('SELECT COALESCE(MAX(rev), 0) FROM reel')[0]

    def cards(self, since=0):
        return [self.card(r) for r in self._all('SELECT * FROM reel WHERE rev > ? ORDER BY saved IS NULL, saved DESC, id', since)]

    @staticmethod
    def link(r):
        return f"https://www.instagram.com/{r['kind']}/{r['id']}/"

    def card(self, r):
        raw = '\n'.join(x for x in (r['caption'], r['tags'], r['speech'], r['screen']) if x)
        by = f"@{r['by'].lstrip('@')}" if r['by'] else 'someone'
        card = {
            'id': r['id'], 'group': r['box'] or UNSORTED, 'by': by, 'saved': day(r['saved']), 'at': r['saved'] or 0,
            'title': r['title'] or first_line(r['caption']) or f'Reel by {by}',
            'what': r['what'] or '', 'why': r['why'] or '',  # empty until the AI has written them
            'find': r['find'], 'text': raw, 'read': r['read'],
            'url': self.link(r),
        }
        if r['said']:
            card['said'] = r['said']
        if r['step'] == 'gone':
            card['gone'] = True
        if r['step'] == 'again':
            card['note'] = r['note']
        return card

    def has_unsorted(self):
        return bool(self._one('SELECT 1 FROM reel WHERE box IS NULL LIMIT 1'))

    def counts(self):
        """`waiting` reels would not open and will be tried again, `retries` times in all."""
        waits = f"step = 'again' AND tries < {MOST_TRIES}"
        return dict(self._one(
            "SELECT COUNT(*) total, COALESCE(SUM(step != 'new'), 0) opened, COALESCE(SUM(step = 'done'), 0) done,"
            f" COALESCE(SUM(step = 'again'), 0) again, COALESCE(SUM({waits}), 0) waiting,"
            f" COALESCE(SUM(({waits}) * ({MOST_TRIES} - tries)), 0) retries, COALESCE(SUM(read != ''), 0) carded FROM reel"))

    def export(self):
        """Everything the phone app needs, in one file."""
        cards = self.cards()
        used = {c['group'] for c in cards}
        names = {k: v for k, v in self.names().items() if k in used}
        if UNSORTED in used:
            names[UNSORTED] = 'Not sorted yet'
        return {'app': 'maachis', 'version': 1, 'made': int(time.time()), 'names': names, 'reels': cards}

    # ---- What the worker does ----

    def reel(self, code):
        return self._one('SELECT * FROM reel WHERE id = ?', code)

    def next_to_open(self):
        """The oldest save not opened yet, then the ones that would not open."""
        return self._one("SELECT * FROM reel WHERE step = 'new' OR (step = 'again' AND tries < ?)"
                         " ORDER BY step = 'again', tries, saved IS NULL, saved, id LIMIT 1", MOST_TRIES)

    def next_to_draft(self):
        """The oldest save with no card yet, but with words to make one from."""
        return self._one("SELECT * FROM reel WHERE read = '' AND (COALESCE(caption, '') != '' OR tags != '')"
                         ' ORDER BY saved IS NULL, saved, id LIMIT 1')

    def _set(self, code, **values):
        sets = ', '.join(f'{k} = :{k}' for k in values)
        with self.lock:
            self.db.execute(f'UPDATE reel SET {sets}, rev = (SELECT MAX(rev) + 1 FROM reel) WHERE id = :id', {**values, 'id': code})

    def save_card(self, code, card, read, speech=''):
        """`read` is 'full' or 'caption'. A full card ends the work on this reel."""
        values = {k: card[k] for k in ('title', 'what', 'why', 'said', 'find')}
        values |= {'box': self.box_for(card['box']), 'read': read}
        if read == 'full':
            values |= {'speech': speech, 'screen': card['screen'], 'step': 'done', 'note': ''}
        self._set(code, **values)

    def keep_words(self, code, read, speech):
        """The AI gave no card. The words are kept and searched, and the reel is not tried for ever."""
        self._set(code, read=read, **({'speech': speech, 'step': 'done', 'note': ''} if read == 'full' else {}))

    def fill_gaps(self, code, caption, author):
        reel = self.reel(code)
        gaps = {k: v for k, v in (('caption', caption), ('by', author)) if v and not reel[k]}
        if gaps:
            self._set(code, **gaps)

    def could_not_open(self, code, note, gone=False):
        with self.lock:
            tries = self._one('SELECT tries FROM reel WHERE id = ?', code)['tries'] + 1
            self._set(code, step='gone' if gone else 'again', note=note, tries=tries)

    def try_again(self):
        with self.lock:
            self.db.execute("UPDATE reel SET tries = 0 WHERE step = 'again'")

    def box_for(self, name):
        """The id of the box with this name, made if it is new."""
        with self.lock:
            boxes = self.names()
            for asked in (name, re.split(r'[(:;]', name)[0]):  # the AI sometimes copies the hint as well
                for box, known in boxes.items():
                    if same(asked, known) or same(asked, box) or same(asked, DRAWN.get(box, '')):
                        return box
            name = ' '.join(re.sub(r'[^\w\s&\'-]', ' ', asked).split())[:24].strip()
            if name.casefold() in NO_BOX or len(boxes) >= MOST_BOXES:
                return self._make_box('other', 'Other')
            drawn = next((b for b, n in DRAWN.items() if name.casefold() in (n.casefold(), b)), None)
            box = drawn or re.sub(r'[^a-z0-9]+', '-', name.casefold()).strip('-') or 'box'
            while box in ('all', 'gone', UNSORTED, 'other') or box in boxes:
                box += '-2'
            return self._make_box(box, DRAWN.get(box, name[0].upper() + name[1:]))

    def _make_box(self, box, name):
        self.db.execute('INSERT OR IGNORE INTO box VALUES (?, ?)', (box, name))
        return box


# ---- Reading pasted links ----------------------------------------------------------

REEL = re.compile(r'instagram\.com/(?!share/)(?:[\w.]+/)?(reels?|p|tv)/([\w-]{9,40})', re.I | re.A)
SHARE = re.compile(r'instagram\.com/share/[\w/-]+', re.I | re.A)  # a short form that hides which reel it is


def add_links(library, text):
    """Add every reel linked to in some text. An export brought in later fills in the dates."""
    found = {code: 'reel' if kind.lower().startswith('reel') else 'p' for kind, code in REEL.findall(text)}
    unread = len(set(SHARE.findall(text)))
    if not found:
        raise BadExport('Dubki cannot tell which reel a "share" link is for. Open it in your browser, then copy the address from there.' if unread
                        else 'There are no reel links in that. In Instagram, press Share on a reel, then Copy link.')
    new = library.add([{'shortcode': code, 'permalink': f'/{kind}/', 'author': None, 'saved_at': None, 'caption': None, 'hashtags': None}
                       for code, kind in found.items()])
    return {'found': len(found), 'new': new, 'unread': unread}


# ---- Bringing in an export -----------------------------------------------------------

def add_saves(library, found):
    """Add the reels that web/export.js read out of an export. Returns what to tell the user."""
    def text(value, most):
        return value[:most] if isinstance(value, str) and value else None

    reels = [{'shortcode': r['id'], 'permalink': f"/{r.get('kind')}/", 'author': text(r.get('by'), 100),
              'saved_at': r['saved'] if type(r.get('saved')) is int and 0 < r['saved'] < 1 << 40 else None,
              'caption': text(r.get('caption'), 20000), 'hashtags': json.dumps((text(r.get('tags'), 5000) or '').split())}
             for r in found['reels'] if re.fullmatch(r'[\w-]{1,40}', r['id'], re.A)]
    if not reels:
        raise BadExport('There are no saved reels in this export.')
    return {'found': len(reels), 'new': library.add(reels), 'unread': int(found.get('unread') or 0)}


# ---- Hikidashi ---------------------------------------------------------------------------

def bridge(command, value):
    """Run Hikidashi as a program of its own and read its answer."""
    if not (HIKIDASHI / 'app').is_dir():
        raise NotSetUp('The reel reader')
    done = subprocess.run([str(PYTHON), '-X', 'utf8', str(BRIDGE), command, str(value)], capture_output=True, encoding='utf-8',
                          errors='replace', stdin=subprocess.DEVNULL, creationflags=QUIET, timeout=900,
                          env={**os.environ, 'MAACHIS_DATA': str(DATA), 'DUBKI_HIKIDASHI': str(HIKIDASHI)})
    if done.returncode:
        raise RuntimeError((done.stderr or 'Hikidashi stopped').strip().splitlines()[-1][:300])
    return json.loads(done.stdout.splitlines()[-1])
