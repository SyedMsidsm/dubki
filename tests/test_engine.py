"""python -m unittest discover tests      (needs Node)"""
import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
import zipfile
from pathlib import Path
from unittest import mock

os.environ.setdefault('MAACHIS_DATA', tempfile.mkdtemp(prefix='maachis-test-'))
sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent)]

import made_up_export as made_up  # noqa: E402
from engine import library, understand, worker  # noqa: E402
from engine.library import WORKER_PYTHON  # noqa: E402

CARD = {'title': 'Garlic pasta', 'what': 'A recipe', 'why': 'Dinner', 'said': '', 'find': 'noodles', 'box': 'Food', 'screen': 'GARLIC'}


def saved(code, when, caption='Some words', **more):
    return {'shortcode': code, 'permalink': f'https://www.instagram.com/reel/{code}/', 'author': 'someone',
            'saved_at': when, 'caption': caption, 'hashtags': None, **more}


def bring_in(shelf, path):
    """An export goes through the reader both apps share, then into the library."""
    found = made_up.read(path)
    if 'problem' in found:
        raise library.BadExport(found['problem'])
    return library.add_saves(shelf, found)


class Folder(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.library = library.Library(self.folder / 'test.db')
        self.addCleanup(self.library.close)


class Import(Folder):
    def test_real_shape_in_three_languages(self):
        path = made_up.write(self.folder / 'export.zip', made_up.records(8), {'Cooking': made_up.records(2)})
        first = bring_in(self.library, path)
        cards = {c['id']: c for c in self.library.cards()}
        self.assertGreaterEqual(first['new'], 8)
        self.assertIn('🍝', cards['Made_up0000']['text'])
        self.assertIn('گھر کی دال', cards['Made_up0001']['title'])
        self.assertIn('لبنة', cards['Made_up0002']['text'])
        self.assertEqual(cards['Made_up0000']['by'], '@examplecook')
        self.assertEqual(cards['Made_up0000']['saved'], '3 May 2024')
        self.assertEqual(cards['Made_up0007']['title'], 'Reel by @examplemaker')
        # Again: nothing new, and nothing already written is lost.
        self.library.save_card('Made_up0000', CARD, 'full', 'hello')
        self.library.rename('food', 'Khana')
        self.assertEqual(bring_in(self.library, path)['new'], 0)
        again = {c['id']: c for c in self.library.cards()}
        self.assertEqual(again['Made_up0000']['title'], 'Garlic pasta')
        self.assertEqual(self.library.names()['food'], 'Khana')

    def test_collection_only_and_photo_posts(self):
        extra = made_up.record('Only_in_box', 5, 'A photo', 'someone', [], kind='p')
        path = made_up.write(self.folder / 'export.zip', made_up.records(1), {'Box': [extra, made_up.records(1)[0]]})
        bring_in(self.library, path)
        urls = [c['url'] for c in self.library.cards()]
        self.assertIn('https://www.instagram.com/p/Only_in_box/', urls)
        self.assertEqual(len(urls), len(set(urls)))

    def test_odd_letters_in_a_caption(self):
        odd = 'one\u2028two\u0085three\x0bfour'
        path = made_up.write(self.folder / 'export.zip', [made_up.record('Odd', 5, odd, 'someone', []), *made_up.records(3)])
        self.assertEqual(bring_in(self.library, path)['new'], 4)
        self.assertIn('two', {c['id']: c for c in self.library.cards()}['Odd']['text'])

    def test_pasted_links(self):
        chat = '''[1:02 am] Me: https://www.instagram.com/reel/Made_up0001/?igsh=abc== \u06af\u06be\u0631
            instagram.com/some.one/reel/Made_up0002, https://www.instagram.com/p/Made_up0003/ https://www.instagram.com/reels/Made_up0001/
            https://www.instagram.com/reels/audio/123456789012/ https://www.instagram.com/share/reel/BAhidden123 https://evil.example/reel/Made_up0009/'''
        self.assertEqual(library.add_links(self.library, chat), {'found': 3, 'new': 3, 'unread': 1})
        self.assertEqual({c['url'] for c in self.library.cards()}, {f'https://www.instagram.com/{x}/' for x in ('reel/Made_up0001', 'reel/Made_up0002', 'p/Made_up0003')})
        # The export comes later: no doubles, and the gaps are filled.
        path = made_up.write(self.folder / 'export.zip', made_up.records(8))
        self.assertEqual(bring_in(self.library, path)['new'], 5)
        card = {c['id']: c for c in self.library.cards()}['Made_up0001']
        self.assertEqual((card['by'], card['saved']), ('@examplekitchen', '3 May 2024'))
        for text, words in (('hello', 'no reel links'), ('https://www.instagram.com/share/reel/BAhidden123', 'share')):
            with self.assertRaisesRegex(library.BadExport, words):
                library.add_links(self.library, text)

    def test_a_damaged_list_of_collections(self):
        path = made_up.write(self.folder / 'export.zip', made_up.records(2))
        with zipfile.ZipFile(path, 'a') as z:
            z.writestr(made_up.FOLDER + 'saved_collections.json', '[{"cut off')
        with self.assertRaisesRegex(library.BadExport, 'damaged'):
            bring_in(self.library, path)

    def test_bad_files_get_plain_messages(self):
        def zip_of(name, data):
            with zipfile.ZipFile(self.folder / 'x.zip', 'w') as z:
                z.writestr(name, data)
            return self.folder / 'x.zip'
        text = self.folder / 'notes.txt'
        text.write_text('hello')
        damaged = self.folder / 'damaged.zip'
        whole = made_up.write(self.folder / 'whole.zip', made_up.records(200)).read_bytes()
        damaged.write_bytes(whole[:300] + b'\0' * 400 + whole[700:])
        half = self.folder / 'half.zip'
        half.write_bytes(whole[:len(whole) // 2])
        for path, message in (
            (text, 'not a zip'), (half, 'not a zip'), (damaged, 'damaged'),
            (lambda: zip_of('saved/saved_posts.html', '<html>'), 'HTML'),
            (lambda: zip_of('messages/inbox.json', '[]'), 'no saved reels'),
            (lambda: zip_of('saved/saved_posts.json', '[{"cut off'), 'damaged'),
            (lambda: zip_of('saved/saved_posts.json', '[]'), 'no saved reels'),
        ):
            with self.subTest(message), self.assertRaisesRegex(library.BadExport, message):
                bring_in(self.library, path() if callable(path) else path)
        self.assertEqual(self.library.counts()['total'], 0)


class Boxes(Folder):
    def test_a_box_is_reused_renamed_and_capped(self):
        self.assertEqual(self.library.box_for('food'), 'food')
        self.library.rename('food', 'Khana')
        self.assertEqual(self.library.box_for('FOOD'), 'food')
        self.assertEqual(self.library.box_for('khana '), 'food')
        self.assertEqual(self.library.box_for('Web Design'), 'web-design')
        self.assertEqual(self.library.names()['web-design'], 'Web Design')
        for n in range(30):
            self.library.box_for(f'Box {n}')
        self.assertLessEqual(len(self.library.names()), library.MOST_BOXES + 1)
        self.assertEqual(self.library.box_for('One more'), 'other')
        with self.assertRaises(ValueError):
            self.library.rename('food', '   ')

    def test_a_renamed_box_is_found_again(self):
        self.library.box_for('Food')
        for name in ('🍝 Khana', 'Food/Recipes', 'Khana (home)', 'اُردو کھانا', '🍝'):
            self.library.rename('food', name)
            self.assertEqual({self.library.box_for(name), self.library.box_for('Food')}, {'food'}, name)
        self.assertEqual(self.library.box_for('Food (recipes and cooking)'), 'food')
        self.assertEqual(len(self.library.names()), 1)

    def test_no_idea_goes_in_other(self):
        self.assertEqual({self.library.box_for(name) for name in ('None', 'New Box', 'Other', '', 'N/A')}, {'other'})
        self.assertEqual(self.library.names(), {'other': 'Other'})

    def test_names_that_mean_something_to_the_app(self):
        for name in ('All', 'Gone', 'Unsorted', '!!!', 'constructor'):
            self.assertNotIn(self.library.box_for(name), ('all', 'gone', 'unsorted', ''))


class FakeAI:
    NoAnswer = understand.NoAnswer

    def __init__(self):
        self.seen = []

    def listen(self, video):
        return 'spoken words'

    def frames(self, video, seconds):
        return [b'picture']

    def pictures(self, paths):
        return [b'picture'] if paths else []

    def write_card(self, reel, boxes, speech='', images=()):
        self.seen.append((reel['id'], bool(images)))
        return dict(CARD)


class Working(Folder):
    def work(self, fetch, ai=None, **more):
        self.ai, self.asked, self.stop = ai or FakeAI(), [], threading.Event()

        def got(link):
            code = link.split('/')[-2]
            self.asked.append(code)
            answer = {'ok': True, 'reason': '', 'caption': None, 'author': None, 'duration': 10, 'video': None, 'images': []}
            answer |= fetch(code) or {}
            if answer['ok'] and not answer['images']:
                answer['video'] = str(self.folder / f'{code}.mp4')
                Path(answer['video']).write_bytes(b'x')
            return answer
        worker.Worker(self.library, self.stop, got, self.ai, **{'delay': 0, 'rest': 0, 'reach': lambda: False, **more}).run()

    def cards(self):
        return {c['id']: c for c in self.library.cards()}

    def test_oldest_first_and_videos_deleted(self):
        self.library.add([saved('new', 300), saved('old', 100), saved('middle', 200), saved('undated', None)])
        self.work(lambda code: None)
        self.assertEqual(self.asked, ['old', 'middle', 'new', 'undated'])
        self.assertEqual({c['read'] for c in self.cards().values()}, {'full'})
        self.assertIn('spoken words', self.cards()['old']['text'])
        self.assertIn('GARLIC', self.cards()['old']['text'])
        self.assertEqual(list(self.folder.glob('*.mp4')), [])

    def test_a_reel_that_will_not_open_gets_a_card_from_its_caption(self):
        self.library.add([saved('shut', 100), saved('deleted', 200), saved('silent', 300, caption=None)])
        self.work(lambda code: {'ok': False, 'reason': 'deleted' if code == 'deleted' else 'login required'})
        cards = self.cards()
        self.assertEqual((cards['shut']['read'], cards['shut']['title']), ('caption', 'Garlic pasta'))
        self.assertIn('login', cards['shut']['note'])
        self.assertTrue(cards['deleted']['gone'])
        self.assertEqual(cards['silent']['title'], 'Reel by @someone')
        self.assertEqual(self.asked.count('shut'), library.MOST_TRIES)
        self.assertEqual(self.asked.count('deleted'), 1)

    def test_a_cover_without_its_video_is_tried_again(self):
        self.library.add([saved('cover', 100)])
        answers = iter([{'ok': True, 'reason': 'login required', 'video': None, 'images': [str(self.folder / 'cover.jpg')]}])
        (self.folder / 'cover.jpg').write_bytes(b'x')
        self.work(lambda code: next(answers, None))
        self.assertEqual(self.ai.seen, [('cover', True), ('cover', True)])
        self.assertEqual((self.asked, self.cards()['cover']['read']), (['cover', 'cover'], 'full'))

    def test_a_photo_post_is_read_from_its_pictures(self):
        self.library.add([saved('photo', 100)])
        self.work(lambda code: {'reason': 'photo', 'images': ['a.jpg'], 'video': ''})
        self.assertEqual((self.asked, self.cards()['photo']['read']), (['photo'], 'full'))

    def test_one_reel_that_breaks_does_not_stop_the_others(self):
        self.library.add([saved('bad', 100), saved('good', 200)])

        def fetch(code):
            if code == 'bad':
                raise RuntimeError('Hikidashi stopped')
        with contextlib.redirect_stderr(io.StringIO()):
            self.work(fetch)
        self.assertEqual(self.cards()['good']['read'], 'full')
        self.assertEqual((self.asked.count('bad'), self.cards()['bad']['note']), (library.MOST_TRIES, 'Something went wrong while reading it'))

    def test_rests_after_refusals_in_a_row(self):
        self.library.add([saved(f'r{n}', n + 1) for n in range(6)])
        steps = []
        put = self.library.put
        self.library.put = lambda key, value: (steps.append(value['step']) if key == 'doing' else None, put(key, value),
                                               self.stop.set() if value and 'resting' in steps else None)
        self.work(lambda code: {'ok': False, 'reason': 'login required'}, rest=60)
        self.assertEqual(len(self.asked), worker.REFUSALS)
        self.assertEqual(steps[-1], 'stopped')

    def test_no_internet_is_not_the_reels_fault(self):
        self.library.add([saved('a', 1), saved('b', 2)])
        answers = iter(['ERROR: getaddrinfo failed'])
        self.work(lambda code: {'ok': False, 'reason': r} if (r := next(answers, None)) else None)
        self.assertEqual(self.asked, ['a', 'a', 'b'])
        self.assertEqual({c['read'] for c in self.cards().values()}, {'full'})

    def test_stopping_halfway_loses_only_the_reel_in_hand(self):
        self.library.add([saved('a', 1), saved('b', 2), saved('c', 3)])
        self.work(lambda code: self.stop.set() if code == 'b' else None)
        self.assertEqual(self.library.reel('a')['step'], 'done')
        self.assertEqual(self.library.reel('b')['step'], 'new')
        self.assertEqual(self.library.next_to_open()['id'], 'b')
        self.assertEqual(list(self.folder.glob('*.mp4')), [])

    def test_the_wait_is_used_for_captions(self):
        self.library.add([saved('a', 1), saved('b', 2)])
        ai = FakeAI()
        self.work(lambda code: None, ai, delay=0.3)
        self.assertEqual(ai.seen, [('a', True), ('b', False), ('b', True)])

    def test_a_slow_reel_does_not_hold_up_the_others(self):
        self.library.add([saved('long', 1), saved('b', 2)])
        self.work(lambda code: {'ok': False, 'reason': 'TimeoutExpired: 600'} if code == 'long' else None, reach=lambda: True)
        self.assertEqual((self.asked.count('long'), self.cards()['b']['read']), (library.MOST_TRIES, 'full'))

    def test_a_bad_hour_at_instagram_does_not_mark_reels_as_removed(self):
        self.library.add([saved('a', 1)])
        answers = iter([{'ok': False, 'reason': 'unavailable'}])
        self.work(lambda code: next(answers, None))
        self.assertEqual((self.asked, self.cards()['a']['read']), (['a', 'a'], 'full'))

    def test_private_reels_and_second_tries_do_not_cause_a_rest(self):
        self.library.add([saved(f'r{n}', n + 1) for n in range(9)])
        steps = []
        put = self.library.put
        self.library.put = lambda key, value: (steps.append(value['step']) if key == 'doing' else None, put(key, value))
        self.work(lambda code: {'ok': False, 'reason': 'private account' if code > 'r2' else 'login required'})
        self.assertNotIn('resting', steps)
        self.assertEqual(len(self.asked), 9 * library.MOST_TRIES)

    def test_an_ai_that_is_down_stops_the_work_and_loses_nothing(self):
        self.library.add([saved(f'r{n}', n + 1) for n in range(9)])
        ai = FakeAI()

        def down(*args, **kw):
            raise understand.Trouble('Ollama said 500')
        ai.write_card = down
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaisesRegex(library.MissingTool, 'Restart Ollama'):
            self.work(lambda code: None, ai)
        self.assertEqual(self.library.counts()['carded'], 0)
        self.library.try_again()
        self.work(lambda code: None)
        self.assertEqual(self.library.counts()['done'], 9)

    def test_an_ai_with_no_answer_does_not_stop_the_work(self):
        self.library.add([saved('a', 1), saved('b', 2)])
        ai = FakeAI()

        def refuse(*args, **kw):
            raise understand.NoAnswer
        ai.write_card = refuse
        self.work(lambda code: None, ai)
        self.assertEqual(self.library.counts()['done'], 2)
        self.assertEqual(self.cards()['a']['title'], 'Some words')


class Starting(unittest.TestCase):
    @unittest.skipUnless(WORKER_PYTHON.is_file(), 'needs .venv, which Get the AI makes')
    def test_the_speech_library_loads_while_the_worker_listens_for_stop(self):
        code = ('from engine import worker; stop = worker.stop_when_input_closes(); import time; time.sleep(.3);'
                "import faster_whisper; print('loaded', flush=True); print(stop.wait(10))")
        run = subprocess.Popen([WORKER_PYTHON, '-c', code], cwd=library.ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.addCleanup(run.kill)
        self.addCleanup(run.stdout.close)
        late = threading.Timer(30, run.kill)
        late.start()
        self.addCleanup(late.cancel)
        self.assertEqual(run.stdout.readline().strip(), 'loaded')  # its input is still open here
        run.stdin.close()
        self.assertEqual(run.stdout.readline().strip(), 'True')


class Hearing(unittest.TestCase):
    def heard(self, language, installed=True, text=None, sure=-0.1):
        asked = []

        class Ear:
            model = mock.Mock()

            def __init__(self, urdu):
                self.urdu = urdu

            def transcribe(self, video, language=None, **more):
                asked.append((self.urdu, language))
                part = mock.Mock(text=text or (' from the Urdu one ' if self.urdu else ' from the big one '), no_speech_prob=0, avg_logprob=sure)
                return iter([part]), mock.Mock(language=language or spoken)
        spoken = language
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(understand, 'load_whisper', Ear), \
                mock.patch.object(understand, 'free_the_card'), mock.patch.object(understand, 'URDU', Path(folder)):
            if installed:
                (Path(folder) / 'model.bin').touch()
            return understand.listen('x.mp4'), asked

    def test_urdu_goes_to_the_urdu_model_and_the_rest_does_not(self):
        for language in ('ur', 'hi'):
            self.assertEqual(self.heard(language), ('from the Urdu one', [(False, None), (True, 'ur')]))
        for language in ('ar', 'en'):
            self.assertEqual(self.heard(language), ('from the big one', [(False, None)]))

    def test_music_is_not_words(self):
        for text, sure, kept in (('صوت الموج', -0.36, ''), ('stay hydrated', -0.1, 'stay hydrated'), ('one two three four', -0.6, 'one two three four')):
            self.assertEqual(self.heard('ar', text=text, sure=sure)[0], kept)

    def test_without_the_urdu_model_the_big_one_writes_it_as_urdu(self):
        self.assertEqual(self.heard('hi', installed=False), ('from the big one', [(False, None), (False, 'ur')]))


class Cards(unittest.TestCase):
    reel = {'by': 'x', 'caption': 'c' * 9000, 'tags': 't'}

    def card(self, answer, boxes=None, **more):
        sent = []
        answers = iter(answer if isinstance(answer, list) else [answer])

        def ask(messages, schema):
            sent.append((messages, schema))
            return next(answers)
        return understand.write_card(self.reel, boxes or {}, ask=ask, **more), sent

    def answer(self, **more):
        return json.dumps({**CARD, 'find_english': ['noodles', 'noodles'], 'find_urdu': ['پاستا'], **more})

    def test_card_is_trimmed(self):
        card, sent = self.card(self.answer(title='  Garlic\npasta. ', said='Pasta again'))
        self.assertEqual((card['title'], card['said'], card['find']), ('Garlic pasta', '', 'noodles پاستا'))
        self.assertLess(len(sent[0][0][1]['content']), 6000)

    def test_second_go_then_give_up(self):
        card, sent = self.card(['not json', self.answer()])
        self.assertEqual(len(sent), 2)
        with self.assertRaises(understand.NoAnswer):
            self.card(['{}', self.answer(title='')])

    def test_printed_words_are_read_first_and_kept(self):
        lines = json.dumps({'lines': ['چائے کے داغ صاف کریں', ' SALE ', 'SALE', '']})
        card, sent = self.card([lines, self.answer(said='چائے کے داغ')], images=[b'x'])
        self.assertEqual((card['screen'], card['said']), ('چائے کے داغ صاف کریں\nSALE', 'چائے کے داغ'))
        self.assertIn('Printed on it: چائے', sent[1][0][1]['content'])
        self.assertEqual(self.card(['not json', self.answer()], images=[b'x'])[0]['screen'], '')

    def test_every_picture_can_be_searched_for(self):
        printed, seen = json.dumps({'lines': ['STOP']}), json.dumps({'lines': ['A snowy motorbike', 'A group of friends']})
        card, sent = self.card([printed, seen, self.answer()], images=[b'x', b'y'])
        self.assertEqual(card['screen'], 'STOP')
        self.assertEqual(card['find'], 'noodles پاستا A snowy motorbike; A group of friends')
        self.assertIn('Seen in it, from start to end: A snowy motorbike; A group', sent[2][0][1]['content'])
        self.assertEqual(len(self.card([printed, self.answer()], images=[b'x', b'y'], speech='hello')[1]), 2)  # what is said is enough

    def test_no_hindi_letters_in_the_line_in_its_own_language(self):
        lines = json.dumps({'lines': ['نیلی چھتری کہاں ملے گی']})
        card, sent = self.card([lines, self.answer(said='मेरी नीली چھتری کہاں ہے')], images=[b'x'])
        self.assertEqual(card['said'], '')  # an online AI can still answer like this
        line = sent[1][1]['properties']['said']['pattern']
        self.assertNotRegex('मेरी नीली چھتری کہاں ہے', line)
        self.assertNotRegex('How to fold a raincoat', line)
        for good in ('میری نیلی چھتری کہاں ہے', '10th جنوری سے پہلے', 'اللَّهُمَّ إِنِّي أَسْأَلُكَ'):
            self.assertRegex(good, line)

    def test_full_shelf_only_offers_known_boxes(self):
        boxes = {f'b{n}': f'Box {n}' for n in range(library.MOST_BOXES)}
        _, sent = self.card(self.answer(), boxes)
        self.assertEqual(sent[0][1]['properties']['box']['enum'], [*boxes.values(), 'Other'])


if __name__ == '__main__':
    unittest.main()
