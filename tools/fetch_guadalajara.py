#!/usr/bin/env python3
"""Build source terrain data for a Guadalajara (Spain) theatre.

Downloads Mapzen Terrarium elevation tiles (AWS Open Data) and Sentinel-2 cloudless imagery (EOX)
for a 72 x 72 km box around Guadalajara, Spain, and writes:
    tools/_ref/terrain/guadalajara.json
    tools/_ref/terrain/guadalajara_near.i16   (1024x1024 int16 game half-feet, rows north -> south)
    tools/_ref/terrain/guadalajara_near.jpg   (4096x4096 satellite image)
in the same format as the reference theatres, so tools/build_assets.py can produce
assets/theatre/guadalajara*.

Usage: python3 tools/fetch_guadalajara.py
"""
import array, io, json, math, os, time, urllib.request
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'tools', '_ref', 'terrain')
CACHE = os.path.join(ROOT, 'tools', '_ref', 'tiles_guadalajara')

# Centre of the play area: between Guadalajara, the Henares valley and the Sierra Norte foothills.
LAT0, LON0 = 40.78, -3.25
HALF_M = 36000.0            # 72 x 72 km
HEIGHTS = 1024
PIXELS = 4096
HALF_FT_M = 0.1524          # metres per game half-foot (1 game foot = 0.3048 m: real-world scale)
IMAGERY_ZOOM = 13
ELEVATION_ZOOM = 12

IMAGERY = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'
ELEVATION = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
UA = {'User-Agent': 'lhx-web-guadalajara/1.0 (personal project)'}

LATM = 111132.92 - 559.82 * math.cos(2 * math.radians(LAT0)) + 1.175 * math.cos(4 * math.radians(LAT0)) - 0.0023 * math.cos(6 * math.radians(LAT0))
LONM = 111412.84 * math.cos(math.radians(LAT0)) - 93.5 * math.cos(3 * math.radians(LAT0)) + 0.118 * math.cos(5 * math.radians(LAT0))
LAT_S = LAT0 - HALF_M / LATM
LAT_N = LAT0 + HALF_M / LATM
LON_W = LON0 - HALF_M / LONM
LON_E = LON0 + HALF_M / LONM


def fetch(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 100:
        return open(path, 'rb').read()
    for attempt in range(5):
        try:
            data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=45).read()
            break
        except Exception:
            if attempt == 4:
                raise
            time.sleep(2 + attempt * 3)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(data)
    time.sleep(0.03)
    return data


def merc(lat, lon, z):
    n = 256 * 2 ** z
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n


def sample_to_latlon(col, row):
    """grid cell centre (col 0 = west edge, row 0 = north edge) -> (lat, lon)"""
    gx = -HALF_M + (col + 0.5) / HEIGHTS * 2 * HALF_M
    gz = HALF_M - (row + 0.5) / HEIGHTS * 2 * HALF_M
    return LAT0 + gz / LATM, LON0 + gx / LONM


def build_elevation():
    z = ELEVATION_ZOOM
    x0, y1 = merc(LAT_S, LON_W, z)
    x1, y0 = merc(LAT_N, LON_E, z)
    tx0, tx1 = int(x0 // 256), int(x1 // 256)
    ty0, ty1 = int(y0 // 256), int(y1 // 256)
    W, H = (tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256
    print(f'elevation: tiles x {tx0}..{tx1}, y {ty0}..{ty1}  ({W}x{H} px)')
    # decode the terrarium mosaic into metres
    hmap = [0.0] * (W * H)
    n = 0
    for ty in range(ty0, ty1 + 1):
        for tx in range(tx0, tx1 + 1):
            raw = fetch(ELEVATION.format(z=z, x=tx, y=ty), os.path.join(CACHE, 'elev', str(z), f'{tx}_{ty}.png'))
            im = Image.open(io.BytesIO(raw)).convert('RGB')
            data = im.tobytes()
            ox, oy = (tx - tx0) * 256, (ty - ty0) * 256
            for py in range(256):
                base = py * 256 * 3
                rowbase = (oy + py) * W + ox
                for px in range(256):
                    i = base + px * 3
                    hmap[rowbase + px] = data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768
            n += 1
        print(f'  elevation tiles: {n}/{(tx1 - tx0 + 1) * (ty1 - ty0 + 1)}', end='\r', flush=True)
    print()

    # sample the 1024x1024 height grid (bilinear in Web Mercator pixel space)
    ox0, oy0 = tx0 * 256, ty0 * 256
    vals = array.array('h', [0]) * (HEIGHTS * HEIGHTS)
    hmin_m, hmax_m = 1e9, -1e9
    for row in range(HEIGHTS):
        for col in range(HEIGHTS):
            lat, lon = sample_to_latlon(col, row)
            px, py = merc(lat, lon, z)
            lx, ly = px - ox0, py - oy0
            ix, iy = int(lx), int(ly)
            if ix < 0: ix = 0
            elif ix > W - 2: ix = W - 2
            if iy < 0: iy = 0
            elif iy > H - 2: iy = H - 2
            fx, fy = lx - ix, ly - iy
            i00 = iy * W + ix
            h = (hmap[i00] * (1 - fx) + hmap[i00 + 1] * fx) * (1 - fy) + (hmap[i00 + W] * (1 - fx) + hmap[i00 + W + 1] * fx) * fy
            if h < 0: h = 0.0
            if h < hmin_m: hmin_m = h
            if h > hmax_m: hmax_m = h
            vals[row * HEIGHTS + col] = int(round(h / HALF_FT_M))
    print(f'  heights: {hmin_m:.0f}..{hmax_m:.0f} m real  ->  half-ft {min(vals)}..{max(vals)}')
    with open(os.path.join(OUT, 'guadalajara_near.i16'), 'wb') as f:
        f.write(vals.tobytes())
    return hmin_m, hmax_m


def build_imagery():
    z = IMAGERY_ZOOM
    x0, y1 = merc(LAT_S, LON_W, z)
    x1, y0 = merc(LAT_N, LON_E, z)
    tx0, tx1 = int(x0 // 256), int(x1 // 256)
    ty0, ty1 = int(y0 // 256), int(y1 // 256)
    W, H = (tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256
    print(f'imagery: tiles x {tx0}..{tx1}, y {ty0}..{ty1}  ({W}x{H} px)')
    mosaic = Image.new('RGB', (W, H))
    n = 0
    for ty in range(ty0, ty1 + 1):
        for tx in range(tx0, tx1 + 1):
            raw = fetch(IMAGERY.format(z=z, x=tx, y=ty), os.path.join(CACHE, 'img', str(z), f'{tx}_{ty}.jpg'))
            im = Image.open(io.BytesIO(raw)).convert('RGB')
            mosaic.paste(im, ((tx - tx0) * 256, (ty - ty0) * 256))
            n += 1
        print(f'  imagery tiles: {n}/{(tx1 - tx0 + 1) * (ty1 - ty0 + 1)}', end='\r', flush=True)
    print()
    box = (x0 - tx0 * 256, y0 - ty0 * 256, x1 - tx0 * 256, y1 - ty0 * 256)
    out = mosaic.resize((PIXELS, PIXELS), Image.LANCZOS, box=box)
    out.save(os.path.join(OUT, 'guadalajara_near.jpg'), quality=90, optimize=True)
    print('  saved guadalajara_near.jpg', PIXELS, 'x', PIXELS)


def main():
    os.makedirs(OUT, exist_ok=True)
    hmin_m, hmax_m = build_elevation()
    build_imagery()
    half = HALF_M / HALF_FT_M
    hmin_ft = hmin_m / HALF_FT_M
    hmax_ft = hmax_m / HALF_FT_M
    meta = {
        'theatre': 'Guadalajara (España)',
        'ground_colour': [112, 111, 0],
        'units': 'game half-feet; x east, z north; rows run north to south; heights int16 half-feet (real-world scale)',
        'origin': {'lat': LAT0, 'lon': LON0, 'half_m': HALF_M, 'lat_m_per_deg': LATM, 'lon_m_per_deg': LONM,
                   'lat_s': LAT_S, 'lat_n': LAT_N, 'lon_w': LON_W, 'lon_e': LON_E},
        'attribution': [
            'Sentinel-2 cloudless by EOX IT Services GmbH (contains modified Copernicus Sentinel data), CC BY 4.0 — https://s2maps.eu',
            'Terrain Tiles, AWS Open Data (Mapzen terrarium): SRTM, GMTED and others',
        ],
        'near': {'bounds': [round(-half, 1), round(half, 1), round(-half, 1), round(half, 1)],
                 'pixels': PIXELS, 'heights': HEIGHTS, 'imagery_zoom': IMAGERY_ZOOM, 'elevation_zoom': ELEVATION_ZOOM,
                 'height_range': [int(hmin_ft), int(hmax_ft)]},
        'hills': [],
    }
    meta['far'] = dict(meta['near'])
    with open(os.path.join(OUT, 'guadalajara.json'), 'w') as f:
        json.dump(meta, f, indent=1)
    print('saved guadalajara.json  bounds(half-ft):', meta['near']['bounds'], ' centre lat/lon:', LAT0, LON0)


if __name__ == '__main__':
    main()
