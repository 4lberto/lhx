#!/usr/bin/env python3
"""Decode LHX PXPK pictures (.PIC) into PNGs using palette.2."""
import struct, sys, os
from PIL import Image
from lzx import unpack_lzss

def decode_pic(path, palette):
    d = open(path, 'rb').read()
    assert d[:4] == b'PXPK', path
    colors, x, junk, y = struct.unpack_from('<HHHH', d, 4)
    body, _ = unpack_lzss(d, 16)
    ppb = {256: 1, 16: 2, 4: 4}[colors]
    w, h = x, y
    pal = [(palette[i*3], palette[i*3+1], palette[i*3+2]) for i in range(256)]
    if colors == 256:
        img = Image.frombytes('P', (w, h), body[:w*h])
        img.putpalette([c for rgb in pal for c in rgb])
        return img.convert('RGB')
    # unpack pixels
    px = bytearray()
    if colors == 16:
        for b in body:
            px.append((b >> 4) & 0xF); px.append(b & 0xF)
    else:
        for b in body:
            px.append((b >> 6) & 3); px.append((b >> 4) & 3); px.append((b >> 2) & 3); px.append(b & 3)
    # map nibble 0..15 to palette indices: EGA default colors in palette? use first 16 entries
    idxs = list(range(16)) if colors == 16 else list(range(4))
    img = Image.new('RGB', (w, h))
    pix = img.load()
    for i in range(w*h):
        c = idxs[px[i]] if i < len(px) else 0
        pix[i % w, i // w] = pal[c]
    return img

if __name__ == '__main__':
    extracted = sys.argv[1]; out = sys.argv[2]
    os.makedirs(out, exist_ok=True)
    pal = open(os.path.join(extracted, 'LHX0', 'palette.2'), 'rb').read()
    for lib in ('LHX4', 'LHX0', 'LHX1'):
        d = os.path.join(extracted, lib)
        if not os.path.isdir(d): continue
        for fn in sorted(os.listdir(d)):
            if fn.upper().endswith('.PIC'):
                try:
                    img = decode_pic(os.path.join(d, fn), pal)
                    img.save(os.path.join(out, fn.replace('.PIC', '.png')))
                    print('ok', fn, img.size)
                except Exception as e:
                    print('ERR', fn, e)
