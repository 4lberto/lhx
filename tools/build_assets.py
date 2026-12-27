#!/usr/bin/env python3
"""Build web assets for LHX Web Edition from the original LHX .LIB data and the
georeferenced theatre data (kznsq/lhx-attack-chopper-gpu, MIT / CC BY 4.0)."""
import struct, sys, os, json, base64, math
from PIL import Image, ImageFilter
from lzx import unpack_lzss

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # repo root
EXT = os.path.join(ROOT, 'tools', 'extracted')        # unpacked .LIB files (tools/lzx.py)
REF = os.path.join(ROOT, 'tools', '_ref', 'terrain')  # reference theatre data (kznsq/lhx-attack-chopper-gpu)
WEB = os.path.join(ROOT, 'assets')                    # web app assets (served from the repo root)
PAL = open(os.path.join(EXT, 'LHX0', 'palette.2'), 'rb').read()

def load_pic(fn):
    d = open(os.path.join(EXT, 'LHX4', fn), 'rb').read()
    colors, x, junk, y = struct.unpack_from('<HHHH', d, 4)
    body, _ = unpack_lzss(d, 16)
    if colors == 256:
        px = body
    elif colors == 16:
        px = bytearray()
        for b in body:
            px.append((b >> 4) & 15); px.append(b & 15)
    else:
        px = bytearray()
        for b in body:
            px.append((b >> 6) & 3); px.append((b >> 4) & 3); px.append((b >> 2) & 3); px.append(b & 3)
    return px, x, y, colors

# 1. cockpits (VGA versions) with sky colour keyed out
COCKPITS = {
    'apache': 'CP_AP2.PIC', 'lhx': 'CP_LHX2.PIC', 'osprey': 'CP_OSP2.PIC', 'blackhawk': 'CP_BLK2.PIC',
}
SKY = {'apache': 1, 'lhx': 9, 'osprey': 9, 'blackhawk': 165}
MFDS = {
    'apache': [[120, 134, 80, 57]],
    'lhx': [[32, 134, 80, 57], [120, 128, 80, 57], [208, 134, 80, 57]],
    'osprey': [[14, 126, 81, 57], [110, 126, 81, 57]],
    'blackhawk': [[229, 138, 83, 58]],
}
cock_defs = {}
for key, fn in COCKPITS.items():
    px, W, H, colors = load_pic(fn)
    sky = SKY[key]
    img = Image.new('RGBA', (W, H))
    out = img.load()
    xs = []; ys = []
    for y in range(H):
        for x in range(W):
            i = px[y * W + x]
            r, g, b = PAL[i * 3], PAL[i * 3 + 1], PAL[i * 3 + 2]
            if i == sky:
                out[x, y] = (0, 0, 0, 0)
            else:
                out[x, y] = (r, g, b, 255)
        # sky rows with many sky pixels
    for y in range(H):
        n = sum(1 for x in range(W) if px[y * W + x] == sky)
        if n > 80:
            ys.append(y)
            for x in range(W):
                if px[y * W + x] == sky:
                    xs.append(x)
    vx = (min(xs) + max(xs)) / 2.0; vy = (min(ys) + max(ys)) / 2.0
    img.save(os.path.join(WEB, 'cockpit', key + '.png'))
    cock_defs[key] = {'img': 'cockpit/' + key + '.png', 'mfds': MFDS[key], 'view': [round(vx), round(vy)], 'skybox': [min(xs), min(ys), max(xs), max(ys)]}
    print('cockpit', key, 'view centre', vx, vy, 'sky rows', min(ys), max(ys))
json.dump(cock_defs, open(os.path.join(WEB, 'cockpit', 'cockpits.json'), 'w'), indent=1)

# 2. menu art
for fn in ['TOUR2', 'DESK2', 'MEDALS2', 'PILOTS2', 'SELECT2', 'MISC2', 'MAGNIFY2']:
    px, W, H, colors = load_pic(fn + '.PIC')
    img = Image.new('RGB', (W, H))
    p = img.load()
    for y in range(H):
        for x in range(W):
            i = px[y * W + x]
            p[x, y] = (PAL[i*3], PAL[i*3+1], PAL[i*3+2])
    img.save(os.path.join(WEB, 'menu', fn.lower() + '.png'))
    print('menu', fn, W, H)

# 3. theatres: heights grid (257x257, 8-bit) + satellite texture + hillshaded minimap
def build_theatre(name):
    j = json.load(open(os.path.join(REF, name + '.json')))
    near = j['near']; n = near['heights']
    b = near['bounds']  # xmin, xmax, zmin, zmax (half-feet)
    raw = open(os.path.join(REF, name + '_near.i16'), 'rb').read()
    h = struct.unpack('<%dh' % (len(raw) // 2), raw)
    G = 256  # cells
    N = G + 1
    step = n / G
    grid = [0.0] * (N * N)
    for r in range(N):
        fr = min(r * step, n - 1)
        r0 = int(fr); r1 = min(r0 + 1, n - 1); tr = fr - r0
        for c in range(N):
            fc = min(c * step, n - 1)
            c0 = int(fc); c1 = min(c0 + 1, n - 1); tc = fc - c0
            v = (h[r0*n+c0]*(1-tc) + h[r0*n+c1]*tc)*(1-tr) + (h[r1*n+c0]*(1-tc) + h[r1*n+c1]*tc)*tr
            grid[r * N + c] = v
    # add the game's own hills as smooth bell mounds (half-feet, x east, z north)
    xmin, xmax, zmin, zmax = b
    sx = (xmax - xmin) / G; sz = (zmax - zmin) / G
    for hill in j['hills']:
        hx = hill['x']; hz = hill['z']; hw = max(hill['w'], 64) * 1.05; hl = max(hill['l'], 64) * 0.525 if False else max(hill['l'], 64) * 1.05
        hh = hill['h'] * 0.9
        ang = math.radians(hill.get('heading_deg', 0.0))
        ca, sa = math.cos(ang), math.sin(ang)
        # search window
        rad = math.hypot(hw, hl) * 0.6
        c0 = max(0, int((hx - rad - xmin) / sx)); c1 = min(G, int((hx + rad - xmin) / sx) + 1)
        r0 = max(0, int((zmax - (hz + rad)) / sz)); r1 = min(G, int((zmax - (hz - rad)) / sz) + 1)
        for r in range(r0, r1 + 1):
            zc = zmax - r * sz
            for c in range(c0, c1 + 1):
                xc = xmin + c * sx
                dx = xc - hx; dz = zc - hz
                u = (dx * ca + dz * sa) / (0.5 * hw)
                v = (-dx * sa + dz * ca) / (0.5 * hl)
                q = u*u + v*v
                if q < 1.0:
                    grid[r * N + c] += hh * (1 - q) * (1 - q)
    hmin = min(grid); hmax = max(grid)
    step_h = (hmax - hmin) / 255.0
    bytes8 = bytes(max(0, min(255, round((v - hmin) / step_h))) for v in grid)
    # texture to 2048x2048
    tex = Image.open(os.path.join(REF, name + '_near.jpg')).convert('RGB')
    tex = tex.resize((2048, 2048), Image.LANCZOS)
    tex.save(os.path.join(WEB, 'theatre', name + '.jpg'), quality=84, optimize=True)
    # minimap 512x512 with hillshade
    small = tex.resize((512, 512), Image.LANCZOS)
    px = small.load()
    for yy in range(512):
        for xx in range(512):
            r = int(yy * G / 512); c = int(xx * G / 512)
            hl0 = grid[r * N + max(c - 1, 0)]; hr0 = grid[r * N + min(c + 1, G)]
            hu = grid[max(r - 1, 0) * N + c]; hd = grid[min(r + 1, G) * N + c]
            shade = 0.78 + (hl0 - hr0 + hu - hd) * 0.00055
            shade = max(0.45, min(1.35, shade))
            rr, gg, bb = px[xx, yy]
            px[xx, yy] = (min(255, int(rr * shade)), min(255, int(gg * shade)), min(255, int(bb * shade)))
    small.save(os.path.join(WEB, 'theatre', name + '_map.jpg'), quality=80, optimize=True)
    meta = {
        'id': name, 'theatre': j['theatre'], 'bounds': b, 'grid': G,
        'hmin': hmin, 'hstep': step_h, 'heights': base64.b64encode(bytes8).decode('ascii'),
        'attribution': j['attribution'],
    }
    json.dump(meta, open(os.path.join(WEB, 'theatre', name + '_terrain.json'), 'w'))
    print('theatre', name, j['theatre'], 'hmin/hmax half-ft', round(hmin), round(hmax), 'bytes', len(bytes8))

for name in ['gulf', 'asia', 'europe', 'guadalajara']:
    build_theatre(name)
print('done')
