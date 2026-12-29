"""Talks to Hikidashi, a separate project with its own licence (see NOTICE.md).

This runs as its own program, from the checkout in `hikidashi/`. No server is started,
and Hikidashi's database is a new one each time: the library that lasts is in library.py.

    hikidashi_bridge.py fetch <link>      one reel from Instagram, without a login

It prints one line of JSON.
"""
import json
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if os.name == 'nt':
    sys.path.insert(0, str(ROOT / 'engine' / 'compat'))
sys.path.insert(0, os.environ['DUBKI_HIKIDASHI'])
# Our own yt-dlp, which the worker keeps up to date, comes before any other on this PC.
os.environ['PATH'] = f"{Path(sys.executable).parent}{os.pathsep}{os.environ['PATH']}"

from app.db import open_db  # noqa: E402


def fetch(db, link):
    from app.enrich.worker import enrich
    from app.importer.service import add_link
    media = Path(os.environ['MAACHIS_DATA'], 'media')
    add_link(db, link)
    enrich(db, media, concurrency=1, delay=0, with_media=True)
    row = db.execute('SELECT * FROM item').fetchone()
    slides = [r['path'] for r in db.execute('SELECT path FROM item_slide ORDER BY position')]
    return {
        'ok': row['state'] == 'fetched', 'reason': row['fail_reason'] or row['media_note'] or '',
        'caption': row['caption'], 'author': row['author'], 'duration': row['duration'],
        'video': str(media / row['media_path']) if row['media_path'] else None,
        'images': [str(media / p) for p in slides or [row['thumb_path']] if p],
    }


def main(command, value):
    with tempfile.TemporaryDirectory(prefix='maachis-') as folder:
        db = open_db(Path(folder, 'hikidashi.sqlite3'))
        try:
            print(json.dumps({'fetch': fetch}[command](db, value)))  # plain ASCII, so an odd letter cannot break the line
        finally:
            db.close()


if __name__ == '__main__':
    main(*sys.argv[1:3])
