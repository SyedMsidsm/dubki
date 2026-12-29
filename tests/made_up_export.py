"""Makes a made-up Instagram export in the shape Instagram really ships (October 2026).

Nothing in here is a real save.

    python tests/made_up_export.py 1000 out.zip
"""
import json
import subprocess
import sys
import zipfile
from pathlib import Path

FOLDER = 'your_instagram_activity/saved/'

SAVES = [  # (caption, creator, hashtags)
    ('One-pan garlic pasta 🍝 15 minutes, 5 ingredients. Save it for a tired evening!', 'examplecook', ['pasta', 'easydinner']),
    ('گھر کی دال، بالکل ڈھابے جیسی۔ آخر میں گرم تیل کا تڑکا لگائیں', 'examplekitchen', ['دال', 'urdurecipes']),
    ('طريقة عمل اللبنة في المنزل بمكونين فقط', 'examplekitchen', ['لبنة', 'مطبخ']),
    ('Leaking tap? You only need a 50-rupee washer and a spanner.', 'examplefixer', ['diy', 'plumbing']),
    ('لاہور کی پرانی گلیوں میں کھانے کی چھ بہترین جگہیں', 'examplewalks', ['lahore', 'streetfood']),
    ('5 stretches for a sore back after sitting all day', 'examplecoach', ['mobility', 'backpain']),
    ('خمس كلمات إنجليزية تستخدمها كل يوم', 'exampleteacher', ['تعلم_الانجليزية']),
    (None, 'examplemaker', []),
]


def twice_encoded(text):
    """Instagram writes each byte of the text as if it were a letter of its own."""
    return text.encode('utf-8').decode('latin-1')


def record(code, when, caption, creator, tags, kind='reel'):
    link = f'https://www.instagram.com/{kind}/{code}/'
    values = [{'label': 'URL', 'value': link, 'href': link}]
    if caption:
        values += [{'label': 'Caption', 'value': twice_encoded(caption)}, {'label': 'Title', 'value': ''}]
    values += [
        {'title': 'Hashtags', 'dict': [{'dict': [{'label': 'Name', 'value': twice_encoded(t)}], 'title': ''} for t in tags]},
        {'title': 'Owner', 'dict': [{'dict': [
            {'label': 'Username', 'value': creator}, {'label': 'Name', 'value': creator.title()}], 'title': ''}]},
        {'title': 'Brand partner', 'dict': []},
    ]
    return {'fbid': '17900000000000000', 'timestamp': when, 'media': [], 'label_values': values}


def records(count):
    out = []
    for n in range(count):
        caption, creator, tags = SAVES[n % len(SAVES)]
        if n >= len(SAVES) and caption:
            caption = f'{caption} (part {n // len(SAVES) + 1})'
        out.append(record(f'Made_up{n:04d}', 1714694400 + n * 43200, caption, creator, tags))
    return out


def write(path, saved, collections=None):
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr(FOLDER + 'saved_posts.json', json.dumps(saved))
        if collections is not None:
            z.writestr(FOLDER + 'saved_collections.json', json.dumps([
                {'timestamp': 1705712802, 'media': [], 'label_values': [
                    {'label': 'Name', 'value': name},
                    {'title': 'Media', 'dict': [{'title': '', 'dict': r['label_values']} for r in members]},
                ]} for name, members in collections.items()]))
    return Path(path)


def read(*paths):
    """What the apps find in an export: {'reels', 'unread'}, or {'problem'}. Needs Node."""
    script = Path(__file__).with_name('read_export.mjs')
    done = subprocess.run(['node', str(script), *map(str, paths)], capture_output=True, encoding='utf-8', check=True)
    return json.loads(done.stdout)


if __name__ == '__main__':
    write(sys.argv[2], records(int(sys.argv[1])))
