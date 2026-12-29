"""Opens saved reels one at a time, oldest first, and writes their cards.

    python -m engine.worker

It stops when its input closes, so it can never outlive the app that started it. Every
finished card is saved at once, so stopping costs at most the reel in hand.
"""
import os
import random
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import traceback
from pathlib import Path

from engine import online, understand
from engine.library import DATA, QUIET, Library, MissingTool, NotSetUp, bridge

DELAY = 90           # seconds from opening one reel to opening the next, give or take a third
REST = 3600          # how long to leave Instagram alone after it has refused
REFUSALS = 4         # this many reels in a row
FAILURES = 3         # this many failures of our own in a row, and it stops and says so
WEEK = 7 * 24 * 3600
GRACE = 20           # seconds to finish the step in hand when asked to stop
# Hikidashi's word for a reel that nobody can open any more. Its 'unavailable' can also be a bad hour at Instagram.
GONE = {'deleted'}
OFFLINE = re.compile(r'getaddrinfo|resolve|unreachable|connect|connection|timed out|timeout|ssl', re.I)
NOTES = {'private account': 'This account is private', 'restricted audience': 'Not everyone may see this reel',
         'age restricted': 'Instagram asks for an age check'}


def can_reach_instagram():
    try:
        socket.create_connection(('www.instagram.com', 443), timeout=10).close()
        return True
    except OSError:
        return False


class Worker:
    def __init__(self, library, stop, fetch=lambda link: bridge('fetch', link), ai=understand, delay=DELAY, rest=REST,
                 reach=can_reach_instagram, paying=False):
        self.library, self.stop, self.fetch, self.ai = library, stop, fetch, ai
        self.delay, self.rest, self.reach = delay, rest, reach
        self.refused = self.failed = 0
        self.paying, self.counted = paying, 0  # an online AI: every card costs the user money

    def tell(self, doing, reel=None, until=None):
        self.library.put('doing', {
            'step': doing, 'id': reel['id'] if reel else None, 'until': until, 'at': time.time()})

    def run(self):
        while not self.stop.is_set() and not self.must_ask():
            reel = self.library.next_to_open()
            if not reel:
                while not self.must_ask() and self.draft():  # reels past their last try may still be without a card
                    pass
                break
            started = time.time()
            try:
                online = self.open(reel)
            except MissingTool:
                raise
            except Exception as problem:  # one strange reel must not hold up the others
                online = True
                self.library.could_not_open(reel['id'], 'Something went wrong while reading it')
                if not reel['tries']:
                    self.failure(problem)
            pause = self.delay * random.uniform(2 / 3, 4 / 3)
            if self.refused >= REFUSALS:
                self.refused, pause = 0, self.rest
            until = started + pause
            if self.must_ask() or not self.library.next_to_open():
                continue
            while time.time() < until and not self.stop.is_set():
                self.tell('offline' if not online else 'resting' if pause == self.rest else 'waiting', until=until)
                if self.paying or not self.draft(until):  # a card from the caption now would be paid for twice
                    self.stop.wait(max(0, until - time.time()))
        self.tell('stopped' if self.stop.is_set() or self.must_ask() else 'finished')

    def must_ask(self):
        """The first cards from an online AI are written. The user looks at them, and at the price, before the rest."""
        return self.library.get('trial') == 0

    def pay(self):
        spent = self.library.get('spent') or {'cards': 0, 'tokens': 0}
        self.library.put('spent', {'cards': spent['cards'] + 1, 'tokens': spent['tokens'] + online.tokens - self.counted})
        self.counted = online.tokens
        if left := self.library.get('trial'):
            self.library.put('trial', left - 1)

    def draft(self, until=None):
        """Use the wait to write a card from the caption of a reel not opened yet."""
        reel = None if self.stop.is_set() else self.library.next_to_draft()
        if not reel:
            return False
        self.tell('drafting', reel, until)
        try:
            self.write(reel, 'caption')
        except understand.Trouble as problem:
            self.failure(problem)
            return False
        return True

    def failure(self, problem):
        """Something of ours broke. Once can be bad luck, but not again and again."""
        traceback.print_exception(problem)
        self.failed += 1
        if self.failed >= FAILURES:
            raise MissingTool(problem.advice if isinstance(problem, understand.Trouble)
                              else 'Reading keeps failing on this PC. Restart the PC, then press Try again.')

    def open(self, reel):
        """Open one reel and write its card. False when there is no internet."""
        self.tell('opening', reel)
        got = self.fetch(self.library.link(reel))
        files = [Path(p) for p in [got['video'], *got['images']] if p]
        try:
            if self.stop.is_set():
                return True
            if got['reason'].startswith('FileNotFoundError'):
                raise NotSetUp('The reel fetcher')
            opened = got['video'] or got['ok'] and got['reason'] == 'photo'
            if not opened and OFFLINE.search(got['reason']) and not self.reach():
                return False  # not the reel's fault, so it does not count as a try
            self.library.fill_gaps(reel['id'], got['caption'], got['author'])
            reel = self.library.reel(reel['id'])
            if not opened:  # sometimes Instagram shows the cover and keeps the video back
                self.not_opened(reel, got['reason'], self.ai.pictures(got['images']))
                return True
            self.refused = 0
            speech, images = '', []
            if got['video']:
                self.tell('listening', reel)
                speech = self.ai.listen(got['video'])
                images = self.ai.frames(got['video'], got['duration'])
            images = images or self.ai.pictures(got['images'])
            if not self.stop.is_set():
                self.tell('writing', reel)
                self.write(reel, 'full', speech, images)
            return True
        finally:
            for file in files:
                file.unlink(missing_ok=True)  # only the words are kept

    def not_opened(self, reel, reason, cover):
        gone = reason in GONE
        # A private or removed reel, or one that was refused before, does not mean Instagram is blocking us.
        if not gone and reason not in NOTES and not reel['tries']:
            self.refused += 1
        if (cover and not self.paying or not reel['read'] and (cover or reel['caption'] or reel['tags'])) and not self.stop.is_set():
            self.tell('writing', reel)
            self.write(reel, 'caption', images=cover)
        self.library.could_not_open(reel['id'], NOTES.get(reason, 'Instagram would not open it without a login'), gone)

    def write(self, reel, read, speech='', images=()):
        try:
            card = self.ai.write_card(reel, self.library.names(), speech, images)
        except self.ai.NoAnswer:
            # No good answer from the AI: keep the words, so search still finds it by them.
            self.library.keep_words(reel['id'], read, speech)
        else:
            self.failed = 0
            self.library.save_card(reel['id'], card, read, speech)
        if self.paying:
            self.pay()


def take_lock():
    """Hold a lock file for as long as this program runs. None when another one has it."""
    DATA.mkdir(parents=True, exist_ok=True)
    file = open(DATA / 'worker.lock', 'w')
    try:
        if os.name == 'nt':
            import msvcrt
            msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        file.close()
        return None
    return file


def stop_when_input_closes(grace=GRACE):
    """The app closes our input to stop us, and Windows closes it if the app dies."""
    stop = threading.Event()
    # Read a copy, and leave nothing as the real input: on Windows, loading the speech
    # library freezes for ever while a thread is waiting on the real one.
    pipe, nothing = os.dup(0), os.open(os.devnull, os.O_RDONLY)
    os.dup2(nothing, 0)
    os.close(nothing)

    def watch():
        while os.read(pipe, 1024):
            pass
        stop.set()
        time.sleep(grace)
        # Still busy. Everything finished is saved, so end now, with any download it started.
        if os.name == 'nt':
            subprocess.run(['taskkill', '/F', '/T', '/PID', str(os.getpid())], creationflags=QUIET, capture_output=True)
        os._exit(0)
    threading.Thread(target=watch, daemon=True).start()
    return stop


def freshen(library):
    """Instagram changes often, and only a new yt-dlp keeps up. No internet is no problem: next time, then."""
    if time.time() - library.get('freshened', 0) > WEEK:
        library.put('freshened', time.time())
        try:
            subprocess.run([sys.executable, '-m', 'pip', 'install', '--quiet', '--upgrade', '--disable-pip-version-check', '--no-input', 'yt-dlp'],
                           stdin=subprocess.DEVNULL, creationflags=QUIET, timeout=300)
        except (OSError, subprocess.TimeoutExpired):
            pass


def main():
    stop = stop_when_input_closes()
    lock = take_lock()
    while not lock and not stop.wait(1):  # the last one is still finishing its reel
        lock = take_lock()
    library = Library()
    try:
        if not stop.is_set():
            shutil.rmtree(DATA / 'media', ignore_errors=True)  # videos left by a run that was cut short
            library.put('problem', None)
            freshen(library)
            understand.use(library.get('which'))
            Worker(library, stop, paying=understand.is_online()).run()
    except MissingTool as problem:
        library.put('problem', str(problem))
        if isinstance(problem, NotSetUp):
            library.put('ai', False)
    except Exception:  # the details go to data/worker.log
        library.put('problem', 'The reading stopped because something went wrong. Press Try again.')
        raise
    finally:
        library.close()
        understand.close()
    # Whisper's graphics card code can crash while Python tidies up, so leave at once.
    sys.stderr.flush()
    os._exit(0)


if __name__ == '__main__':
    main()
