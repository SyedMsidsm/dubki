"""Turns the Urdu speech model, a whisper.cpp file, into the form the speech library reads.

    python -m engine.urdu model.bin tokenizer.json folder

Its maker shares no such form. This runs once, in the reading step's own Python.
"""
import json
import mmap
import shutil
import struct
import sys
from pathlib import Path

import numpy as np

PLAIN = {0: np.dtype('<f4'), 1: np.dtype('<f2')}
EIGHT_BIT = 8  # rows of 32 whole numbers, each row with its own scale
ROW = np.dtype([('scale', '<f2'), ('numbers', 'i1', 32)])


def read(path):
    """The model's sizes, and its weights by name."""
    with open(path, 'rb') as file, mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_READ) as data:
        at = 0

        def take(form):
            nonlocal at
            found = struct.unpack_from('<' + form, data, at)
            at += struct.calcsize('<' + form)
            return found
        magic, _, _, _, heads, layers, _, _, text_heads, text_layers, mels, _ = take('12i')
        if magic != 0x67676d6c:
            raise ValueError('not a whisper.cpp file')
        rows, columns = take('2i')
        at += rows * columns * 4  # the sound filters, which the speech library makes itself
        for _ in range(take('i')[0]):  # its words, which come from tokenizer.json instead
            length, = take('I')
            at += length
        weights = {}
        while at < len(data):
            dims, length, kind = take('3i')
            shape = take(f'{dims}i')[::-1]
            name = data[at:at + length].decode()
            at += length
            count = int(np.prod(shape))
            if kind == EIGHT_BIT:
                blocks = np.frombuffer(data, ROW, count // 32, at).copy()
                at += blocks.nbytes
                value = blocks['numbers'] * blocks['scale'].astype('f4')[:, None]
            else:
                value = np.frombuffer(data, PLAIN[kind], count, at).copy()
                at += value.nbytes
            weights[name] = value.astype('f4').reshape(shape)
    return {'heads': heads, 'layers': layers, 'text_heads': text_heads, 'text_layers': text_layers, 'mels': mels}, weights


def convert(source, words, to):
    from ctranslate2.specs import whisper_spec
    sizes, weights = read(source)
    spec = whisper_spec.WhisperSpec(sizes['layers'], sizes['heads'], sizes['text_layers'], sizes['text_heads'])

    def linear(at, *names):
        at.weight = np.concatenate([weights[f'{n}.weight'] for n in names])
        rows = [weights.get(f'{n}.bias', np.zeros(len(weights[f'{n}.weight']), 'f4')) for n in names]  # "key" has none
        at.bias = np.concatenate([r.reshape(-1) for r in rows])

    def norm(at, name):
        at.gamma, at.beta = weights[f'{name}.weight'].reshape(-1), weights[f'{name}.bias'].reshape(-1)

    for side, half, last in ((spec.encoder, 'encoder', 'ln_post'), (spec.decoder, 'decoder', 'ln')):
        side.position_encodings.encodings = weights[f'{half}.positional_embedding']
        norm(side.layer_norm, f'{half}.{last}')
        for n, layer in enumerate(side.layer):
            block = f'{half}.blocks.{n}'
            own = layer.self_attention
            linear(own.linear[0], *(f'{block}.attn.{part}' for part in ('query', 'key', 'value')))
            linear(own.linear[1], f'{block}.attn.out')
            norm(own.layer_norm, f'{block}.attn_ln')
            if half == 'decoder':
                linear(layer.attention.linear[0], f'{block}.cross_attn.query')
                linear(layer.attention.linear[1], f'{block}.cross_attn.key', f'{block}.cross_attn.value')
                linear(layer.attention.linear[2], f'{block}.cross_attn.out')
                norm(layer.attention.layer_norm, f'{block}.cross_attn_ln')
            linear(layer.ffn.linear_0, f'{block}.mlp.0')
            linear(layer.ffn.linear_1, f'{block}.mlp.2')
            norm(layer.ffn.layer_norm, f'{block}.mlp_ln')
    for at, name in ((spec.encoder.conv1, 'conv1'), (spec.encoder.conv2, 'conv2')):
        at.weight, at.bias = weights[f'encoder.{name}.weight'], weights[f'encoder.{name}.bias'].reshape(-1)
    spec.decoder.embeddings.weight = spec.decoder.projection.weight = weights['decoder.token_embedding.weight']

    book = json.loads(Path(words).read_text('utf-8'))
    by_id = {number: word for word, number in book['model']['vocab'].items()} | {w['id']: w['content'] for w in book['added_tokens']}
    known = [by_id[n] for n in range(len(by_id))]
    known += [f'<|{n * 0.02:.2f}|>' for n in range(len(weights['decoder.token_embedding.weight']) - len(known))]  # the times
    spec.register_vocabulary(known)
    spec.config.suppress_ids, spec.config.suppress_ids_begin = [], [220, 50257]
    spec.config.lang_ids = list(range(known.index('<|en|>'), known.index('<|translate|>')))
    spec.config.alignment_heads = [[2, 4], [2, 11], [3, 3], [3, 6], [3, 11], [3, 14]]

    spec.validate()
    spec.optimize(quantization='int8_float16')
    half = Path(to).with_name(Path(to).name + '.new')
    shutil.rmtree(half, ignore_errors=True)
    half.mkdir(parents=True)
    spec.save(str(half))
    shutil.copyfile(words, half / 'tokenizer.json')
    (half / 'preprocessor_config.json').write_text(json.dumps({'feature_size': sizes['mels']}), 'utf-8')
    shutil.rmtree(to, ignore_errors=True)
    half.rename(to)  # it has its real name only when it is complete


if __name__ == '__main__':
    convert(*sys.argv[1:])
