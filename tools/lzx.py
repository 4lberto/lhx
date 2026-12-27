#!/usr/bin/env python3
"""Extractor for LHX: Attack Chopper EALIB (.LIB) archives and LZSS/PXPK resources."""
import struct, sys, os

def unpack_lzss(data, skip=0):
    """Port of unpxpk's UnpackStream (LHX flavor of fixed-window LZSS)."""
    p = skip
    out_size = struct.unpack_from('<H', data, p)[0]; p += 2
    p += 2  # two zero bytes
    buf = bytearray(4)
    PRE = 4; MIN = 3; MAGIC = MIN + 0xF + PRE
    while len(buf) - 4 < out_size and p < len(data):
        flags = data[p]; p += 1
        for index in range(8):
            if len(buf) - 4 >= out_size:
                break
            unpacked_len = len(buf)
            curr_pos = unpacked_len & 0x0FFF
            curr_win = unpacked_len & 0xF000
            if (flags >> index) & 1:
                if p >= len(data): break
                buf.append(data[p]); p += 1
            else:
                if p + 1 >= len(data): break
                ab = data[p]; cd = data[p+1]; p += 2
                length = (cd & 0xF) + MIN
                c = (cd >> 4) << 8
                cab = c + ab
                offset = cab + curr_win
                if cab + MAGIC < curr_pos:
                    offset += MAGIC
                else:
                    if curr_win == 0:
                        offset = MAGIC - (0x1000 - offset)
                    else:
                        offset -= 0x1000
                        offset += MAGIC
                for i in range(length):
                    buf.append(buf[offset + i])
    return bytes(buf[4:4+out_size]), out_size

def parse_lib(path):
    d = open(path, 'rb').read()
    assert d[:5] == b'EALIB', path
    n = struct.unpack_from('<H', d, 5)[0]
    entries = []
    for i in range(n):
        e = d[7 + i*18 : 7 + (i+1)*18]
        name = e[:13].split(b'\0')[0].decode('latin1')
        flags = e[13]
        off = struct.unpack_from('<I', e, 14)[0]
        entries.append((name, flags, off))
    entries.sort(key=lambda x: x[2])
    out = []
    for i, (name, flags, off) in enumerate(entries):
        end = entries[i+1][2] if i + 1 < len(entries) else len(d)
        out.append((name, flags, off, end, d[off:end]))
    return out

def unpack_entry(flags, raw):
    """Return (kind, payload bytes)."""
    if flags == 1:
        dec, _ = unpack_lzss(raw)
        return 'lzss', dec
    return 'raw', raw

if __name__ == '__main__':
    src = sys.argv[1]; dst = sys.argv[2]
    os.makedirs(dst, exist_ok=True)
    for fn in sorted(os.listdir(src)):
        if not fn.upper().endswith('.LIB'): continue
        lib = os.path.join(dst, os.path.splitext(fn)[0])
        os.makedirs(lib, exist_ok=True)
        for name, flags, off, end, raw in parse_lib(os.path.join(src, fn)):
            kind, payload = unpack_entry(flags, raw)
            open(os.path.join(lib, name), 'wb').write(payload)
            print(f'{fn:10s} {name:14s} flags={flags} raw={len(raw):6d} -> {len(payload):6d} ({kind})')
