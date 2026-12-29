"""An online AI, reached with the user's own key, in the format OpenAI made and other companies copied.

The key is kept in Windows' own password store (Credential Manager), never in the library, a log or the phone file.
Standard Python only.
"""
import ctypes
import http.client
import json
import os
import re
import time
import urllib.error
import urllib.request
from ctypes import wintypes
from urllib.parse import urlsplit

from engine.library import DATA, MissingTool, Trouble

HERE = {'localhost', '127.0.0.1', '::1'}  # an AI program on this PC, such as LM Studio
WHERE = 'Look in Settings, under "Which AI?".'
tokens = 0  # what the company counts and charges for, since this program started


class NoReply(Trouble):
    advice = 'Your online AI is not answering. Check the internet, wait a little, then press Try again.'


# ---- The address and the key ------------------------------------------------------------

def clean(address):
    """The address as it will be used. The key goes there, so it must be a safe one."""
    address = address.strip()
    parts = urlsplit(address if '://' in address else f'https://{address}')
    try:
        host, _ = parts.hostname or '', parts.port
    except ValueError:
        host = ''
    if not (host in HERE or '.' in host) or parts.username or parts.password or parts.query or parts.fragment or re.search(r'\s', address):
        raise ValueError('That address does not look right. It looks like https://api.openai.com/v1')
    if parts.scheme != 'https' and not (parts.scheme == 'http' and host in HERE):
        raise ValueError('The address must start with https, so that nobody can read your key on the way.')
    path = parts.path.rstrip('/').removesuffix('/chat/completions')
    return f'{parts.scheme}://{parts.netloc}{path or "/v1"}'


def needs_key(address):
    return urlsplit(address).hostname not in HERE


class _Credential(ctypes.Structure):
    _fields_ = [('Flags', wintypes.DWORD), ('Type', wintypes.DWORD), ('TargetName', wintypes.LPWSTR), ('Comment', wintypes.LPWSTR),
                ('LastWritten', wintypes.FILETIME), ('Size', wintypes.DWORD), ('Blob', ctypes.c_void_p), ('Persist', wintypes.DWORD),
                ('AttributeCount', wintypes.DWORD), ('Attributes', ctypes.c_void_p), ('TargetAlias', wintypes.LPWSTR), ('UserName', wintypes.LPWSTR)]


NAME = f'Dubki AI key ({DATA})'  # each library has its own
GENERIC, THIS_PC = 1, 2


def _store():
    if os.name != 'nt':
        raise MissingTool('Dubki can keep a key only on Windows.')
    store = ctypes.WinDLL('advapi32', use_last_error=True)
    store.CredWriteW.argtypes = [ctypes.POINTER(_Credential), wintypes.DWORD]
    store.CredReadW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.POINTER(ctypes.POINTER(_Credential))]
    store.CredDeleteW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD]
    store.CredFree.argtypes = [ctypes.c_void_p]
    store.CredFree.restype = None
    return store


def save_key(address, key):
    secret = key.encode('utf-8')
    blob = ctypes.create_string_buffer(secret, len(secret))
    entry = _Credential(Type=GENERIC, TargetName=NAME, Size=len(secret), Blob=ctypes.cast(blob, ctypes.c_void_p), Persist=THIS_PC, UserName=address)
    if not _store().CredWriteW(ctypes.byref(entry), 0):
        raise MissingTool('Windows would not keep the key. Restart the PC, then try once more.')


def read_key(address):
    """The key saved for this address. Never the one for another address."""
    if os.name != 'nt':
        return None
    store, found = _store(), ctypes.POINTER(_Credential)()
    if not store.CredReadW(NAME, GENERIC, 0, ctypes.byref(found)):
        return None
    try:
        entry = found.contents
        return ctypes.string_at(entry.Blob, entry.Size).decode('utf-8') if entry.UserName == address else None
    finally:
        store.CredFree(found)


def forget_key():
    if os.name == 'nt':
        _store().CredDeleteW(NAME, GENERIC, 0)


# ---- Asking -------------------------------------------------------------------------------

class _Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None  # Python would send the key along to the new address


OPENER = urllib.request.build_opener(_Stay)


def _shape(schema):
    """Only the parts of the answer's shape that every company knows."""
    out = {k: v for k, v in schema.items() if k in ('type', 'enum', 'required')}
    if 'items' in schema:
        out['items'] = _shape(schema['items'])
    if 'properties' in schema:
        out |= {'properties': {k: _shape(v) for k, v in schema['properties'].items()}, 'additionalProperties': False}
    return out


def _message(message):
    if not message.get('images'):
        return {'role': message['role'], 'content': message['content']}
    return {'role': message['role'], 'content': [{'type': 'text', 'text': message['content']}] + [
        {'type': 'image_url', 'image_url': {'url': f'data:image/jpeg;base64,{image}'}} for image in message['images']]}


def _why(problem):
    """The company's short word for what is wrong. The rest of its answer can hold a piece of the key, so it goes no further."""
    try:
        return str(json.loads(problem.read(20_000))['error']['code'])
    except (ValueError, KeyError, TypeError, OSError, http.client.HTTPException):
        return ''
    finally:
        problem.close()


def ask(messages, schema, address, model, key, waits=(5, 20, 60)):
    """The answer, as text. When it is asked too often it waits, up to three times."""
    global tokens
    if needs_key(address) and not key:
        raise MissingTool(f'Your AI key is not on this PC. {WHERE}')
    body = {'model': model, 'messages': [_message(m) for m in messages],
            'response_format': {'type': 'json_schema', 'json_schema': {'name': 'answer', 'strict': True, 'schema': _shape(schema)}}}
    if urlsplit(address).hostname == 'openrouter.ai':
        body['provider'] = {'require_parameters': True}  # only a company that can answer in our shape
    request = urllib.request.Request(f'{address}/chat/completions', json.dumps(body).encode(),
                                     {'Content-Type': 'application/json', 'User-Agent': 'dubki', **({'Authorization': f'Bearer {key}'} if key else {})})
    for wait in (*waits, None):
        try:
            with OPENER.open(request, timeout=300) as answer:
                got = json.load(answer)
            tokens += int((got.get('usage') or {}).get('total_tokens') or 0)
            return got['choices'][0]['message']['content']
        except urllib.error.HTTPError as problem:
            code, why = problem.code, _why(problem)
        except (OSError, http.client.HTTPException):
            raise NoReply('The online AI did not answer. Check the address and the internet.') from None
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            raise NoReply('That address answered, but not like an AI does.') from None
        if code == 402 or why == 'insufficient_quota':
            raise MissingTool('Your AI company says there is no credit left. Add some on its website, then press Try again.')
        if code in (401, 403):
            raise MissingTool(f'Your AI company did not accept the key. {WHERE}')
        if code == 404 or 300 <= code < 400:
            raise MissingTool(f'Your AI company does not know that address or model. {WHERE}')
        if code != 429 or wait is None:
            break
        time.sleep(wait)
    raise NoReply({429: 'The online AI says it is asked too often. Wait a few minutes.',
                   400: 'That model could not do it. It must see pictures and give structured answers.'}.get(code, f'The online AI had a problem of its own ({code}).'))
