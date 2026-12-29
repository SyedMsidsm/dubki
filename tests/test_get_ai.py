"""Getting the AI: downloads that stop halfway, damaged files, and carrying on. Nothing leaves this PC."""
import hashlib
import http.server
import os
import sys
import tempfile
import threading
import unittest
import zipfile
from pathlib import Path
from unittest import mock

os.environ.setdefault('MAACHIS_DATA', tempfile.mkdtemp(prefix='maachis-test-'))
sys.path[:0] = [str(Path(__file__).resolve().parent.parent)]

from engine import get_ai, library  # noqa: E402

BODY = os.urandom(3 << 20)


class Shop(http.server.BaseHTTPRequestHandler):
    """Hands out BODY. The first time it hangs up halfway."""
    asked = []

    def do_GET(self):
        start = int((self.headers.get('Range') or 'bytes=0-')[6:-1])
        self.asked.append(start)
        if start >= len(BODY):
            return self.send_error(416)
        self.send_response(206 if start else 200)
        self.send_header('Content-Length', str(len(BODY) - start))
        self.end_headers()
        self.wfile.write(BODY[start:len(BODY) // 2] if len(self.asked) == 1 else BODY[start:])

    def log_message(self, *args):
        pass


class Getting(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.library = library.Library(self.folder / 'test.db')
        self.addCleanup(self.library.close)

    def test_a_download_carries_on_and_is_checked(self):
        Shop.asked.clear()
        shop = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Shop)
        threading.Thread(target=shop.serve_forever, daemon=True).start()
        self.addCleanup(shop.server_close)
        self.addCleanup(shop.shutdown)
        url, to, told = f'http://127.0.0.1:{shop.server_port}/x', self.folder / 'x.zip', []
        good = hashlib.sha256(BODY).hexdigest()
        with self.assertRaises(OSError):
            get_ai.download(url, to, told.append, good)
        self.assertFalse(to.exists())
        get_ai.download(url, to, told.append, good)
        self.assertEqual(to.read_bytes(), BODY)
        self.assertEqual((Shop.asked, told[-1]), ([0, len(BODY) // 2], len(BODY)))
        with self.assertRaisesRegex(library.MissingTool, 'damaged'):
            get_ai.download(url, self.folder / 'y.zip', told.append, '0' * 64)
        self.assertEqual([f.name for f in self.folder.glob('y*')], [])

    def test_a_zip_cannot_write_outside_its_folder(self):
        archive = self.folder / 'a.zip'
        with zipfile.ZipFile(archive, 'w') as z:
            z.writestr('top/app/one.py', 'x')
            z.writestr('top/../../evil.py', 'x')
        get_ai.unpack(archive, self.folder / 'in' / 'here', lambda name: name.partition('/')[2])
        self.assertTrue((self.folder / 'in' / 'here' / 'app' / 'one.py').is_file())
        self.assertEqual([p.parent.name for p in self.folder.rglob('evil.py')], ['here'])

    def test_only_what_is_missing_is_fetched(self):
        got = []

        def piece(name, size, here):
            def get(tell):
                tell(size / 2)
                got.append(name)
            return name, size, lambda: here, get
        pieces = [piece('one', 100, True), piece('two', 300, False), piece('three', 100, False)]
        with mock.patch.object(get_ai, 'PIECES', pieces):
            self.assertEqual(get_ai.still_needed(), 400)
            get_ai.get_all(self.library)
            self.assertEqual(got, ['two', 'three'])
            self.assertEqual(self.library.get('doing')['what'], 'three')
            with mock.patch.object(get_ai.shutil, 'disk_usage', return_value=mock.Mock(free=10)), self.assertRaisesRegex(library.MissingTool, 'room'):
                get_ai.get_all(self.library)


if __name__ == '__main__':
    unittest.main()
