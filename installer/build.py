"""Makes dist/Dubki-Setup.exe, the installer for Windows.

    py -3.12 installer/build.py            needs NSIS (makensis), from nsis.sourceforge.io

The installer holds Dubki and a small Python, about 40 MB unpacked. The AI is not in it: the app
downloads that when it is asked to. `--name "Dubki Test"` makes one that sits beside a real Dubki.
"""
import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
VERSION = '1.0.0'

# Parts of Python that Dubki never uses: its tests, its editor, its window toolkit.
SKIP = {'test', 'idlelib', 'tkinter', 'turtledemo', 'site-packages', '__pycache__', 'lib2to3', 'pydoc_data', 'turtle.py'}


def makensis():
    found = os.environ.get('MAKENSIS') or shutil.which('makensis')
    for folder in ('ProgramFiles(x86)', 'ProgramFiles'):
        found = found or next((str(p) for p in [Path(os.environ.get(folder, ''), 'NSIS', 'makensis.exe')] if p.is_file()), None)
    return found or sys.exit('NSIS is needed. Get it from nsis.sourceforge.io, or set MAKENSIS to makensis.exe.')


def put_python(to):
    home = Path(sys.base_prefix)
    to.mkdir()
    for name in ('python.exe', 'pythonw.exe', 'python3.dll', 'python312.dll', 'vcruntime140.dll', 'vcruntime140_1.dll', 'LICENSE.txt'):
        shutil.copy2(home / name, to)
    shutil.copytree(home / 'Lib', to / 'Lib', ignore=lambda folder, names: SKIP & set(names) if Path(folder) == home / 'Lib' else {'__pycache__', 'test', 'tests'} & set(names))
    shutil.copytree(home / 'DLLs', to / 'DLLs', ignore=shutil.ignore_patterns('_test*', '_ctypes_test*', '_tkinter*', 'tcl*', 'tk*', 'zlib1.dll', '*.ico', '*.cat', '*.pdb', '*_d.*'))


def main():
    if sys.version_info[:2] != (3, 12):
        sys.exit('Run this with Python 3.12: it goes into the installer.')
    ask = argparse.ArgumentParser()
    ask.add_argument('--name', default='Dubki')
    name = ask.parse_args().name
    stage = DIST / 'stage'
    shutil.rmtree(stage, ignore_errors=True)
    stage.mkdir(parents=True)
    put_python(stage / 'python')
    clean = shutil.ignore_patterns('__pycache__', 'window-data', '*.log')
    shutil.copytree(ROOT / 'engine', stage / 'engine', ignore=clean)
    shutil.copytree(ROOT / 'laptop-app', stage / 'laptop-app', ignore=clean)
    for file in ('LICENSE', 'NOTICE.md', 'requirements.txt'):
        shutil.copy2(ROOT / file, stage)
    (stage / 'installed.txt').write_text(f'{name}\n', 'utf-8')  # tells Dubki to keep your things outside this folder
    out = DIST / f"{name.replace(' ', '-')}-Setup.exe"
    size = sum(f.stat().st_size for f in stage.rglob('*') if f.is_file()) // 1024
    subprocess.run([makensis(), '/V2', f'/DNAME={name}', f'/DVERSION={VERSION}', f'/DSTAGE={stage}', f'/DOUT={out}', f'/DSIZE={size}', f'/DART={ROOT / "installer"}',
                    str(ROOT / 'installer' / 'dubki.nsi')], check=True)
    shutil.rmtree(stage)
    print(f'{out}  {out.stat().st_size / 1e6:.0f} MB, {size / 1024:.0f} MB when installed')


if __name__ == '__main__':
    main()
