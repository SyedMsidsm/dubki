"""The laptop app over real HTTP, with a stand-in for the reading step."""
import http.client
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import webbrowser
from pathlib import Path
from unittest import mock

os.environ.setdefault('MAACHIS_DATA', tempfile.mkdtemp(prefix='maachis-test-'))
sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent)]

import made_up_export as made_up  # noqa: E402
import serve  # noqa: E402
from engine import api as api_module, library  # noqa: E402

app = serve.load_app()


class Window(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.library = library.Library(self.folder / 'app.db')
        self.addCleanup(self.library.close)
        self.api = api_module.Api(self.library)
        self.server = serve.server(app, self.api)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def ask(self, path, body=None, method=None, **headers):
        headers = {'Host': f'127.0.0.1:{self.server.server_port}', 'X-App': 'maachis',
                   **{k.replace('_', '-'): v for k, v in headers.items() if v is not None}}
        link = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=60)
        if isinstance(body, dict):
            body = json.dumps(body)
        link.request(method or ('GET' if body is None else 'POST'), path, body, headers)
        answer = link.getresponse()
        data = answer.read()
        link.close()
        return answer.status, json.loads(data) if 'json' in (answer.headers['Content-Type'] or '') and data[:1] == b'{' else data

    def fill(self, count=8):
        path = made_up.write(self.folder / 'export.zip', made_up.records(count))
        return self.ask('/api/import', made_up.read(path), X_Kind='reels')


class Doors(Window):
    def test_other_websites_are_turned_away(self):
        for path in ('/', '/api/library', '/api/export'):
            self.assertEqual(self.ask(path, Host='evil.example')[0], 403, path)
        self.assertEqual(self.ask('/api/library', X_App='')[0], 403)
        self.assertEqual(self.ask('/api/start', '', X_App='')[0], 403)
        self.assertEqual(self.ask('/api/start', '', Host='evil.example')[0], 403)
        self.assertEqual(self.ask('/', method='OPTIONS')[0], 501)

    def test_only_the_web_folder_is_served(self):
        self.assertEqual(self.ask('/')[0], 200)
        for path in ('/../maachis.pyw', '/%2e%2e/maachis.pyw', '/..%5cmaachis.pyw', '/logo/', '/api/nothing', '/../../data/maachis.db'):
            self.assertIn(self.ask(path)[0], (301, 404), path)

    def test_nonsense_is_refused(self):
        for path, body in (('/api/rename', 'not json'), ('/api/rename', '[]'), ('/api/rename', {'box': 'food'}), ('/api/open', '{}')):
            self.assertEqual(self.ask(path, body)[0], 400, body)
        self.assertEqual(self.ask('/api/import', b'', X_Kind='reels')[0], 409)
        for body in ('hello', '[]', '{}', '{"reels": 5}', '{"reels": [null]}', '{"reels": [{}]}'):
            self.assertEqual(self.ask('/api/import', body, X_Kind='reels')[0], 400, body)
        self.assertEqual(self.ask('/api/import', {'reels': [{'id': '../../x'}]}, X_Kind='reels')[0], 409)


class Using(Window):
    def test_import_search_words_rename_and_phone_file(self):
        code, said = self.fill()
        self.assertEqual((code, said['new']), (200, 8))
        code, got = self.ask('/api/library?since=0')
        self.assertEqual((len(got['reels']), got['names']), (8, {'unsorted': 'Not sorted yet'}))
        self.library.save_card('Made_up0001', {'title': 'Dhaba daal', 'what': 'A', 'why': 'B', 'said': 'دال', 'find': 'x', 'box': 'Food', 'screen': ''}, 'full', 'speech')
        newer = self.ask(f"/api/library?since={got['rev']}")[1]
        self.assertEqual([r['id'] for r in newer['reels']], ['Made_up0001'])
        self.assertEqual(self.ask('/api/rename', {'box': 'food', 'name': ' '})[0], 409)
        self.assertEqual(self.ask('/api/rename', {'box': 'food', 'name': 'کھانا'})[0], 200)
        phone = self.ask('/api/export')[1]
        self.assertEqual((phone['app'], phone['names']['food'], len(phone['reels'])), ('maachis', 'کھانا', 8))
        self.assertIn('گھر کی دال', next(r for r in phone['reels'] if r['id'] == 'Made_up0001')['text'])

    def test_an_unpacked_folder(self):
        for name, data in (('saved_posts.json', json.dumps(made_up.records(3))), ('photo.jpg', 'x')):
            (self.folder / name).write_text(data)
        found = made_up.read(self.folder / 'photo.jpg', self.folder / 'saved_posts.json')
        self.assertEqual(self.ask('/api/import', found, X_Kind='reels')[1]['new'], 3)

    def test_pasted_links(self):
        link = 'https://www.instagram.com/reel/Made_up0042/ یہ دیکھو'
        self.assertEqual(self.ask('/api/import', link.encode(), X_Kind='links')[1]['new'], 1)
        self.assertEqual(self.ask('/api/import', b'hello', X_Kind='links')[0], 409)

    def test_only_instagram_is_ever_opened(self):
        self.fill()
        with mock.patch.object(webbrowser, 'open') as opened:
            self.assertEqual(self.ask('/api/open', {'code': 'Made_up0002'})[0], 200)
            self.assertEqual(self.ask('/api/open', {'code': 'https://evil.example'})[0], 409)
        opened.assert_called_once_with('https://www.instagram.com/reel/Made_up0002/')

    def test_start_stop_and_problems(self):
        self.fill()
        fake = self.folder / 'worker.py'
        fake.write_text('import sys; sys.stdin.read()')
        real = api_module.subprocess.Popen

        def popen(command, **more):
            return real([sys.executable, str(fake)], **{**more, 'cwd': None})
        with mock.patch.object(self.api, 'needed', lambda: 0), mock.patch.object(api_module.subprocess, 'Popen', popen):
            self.ask('/api/start', '')
            status = self.ask('/api/status')[1]
            self.assertTrue(status['running'])
            self.assertGreater(status['left'], 0)
            self.ask('/api/stop', '')
            self.api.worker.wait(10)
            self.assertFalse(self.ask('/api/status')[1]['running'])
            # Closing the window ends the reading, and remembers to carry on.
            self.ask('/api/start', '')
            self.api.pause()
            self.api.worker.wait(10)
            self.assertTrue(self.library.get('on'))

    def test_without_the_ai_it_gets_that_first(self):
        self.fill()
        ran, real = [], subprocess.Popen

        def popen(command, **more):
            ran.append(command[-1])
            return real([sys.executable, '-c', 'import sys; sys.stdin.read()'], **{**more, 'cwd': None})
        with mock.patch.object(self.api, 'needed', lambda: 12 * 10 ** 9), mock.patch.object(api_module.subprocess, 'Popen', popen):
            self.assertEqual(self.ask('/api/status')[1]['needed'], 12 * 10 ** 9)
            self.assertEqual(self.ask('/api/start', '')[0], 200)
            self.assertEqual(self.ask('/api/status')[1]['doing']['step'], 'getting')
            self.ask('/api/stop', '')
            self.api.worker.wait(10)
        self.assertEqual(ran, ['engine.get_ai'])
        with mock.patch.object(api_module.get_ai, 'still_needed', lambda: 5):
            for ready, needed in ((None, 5), (False, 5), (True, 0)):
                self.library.put('ai', ready)
                self.assertEqual(self.api.needed(), needed)
        with mock.patch.object(api_module.get_ai, 'still_needed', lambda: 0):
            self.library.put('ai', False)
            self.assertEqual(self.api.needed(), 1)  # a broken piece looks as if it were here

    def test_a_thousand_reels_arrive_quickly(self):
        self.fill(1000)
        start = time.perf_counter()
        self.assertEqual(len(self.ask('/api/library?since=0')[1]['reels']), 1000)
        self.assertLess(time.perf_counter() - start, 1)


if __name__ == '__main__':
    unittest.main()
