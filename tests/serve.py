"""The laptop app in a normal browser, on a library of its own, for testing.

    python tests/serve.py 5179 [folder for the test library]
"""
import importlib.machinery
import importlib.util
import os
import sys
import tempfile
from functools import partial
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if __name__ == '__main__' and len(sys.argv) > 2:
    os.environ['MAACHIS_DATA'] = sys.argv[2]
os.environ.setdefault('MAACHIS_DATA', tempfile.mkdtemp(prefix='maachis-test-'))


def load_app():
    loader = importlib.machinery.SourceFileLoader('maachis', str(ROOT / 'laptop-app' / 'maachis.pyw'))
    app = importlib.util.module_from_spec(importlib.util.spec_from_loader('maachis', loader))
    loader.exec_module(app)
    return app


def server(app, api, port=0):
    return app.Server(('127.0.0.1', port), partial(app.Handler, directory=str(ROOT / 'laptop-app' / 'web'), api=api))


if __name__ == '__main__':
    app = load_app()
    api = app.Api()
    try:
        server(app, api, int(sys.argv[1])).serve_forever()
    finally:
        api.pause()
