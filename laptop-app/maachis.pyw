"""Dubki on this laptop: opens the app in its own window.

It serves the `web` folder and your library to this laptop only (127.0.0.1), opens it in
an Edge or Chrome window without tabs or an address bar, and stops when that window closes.

The app was called Maachis at first. That name stays inside (this file, the library file, the
settings), so nothing anyone already has stops working.
"""
import ctypes
import json
import os
import subprocess
import sys
import threading
import traceback
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from engine.api import Api, Refused  # noqa: E402
from engine.library import HOME, INSTALLED  # noqa: E402

PORT = 47321  # always the same, because the choice of colours is saved per address
ADDRESS = f'http://127.0.0.1:{PORT}/'


class Handler(SimpleHTTPRequestHandler):
    # Said out loud, because Windows can have the wrong type for .js files.
    extensions_map = {
        '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
        '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '': 'application/octet-stream',
    }

    def __init__(self, *args, api, **kwargs):
        self.api = api
        super().__init__(*args, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('X-App', 'maachis')
        super().end_headers()

    def send_head(self):
        # Other websites must not reach this server under a name of their own.
        if self.headers.get('Host') != f'127.0.0.1:{self.server.server_port}':
            self.send_error(403)
            return None
        return super().send_head()

    def do_GET(self):
        if self.path.startswith('/api/'):
            self.answer({'library': lambda ask: self.api.library_since(int(ask.get('since', ['0'])[0])),
                         'status': lambda ask: self.api.status(),
                         'export': lambda ask: self.api.library.export(),
                         'ai': lambda ask: self.api.which_ai(), 'models': lambda ask: self.api.models()})
        else:
            super().do_GET()

    def do_POST(self):
        self.answer({'import': lambda ask: self.api.take(self.headers.get('X-Kind'), self.rfile, self.length()),
                     'start': lambda ask: self.api.start(), 'stop': lambda ask: self.api.stop(),
                     'retry': lambda ask: self.api.retry(), 'rest': lambda ask: self.api.rest(),
                     'ai': lambda ask: self.api.choose(**self.told('kind', 'model', 'address', 'key')),
                     'rename': lambda ask: self.api.rename(**self.told('box', 'name')),
                     'open': lambda ask: self.api.open(**self.told('code'))})

    def length(self):
        return int(self.headers.get('Content-Length') or 0)

    def told(self, *keys):
        said = json.loads(self.rfile.read(min(self.length(), 10_000)))
        if not isinstance(said, dict):
            raise ValueError
        return {k: said[k] for k in keys}

    def answer(self, can):
        # A web page elsewhere cannot send X-App here: the browser asks first, and we never say yes.
        if self.headers.get('Host') != f'127.0.0.1:{self.server.server_port}' or self.headers.get('X-App') != 'maachis':
            return self.send_error(403)
        url = urlsplit(self.path)
        do = can.get(url.path.removeprefix('/api/'))
        if not do:
            return self.send_error(404)
        try:
            code, body = 200, do(parse_qs(url.query)) or {}
        except Refused as problem:
            code, body = 409, {'problem': str(problem)}
        except (ValueError, KeyError):
            code, body = 400, {'problem': 'Dubki did not understand that.'}
        except Exception:
            traceback.print_exc(file=sys.stderr or open(os.devnull, 'w'))
            code, body = 500, {'problem': 'Something went wrong. Close Dubki, open it again and try once more.'}
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.close_connection = True  # an upload refused halfway leaves bytes nobody will read
        self.end_headers()
        self.wfile.write(data)

    def list_directory(self, path):
        self.send_error(404)

    def log_message(self, *args):
        pass  # there is no console to write to


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # on Windows, reuse would let two servers share the port


def say(text):
    ctypes.windll.user32.MessageBoxW(None, text, 'Dubki', 0x30)


def find_browser():
    for root in ('ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'):
        for app in (r'Microsoft\Edge\Application\msedge.exe', r'Google\Chrome\Application\chrome.exe'):
            path = Path(os.environ.get(root, ''), app)
            if path.is_file():
                return path


def already_running():
    try:
        with urllib.request.urlopen(ADDRESS, timeout=2) as page:
            return page.headers.get('X-App') == 'maachis'
    except OSError:
        return False


def main():
    browser = find_browser()
    if not browser:
        return say('Dubki needs Microsoft Edge or Google Chrome.')
    api = None
    try:
        server = Server(('127.0.0.1', PORT), None)
        api = Api()
        server.RequestHandlerClass = partial(Handler, directory=str(HERE / 'web'), api=api)
    except OSError:
        if not already_running():
            return say(f'Another program is using port {PORT}, so Dubki cannot start.')
        server = None  # Dubki is open already: just show another window
    if server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
    # Its own profile keeps it apart from your normal browser. Waits until the window closes.
    subprocess.run([
        browser, f'--app={ADDRESS}', f'--user-data-dir={(HOME if INSTALLED else HERE) / "window-data"}',
        '--window-size=1280,820', '--no-first-run', '--no-default-browser-check',
        '--disable-background-mode', '--disable-features=msEdgeStartupBoost',
    ])
    if server:
        server.shutdown()
        api.pause()  # the reading stops with the window, and carries on next time


if __name__ == '__main__':
    sys.exit(main())
