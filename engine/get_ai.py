"""Gets everything the reading step needs, one piece at a time, and says how far it is.

    python -m engine.get_ai

The app runs this when the user presses "Get the AI". A piece that is here already is left
alone. It can be stopped at any time: it carries on where it was. Standard Python only.
"""
import ctypes
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

from engine import understand
from engine.library import DATA, HIKIDASHI, HOME, PYTHON, QUIET, ROOT, TOOLS, WORKER_PYTHON, Library, MissingTool

GB = 10 ** 9
SPARE = 3 * GB  # left free on the disk
CHECKED = '1e467d1934a13054c8a273df91365d626bd3e7a2'  # the version of Hikidashi that was checked
FFMPEG = ('https://github.com/GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-essentials_build.zip',
          'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd')
OLLAMA = ('https://github.com/ollama/ollama/releases/download/v0.40.26/ollama-windows-amd64.zip',
          '29af00634c3e9122d0c48bc4973b96b5a1fd62ce359b0a25043c36c522bfc891')
URDU = 'https://huggingface.co/umairmukati/urdu-whisper-turbo/resolve/ece8c4584a97390e737898af264a4385978d1564/'
URDU_FILES = (('ggml-urdu-whisper-turbo-q8_0.bin', '6657f8802bbfa175b996f23987cd4d6ca93e3742ada90711b865c92b22ce9168'),
              ('tokenizer.json', 'c159bf5a52b7c83555e5a910db7012ee5601d3276a94a4d96665f493c245da78'))
VENV = WORKER_PYTHON.parent.parent
PACKAGES = VENV / 'Lib' / 'site-packages'


def nvidia():
    """Whether this PC has an NVIDIA card that can be used. Without one, 6 GB less is needed."""
    try:
        driver, cards = ctypes.WinDLL('nvcuda.dll'), ctypes.c_int()
        return driver.cuInit(0) == 0 and driver.cuDeviceGetCount(ctypes.byref(cards)) == 0 and cards.value > 0
    except (OSError, AttributeError):
        return False


NVIDIA = nvidia()


# ---- Getting a file -------------------------------------------------------------------

def download(url, to, tell, sha256=None):
    """Into `to`, carrying on with what is there from last time. A file that is not the checked one is thrown away."""
    to.parent.mkdir(parents=True, exist_ok=True)
    part = to.with_name(to.name + '.part')
    have = part.stat().st_size if part.exists() else 0
    ask = urllib.request.Request(url, headers={'User-Agent': 'dubki', **({'Range': f'bytes={have}-'} if have else {})})
    try:
        with urllib.request.urlopen(ask, timeout=60) as answer:
            if answer.status != 206:
                have = 0
            size = have + int(answer.headers.get('Content-Length') or 0)
            with part.open('ab' if have else 'wb') as file:
                while piece := answer.read(1 << 20):
                    file.write(piece)
                    have += len(piece)
                    tell(have)
        if have < size:
            raise ConnectionError('it was cut off')
    except urllib.error.HTTPError as problem:
        if problem.code != 416:  # 416: all of it is here already
            raise
    if sha256:
        with part.open('rb') as file:
            good = hashlib.file_digest(file, 'sha256').hexdigest() == sha256
        if not good:
            part.unlink()
            raise MissingTool('A download arrived damaged. Press Try again to get it once more.')
    part.replace(to)


def unpack(archive, to, wanted=lambda name: name):
    """Everything `wanted` gives a name to. The folder gets its real name only when it is complete."""
    half = to.with_name(to.name + '.new')
    shutil.rmtree(half, ignore_errors=True)
    with zipfile.ZipFile(archive) as z:
        for entry in z.infolist():
            name = None if entry.is_dir() else wanted(entry.filename)
            if name:
                entry.filename = name
                z.extract(entry, half)
    shutil.rmtree(to, ignore_errors=True)
    half.rename(to)
    archive.unlink()


def watch(folder, tell):
    """Some tools do not say how far they are, so look at how much has arrived."""
    done = threading.Event()

    def look():
        while not done.wait(2):
            tell(sum(f.stat().st_size for f in folder.rglob('*') if f.is_file() and not f.is_symlink()))

    def careful():
        while not done.is_set():
            try:
                look()
            except OSError:  # a file went away while it was being counted
                pass
    threading.Thread(target=careful, daemon=True).start()
    return done


def run(command, folder, tell, **more):
    watching = watch(folder, tell)
    try:
        done = subprocess.run([str(c) for c in command], stdin=subprocess.DEVNULL, capture_output=True, encoding='utf-8',
                              errors='replace', creationflags=QUIET, cwd=ROOT, env={**os.environ, **more})
    finally:
        watching.set()
    if done.returncode:
        print(done.stdout, done.stderr, sep='\n', file=sys.stderr)
        if re.search(r'No space left|not enough space', done.stderr, re.I):
            raise OSError(28, 'disk full')
        raise ConnectionError('a tool could not finish')


# ---- The pieces ------------------------------------------------------------------------

def get_hikidashi(tell):
    archive = TOOLS / 'hikidashi.zip'
    download(f'https://codeload.github.com/spanthetree/hikidashi/zip/{CHECKED}', archive, tell)
    unpack(archive, HIKIDASHI, lambda name: name.partition('/')[2])  # all of it, with its licence


def get_packages(tell):
    if not WORKER_PYTHON.is_file():
        run([PYTHON, '-m', 'venv', VENV], VENV, tell)
    wanted = [line for line in (ROOT / 'requirements.txt').read_text('utf-8').splitlines()
              if line and not line.startswith('#') and (NVIDIA or not line.startswith('nvidia'))]
    temporary = VENV / 'arriving'
    shutil.rmtree(temporary, ignore_errors=True)
    temporary.mkdir()
    (VENV / 'wanted.txt').write_text('\n'.join(wanted), 'utf-8')
    run([WORKER_PYTHON, '-m', 'pip', 'install', '--upgrade', '--disable-pip-version-check', '--no-input', '--no-cache-dir',
         '-r', VENV / 'wanted.txt'], VENV, tell, TMP=str(temporary), TEMP=str(temporary))
    shutil.rmtree(temporary, ignore_errors=True)


def get_ffmpeg(tell):
    archive = TOOLS / 'ffmpeg.zip'
    download(FFMPEG[0], archive, tell, FFMPEG[1])
    keep = ('ffmpeg.exe', 'ffprobe.exe', 'LICENSE', 'README.txt')
    unpack(archive, TOOLS / 'ffmpeg', lambda name: Path(name).name if name.endswith(keep) else None)


def get_ollama(tell):
    archive = TOOLS / 'ollama.zip'
    download(OLLAMA[0], archive, tell, OLLAMA[1])
    unpack(archive, TOOLS / 'ollama')


def get_ears(tell):
    run([WORKER_PYTHON, '-X', 'utf8', '-c', 'import os; from engine import understand; understand.load_whisper(); os._exit(0)'],
        DATA / 'models', tell, MAACHIS_DATA=str(DATA))


def get_urdu(tell):
    files, before = [TOOLS / 'urdu' / name for name, _ in URDU_FILES], 0
    for file, (name, good) in zip(files, URDU_FILES):
        if not file.is_file():
            download(URDU + name, file, lambda arrived, before=before: tell(before + arrived), good)
        before += file.stat().st_size
    run([WORKER_PYTHON, '-X', 'utf8', '-m', 'engine.urdu', *files, understand.URDU], understand.URDU.parent, lambda _: None)
    shutil.rmtree(TOOLS / 'urdu')


def get_eyes(tell):
    layers = {}
    for line in understand.pull():
        if 'error' in line:
            raise MissingTool(f"Ollama could not get the AI model: {line['error']}")
        if line.get('digest'):
            layers[line['digest']] = line.get('completed', 0)
            tell(sum(layers.values()))


def has_eyes():
    name, _, tag = understand.model().partition(':')
    # Its own shop is left out of the name, and so is "library" when it is Ollama's own model.
    where = ('registry.ollama.ai/library/', 'registry.ollama.ai/', '')[min(name.count('/'), 2)]
    return (understand.models_folder() / 'manifests' / f'{where}{name}' / (tag or 'latest')).is_file()


def look_up(name):
    """How big a model in Ollama's own shop is, in bytes. None when there is no such model."""
    name, _, tag = name.partition(':')
    name = name if '/' in name else f'library/{name}'
    ask = urllib.request.Request(f'https://registry.ollama.ai/v2/{name}/manifests/{tag or "latest"}',
                                 headers={'User-Agent': 'dubki', 'Accept': 'application/vnd.docker.distribution.manifest.v2+json'})
    try:
        with urllib.request.urlopen(ask, timeout=30) as answer:
            return sum(layer['size'] for layer in json.load(answer)['layers'])
    except urllib.error.HTTPError as problem:
        problem.close()
        if problem.code in (400, 404):
            return None
        raise


PIECES = [  # (its name on the screen, about how much arrives, is it here, get it)
    ('the reel reader', .02 * GB, lambda: (HIKIDASHI / 'app').is_dir(), get_hikidashi),
    ('the speech tools', (3.6 if NVIDIA else .5) * GB,
     lambda: WORKER_PYTHON.is_file() and all((PACKAGES / p).is_dir() for p in ('faster_whisper', 'yt_dlp')), get_packages),
    ('the video tool', .12 * GB, lambda: bool(shutil.which('ffmpeg') and shutil.which('ffprobe')), get_ffmpeg),
    ('Ollama, which runs the AI', 1.8 * GB, lambda: bool(shutil.which('ollama')), get_ollama),
    ('the AI that listens', (3.1 if NVIDIA else .5) * GB,
     lambda: any((DATA / 'models').glob('models--*whisper*/snapshots/*/model.bin')), get_ears),
    ('the AI that hears Urdu', .9 * GB, lambda: (understand.URDU / 'model.bin').is_file(), get_urdu),
    ('the AI that reads and writes', 6.1 * GB, has_eyes, get_eyes),
]


def pieces():
    """The ones the chosen AI needs. An online AI needs no Ollama, but the listening still happens here."""
    out = [p for p in PIECES if not (understand.is_online() and p[3] in (get_ollama, get_eyes))]
    size = understand.which.get('size')
    return [(name, size, here, get) if size and get is get_eyes else (name, usual, here, get) for name, usual, here, get in out]


def still_needed():
    """About how many bytes are still to come. 0 when everything is here."""
    return round(sum(size for _, size, here, _ in pieces() if not here()))


def get_all(library):
    needed = still_needed()
    HOME.mkdir(parents=True, exist_ok=True)
    if needed and shutil.disk_usage(HOME).free < needed * 1.3 + SPARE:  # some of it is unpacked, and takes room twice
        raise MissingTool(f'There is not enough room on this PC. The AI needs about {round((needed * 1.3 + SPARE) / GB)} GB free.')
    every = pieces()
    here = [piece[2]() for piece in every]
    # When every piece seems to be here and it still does not work, each one looks after itself again.
    todo = [p for p, there in zip(every, here) if not there or p[3] is get_packages or p[3] is get_ears and all(here)]
    whole = sum(p[1] for p in todo)
    before, said = 0, 0
    for name, size, _, get in todo:
        def tell(arrived, start=before, size=size, name=name):
            nonlocal said
            if arrived and time.time() - said < 1:
                return
            said = time.time()
            library.put('doing', {'step': 'getting', 'what': name, 'part': (start + min(arrived, size)) / whole, 'at': said})
        tell(0)
        get(tell)
        before += size
    if understand.which.get('kind') == 'own' and not understand.sees(understand.model()):
        raise MissingTool(f'{understand.model()} cannot look at pictures. Choose another AI in Settings.')


def main():
    from engine.worker import stop_when_input_closes, take_lock
    stop_when_input_closes(grace=0)
    if not take_lock():
        return
    library = Library()
    library.put('ai', False)
    understand.use(library.get('which'))
    try:
        get_all(library)
        library.put('ai', True)
        library.put('problem', None)
    except MissingTool as problem:
        library.put('problem', str(problem))
    except OSError as problem:  # no internet is one of these too
        traceback.print_exc()
        full = problem.errno == 28 or getattr(problem, 'winerror', None) == 112
        library.put('problem', 'The disk is full. Make some room, then press Try again.' if full
                    else 'The download stopped. Check the internet, then press Try again. It carries on where it was.')
    except Exception:
        library.put('problem', 'Getting the AI went wrong. Press Try again.')
        raise
    finally:
        understand.close()
        library.close()


if __name__ == '__main__':
    main()
