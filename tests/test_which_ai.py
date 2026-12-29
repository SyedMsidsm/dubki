"""Choosing the AI: a made-up online company on this PC, the key, and stopping before it costs much."""
import http.server
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

os.environ.setdefault('MAACHIS_DATA', tempfile.mkdtemp(prefix='maachis-test-'))
sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent)]

from engine import api as api_module, get_ai, library, online, understand  # noqa: E402
from test_app import Window  # noqa: E402
from test_engine import CARD, Folder, Working, saved  # noqa: E402

KEY = 'made-up-key-1234'


class Company(http.server.BaseHTTPRequestHandler):
    """Answers in OpenAI's format. `says` holds codes to answer with first."""
    says, asked, sees = [], [], True

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.asked.append((self.path, self.headers.get('Authorization'), body))
        code, why = self.says.pop(0) if self.says else (200, '')
        lines = 'lines' in body['response_format']['json_schema']['schema']['properties']
        words = {'lines': ['3 KNOTS EVERY', 'CAMPER NEEDS'] if self.sees else []} if lines else {**CARD, 'find_english': ['knot'], 'find_urdu': []}
        answer = {'choices': [{'message': {'content': json.dumps(words)}}], 'usage': {'total_tokens': 100}}
        data = json.dumps({'error': {'code': why, 'message': f'wrong: {KEY}'}} if code >= 300 else answer).encode()
        self.send_response(code)
        if 300 <= code < 400:
            self.send_header('Location', f'http://127.0.0.1:{self.server.server_port}/elsewhere')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


def open_company(test):
    Company.says, Company.asked, Company.sees = [], [], True
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Company)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    test.addCleanup(server.server_close)
    test.addCleanup(server.shutdown)
    test.addCleanup(understand.use, None)
    test.enterContext(mock.patch.object(online, 'NAME', f'Dubki test {os.getpid()} {time.time()}'))
    test.addCleanup(online.forget_key)
    return f'http://127.0.0.1:{server.server_port}/v1'


class Asking(unittest.TestCase):
    def ask(self, address, **more):
        return online.ask([{'role': 'user', 'content': 'x', 'images': ['eA==']}],
                          {'type': 'object', 'required': ['lines'], 'properties': {'lines': {'type': 'array', 'maxItems': 3, 'items': {'type': 'string', 'pattern': 'x'}}}},
                          address, 'm', KEY, **more)

    def test_addresses(self):
        for given, used in (('api.openai.com', 'https://api.openai.com/v1'), (' https://openrouter.ai/api/v1/ ', 'https://openrouter.ai/api/v1'),
                            ('https://a.example/v1/chat/completions', 'https://a.example/v1'), ('http://localhost:1234/v1', 'http://localhost:1234/v1')):
            self.assertEqual(online.clean(given), used)
        for bad in ('', 'http://api.openai.com/v1', 'ftp://a.example', 'https://me:pw@a.example', 'https://a.example/?k=1', 'https://a.example:x', 'file:///c:/x', 'nonsense'):
            with self.assertRaises(ValueError, msg=bad):
                online.clean(bad)

    def test_the_question_is_in_their_format(self):
        address = open_company(self)
        self.assertIn('KNOTS', self.ask(address))
        path, key, body = Company.asked[0]
        self.assertEqual((path, key), ('/v1/chat/completions', f'Bearer {KEY}'))
        self.assertEqual(body['messages'][0]['content'][1]['image_url']['url'], 'data:image/jpeg;base64,eA==')
        self.assertEqual(body['response_format']['json_schema']['schema'], {
            'type': 'object', 'required': ['lines'], 'additionalProperties': False, 'properties': {'lines': {'type': 'array', 'items': {'type': 'string'}}}})
        self.assertNotIn('provider', body)

    def test_problems_are_plain_and_never_show_the_key(self):
        address = open_company(self)
        for code, why, kind, words in ((401, '', library.MissingTool, 'did not accept the key'), (402, '', library.MissingTool, 'no credit'),
                                       (429, 'insufficient_quota', library.MissingTool, 'no credit'), (404, '', library.MissingTool, 'does not know'),
                                       (400, '', library.Trouble, 'see pictures'), (500, '', library.Trouble, '500'), (429, '', library.Trouble, 'too often')):
            Company.says = [(code, why)]
            with self.assertRaisesRegex(kind, words) as caught:
                self.ask(address, waits=())
            self.assertNotIn(KEY, str(caught.exception))
        with self.assertRaisesRegex(library.Trouble, 'did not answer'):
            self.ask('http://127.0.0.1:9/v1')

    def test_asked_too_often_waits_and_a_new_address_never_gets_the_key(self):
        address = open_company(self)
        Company.says = [(429, ''), (429, '')]
        self.assertIn('KNOTS', self.ask(address, waits=(0, 0)))
        Company.says, Company.asked[:] = [(302, '')], []
        with self.assertRaises(library.MissingTool):
            self.ask(address)
        self.assertEqual([a[0] for a in Company.asked], ['/v1/chat/completions'])

    @unittest.skipUnless(os.name == 'nt', 'the key is kept by Windows')
    def test_the_key_belongs_to_one_address(self):
        open_company(self)
        online.save_key('https://a.example/v1', KEY)
        self.assertEqual(online.read_key('https://a.example/v1'), KEY)
        self.assertIsNone(online.read_key('https://b.example/v1'))
        online.forget_key()
        self.assertIsNone(online.read_key('https://a.example/v1'))


class Paying(Folder):
    work = Working.work

    def test_it_asks_after_the_first_cards_and_never_pays_for_captions(self):
        self.library.add([saved(f'r{n}', n + 1) for n in range(6)])
        self.library.put('trial', 3)
        self.work(lambda code: None, paying=True, delay=.05)
        self.assertEqual(self.asked, ['r0', 'r1', 'r2'])
        self.assertEqual(self.ai.seen, [(c, True) for c in self.asked])
        self.assertEqual((self.library.get('trial'), self.library.get('spent')['cards'], self.library.get('doing')['step']), (0, 3, 'stopped'))
        self.library.put('trial', None)
        self.work(lambda code: None, paying=True)
        self.assertEqual((self.asked, self.library.get('spent')['cards']), (['r3', 'r4', 'r5'], 6))

    def test_a_reel_that_will_not_open_is_paid_for_once(self):
        self.library.add([saved('a', 1)])
        self.work(lambda code: {'ok': False, 'reason': 'login required', 'images': ['cover.jpg']}, paying=True)
        self.assertEqual((len(self.asked), len(self.ai.seen)), (library.MOST_TRIES, 1))


class Choosing(Window):
    def choose(self, kind, model='', address='', key=''):
        return self.ask('/api/ai', {'kind': kind, 'model': model, 'address': address, 'key': key})

    def test_an_online_ai_from_start_to_finish(self):
        address = open_company(self)
        code, now = self.choose('online', 'big-one', address, KEY)
        self.assertEqual((code, now), (200, {'kind': 'online', 'model': 'big-one', 'address': address, 'key': True}))
        self.assertEqual((self.library.get('trial'), understand.is_online()), (api_module.TRIAL, True))
        self.assertNotIn(KEY.encode(), b''.join(f.read_bytes() for f in self.folder.glob('app.db*')))
        self.assertNotIn(KEY, json.dumps([self.ask(f'/api/{p}')[1] for p in ('ai', 'status', 'export')]))
        self.assertNotIn(get_ai.get_eyes, [p[3] for p in get_ai.pieces()])
        self.assertEqual(self.choose('online', 'big-one', address)[0], 200)  # the saved key is used again
        self.library.put('trial', 0)
        with mock.patch.object(api_module.subprocess, 'Popen') as started:
            self.ask('/api/start', '')
            self.ask('/api/retry', '')
            started.assert_not_called()
            self.assertTrue(self.ask('/api/status')[1]['ask'])
            started.return_value.poll.return_value = 0
            self.ask('/api/rest', '')
            started.assert_called_once()
        self.library.put('on', False)
        self.assertEqual(self.choose('ours')[1]['kind'], 'ours')
        self.assertEqual((online.read_key(address), self.library.get('trial'), understand.model()), (None, None, understand.MODEL))

    def test_a_bad_choice_changes_nothing(self):
        address = open_company(self)
        self.assertRegex(self.choose('online', 'm', 'http://a.example', KEY)[1]['problem'], 'https')
        self.assertRegex(self.choose('online', 'm', 'https://a.example')[1]['problem'], 'key')
        self.assertRegex(self.choose('online', '', address, KEY)[1]['problem'], 'name of the model')
        Company.says = [(401, '')]
        self.assertRegex(self.choose('online', 'm', address, KEY)[1]['problem'], 'did not accept')
        Company.sees = False
        self.assertRegex(self.choose('online', 'm', address, KEY)[1]['problem'], 'could not read')
        self.assertRegex(self.choose('own', 'gpt-oss:120b-cloud')[1]['problem'], 'not on this PC')
        self.assertEqual((self.ask('/api/ai')[1]['kind'], self.library.get('which'), online.read_key(address)), ('ours', None, None))

    def test_a_model_of_your_own(self):
        self.addCleanup(understand.use, None)
        with mock.patch.object(understand, 'installed', lambda: ['here:7b']), mock.patch.object(understand, 'try_out') as tried, \
                mock.patch.object(understand, 'free_the_card'), mock.patch.object(get_ai, 'look_up', lambda name: 2_000 if 'new' in name else None):
            self.assertEqual(self.ask('/api/models')[1], {'models': ['here:7b']})
            self.assertEqual(self.choose('own', 'here:7b')[1]['model'], 'here:7b')
            tried.assert_called_once()
            self.assertRegex(self.choose('own', 'nothing')[1]['problem'], 'no model')
            self.assertEqual(understand.model(), 'here:7b')
            self.choose('own', 'new')
        self.assertEqual((understand.model(), [p[1] for p in get_ai.pieces() if p[3] is get_ai.get_eyes]), ('new:latest', [2_000]))


del Window, Working  # their own tests run in their own files

if __name__ == '__main__':
    unittest.main()
