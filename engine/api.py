"""What the window can ask for. laptop-app/maachis.pyw serves this to this laptop only."""
import json
import os
import re
import subprocess
import threading
import time
import webbrowser
from functools import partial
from pathlib import Path

from engine import get_ai, online, understand
from engine.library import DATA, PYTHON, QUIET, ROOT, UNSORTED, WORKER_PYTHON, BadExport, Library, MissingTool, Trouble, add_links, add_saves
from engine.worker import DELAY

MOST_BYTES = 500_000_000
TRIAL = 10  # cards an online AI writes before Dubki asks whether to go on
EXPORT_PAGE = 'https://accountscenter.instagram.com/info_and_permissions/dyi/'


class Refused(Exception):
    """Something the user can put right. The message is shown as it is."""


def alone(do):
    """One at a time, so that a look at the status never sees a start or stop half done."""
    def locked(self):
        with self.lock:
            return do(self)
    return locked


class Api:
    def __init__(self, library=None):
        self.library = library or Library()
        self.worker = None
        self.lock = threading.RLock()  # the window asks for several things at once
        self.trying = threading.Lock()  # one AI at a time is looked at or tried out
        understand.use(self.library.get('which'))
        if self.library.get('on'):
            self.start()

    # ---- Reading ----

    def library_since(self, since):
        rev = self.library.rev()  # first, so a card written in between is sent again and not missed
        names = self.library.names()
        cards = self.library.cards(since)
        if self.library.has_unsorted():
            names[UNSORTED] = 'Not sorted yet'
        return {'rev': rev, 'names': names, 'reels': cards}

    @alone
    def status(self):
        counts = self.library.counts()
        running = self.running()
        doing = self.library.get('doing', {}) if running else {}
        if not running and self.library.get('on') and self.worker:
            self.library.put('on', False)  # it finished, or it met a problem
        return {**counts, 'running': running, 'needed': self.needed(), 'stopping': running and not self.library.get('on'), 'doing': doing,
                'problem': self.library.get('problem'), 'rev': self.library.rev(), 'ai': understand.which.get('kind', 'ours'),
                'ask': not running and self.library.get('trial') == 0, 'spent': self.library.get('spent'),
                'left': round((counts['total'] - counts['opened'] + counts['retries']) * DELAY)}

    # ---- Changing ----

    def take(self, kind, stream, length):
        """Reels to add: 'links' is any text with links in it, 'reels' is what web/export.js read."""
        if not 0 < length <= MOST_BYTES:
            raise Refused('That file is empty or far too big.')
        data = stream.read(length)
        if len(data) < length:
            raise Refused('The file did not arrive completely. Try again.')
        try:
            if kind == 'links':
                return add_links(self.library, data.decode('utf-8', 'replace'))
            return add_saves(self.library, json.loads(data))
        except BadExport as problem:
            raise Refused(str(problem)) from None
        except (AttributeError, TypeError):
            raise ValueError('not a list of reels') from None

    def needed(self):
        """How much of the AI is still to be downloaded, in bytes. 0 when the reading can start."""
        ready = self.library.get('ai')  # True once it was all here, False when the reading missed a piece
        return 0 if ready else get_ai.still_needed() or int(ready is False)

    def running(self):
        return self.worker is not None and self.worker.poll() is None

    @alone
    def start(self):
        """Start reading. Without all of the AI, get that first."""
        if self.running() and self.library.get('on'):
            return
        if self.library.get('trial') == 0:  # only `rest` gets past this, so nobody pays by accident
            self.library.put('on', False)
            self.library.put('problem', None)
            return
        self.library.put('on', True)
        self.library.put('problem', None)
        getting = self.needed()
        self.library.put('doing', {'step': 'getting' if getting else 'starting', 'at': time.time()})
        program = [PYTHON, '-X', 'utf8', '-m', 'engine.get_ai'] if getting else [WORKER_PYTHON, '-X', 'utf8', '-m', 'engine.worker']
        DATA.mkdir(parents=True, exist_ok=True)
        with (DATA / 'worker.log').open('w', encoding='utf-8') as log:
            # If the last one is still finishing its reel, the new one waits for it.
            self.worker = subprocess.Popen(
                [str(p) for p in program], cwd=ROOT, stdin=subprocess.PIPE,
                stdout=log, stderr=log, creationflags=QUIET, env={**os.environ, 'MAACHIS_DATA': str(DATA)})

    @alone
    def rest(self):
        """The user has seen the first cards from the online AI, and wants the others too."""
        self.library.put('trial', None)
        self.start()

    @alone
    def stop(self):
        """Ask it to stop. It ends after the step in hand."""
        self.library.put('on', False)
        if self.running():
            self.worker.stdin.close()

    @alone
    def pause(self):
        """The window is closing: stop, but remember to carry on next time."""
        if self.running() and self.library.get('on'):
            self.worker.stdin.close()

    @alone
    def retry(self):
        self.library.try_again()
        self.start()

    # ---- Which AI ----

    def which_ai(self):
        now = dict(understand.which)
        saved = now.get('kind') == 'online' and online.read_key(now['address']) is not None
        return {'kind': now.get('kind', 'ours'), 'model': now.get('model', ''), 'address': now.get('address', ''), 'key': saved}

    def models(self):
        with self.trying:
            try:
                return {'models': understand.installed()}
            finally:
                understand.close()  # the reading step starts its own

    def choose(self, kind, model, address, key):
        """Change the AI that writes the cards. It is tried on a made-up picture first, and nothing changes when that fails."""
        if self.running():
            raise Refused('Stop the reading first. Then change the AI.')
        if not self.trying.acquire(blocking=False):
            raise Refused('Dubki is still busy with your last choice. Wait a moment.')
        try:
            model, key = str(model).strip(), str(key).strip()
            if kind == 'ours':
                choice = {}
            elif not re.fullmatch(r'[\w.:/@-]{1,200}', model):
                raise Refused('Write the name of the model, just as its maker writes it.')
            else:
                choice = self.own(model) if kind == 'own' else self.online(model, str(address), key)
            with self.lock:
                if self.running():
                    raise Refused('Stop the reading first. Then change the AI.')
                if kind == 'online' and key:
                    online.save_key(choice['address'], key)
                elif kind != 'online':
                    online.forget_key()
                if choice != understand.which:
                    self.library.put('which', choice)
                    self.library.put('trial', TRIAL if kind == 'online' else None)
                    self.library.put('spent', None)
                    self.library.put('ai', None)  # it may need other pieces
                self.library.put('problem', None)
                understand.use(choice)
            return self.which_ai()
        except (MissingTool, Trouble, understand.NoAnswer) as problem:
            raise Refused('That AI answered, but it could not read a test picture and write a card. Try another model.'
                          if isinstance(problem, understand.NoAnswer) else str(problem)) from None
        finally:
            understand.close()
            self.trying.release()

    def own(self, model):
        model = model if ':' in model else f'{model}:latest'
        if understand.runs_elsewhere(model):
            raise Refused("That model runs on Ollama's computers, not on this PC. Choose another.")
        if model in understand.installed():
            understand.try_out(partial(understand.ask_ollama, name=model))
            understand.free_the_card(model)
            return {'kind': 'own', 'model': model}
        try:
            size = get_ai.look_up(model)
        except OSError:
            raise Refused('Dubki could not look that model up. Check the internet.') from None
        if not size:
            raise Refused('Ollama has no model with that name. Look on ollama.com for the full name.')
        return {'kind': 'own', 'model': model, 'size': size}

    def online(self, model, address, key):
        try:
            address = online.clean(address)
        except ValueError as problem:
            raise Refused(str(problem)) from None
        if key and not re.fullmatch(r'[\x21-\x7e]{1,500}', key):
            raise Refused('That key does not look right. Copy it once more.')
        key = key or online.read_key(address)
        if online.needs_key(address) and not key:
            raise Refused('Paste your key too.')
        understand.try_out(partial(online.ask, address=address, model=model, key=key, waits=()))
        return {'kind': 'online', 'model': model, 'address': address}

    def rename(self, box, name):
        try:
            self.library.rename(str(box), str(name))
        except ValueError as problem:
            raise Refused(str(problem)) from None

    def open(self, code):
        """Open a reel, or Instagram's export page, in the normal browser, where the user is signed in."""
        if code == 'export-page':
            return webbrowser.open(EXPORT_PAGE) and None
        reel = self.library.reel(str(code))
        if not reel:
            raise Refused('That reel is not here any more.')
        webbrowser.open(self.library.link(reel))
