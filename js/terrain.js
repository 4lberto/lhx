// Theatre terrain loaded from the compact assets built by tools/build_assets.py.
// Coordinates: x = east (ft), z = north (ft), y = up (ft, MSL). Data was authored in half-feet (x east, z north).
//
// At load time the 257x257 satellite height grid is enhanced in JS:
//   1. upsampled to 513x513 (bilinear) so ridges have finer geometry,
//   2. vertically exaggerated per theatre (dramatic relief),
//   3. enriched with deterministic procedural relief (rolling ground everywhere + ridged, rough
//      highlands where the terrain is already high).
// Both physics (`height`) and the renderer (`rawH`) use this same grid, so objects, landings,
// line-of-sight and collisions stay consistent.

const ENHANCE = {
  guadalajara: { exag: 1.20, plain: 14, mount: 130, rough: 38 },
  gulf:   { exag: 1.75, plain: 30, mount: 340, rough: 60 },
  asia:   { exag: 1.55, plain: 38, mount: 330, rough: 68 },
  europe: { exag: 2.10, plain: 30, mount: 150, rough: 42 },
};
const ENHANCE_DEFAULT = ENHANCE.gulf;

function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a * (1 - ux) * (1 - uz) + b * ux * (1 - uz) + c * (1 - ux) * uz + d * ux * uz;
}
// smooth fbm in [0,1]; octaves are rotated and offset to hide the grid
function fbm(x, z, oct) {
  let s = 0, amp = 0.5, norm = 0, px = x, pz = z;
  for (let i = 0; i < oct; i++) {
    s += amp * vnoise(px + i * 37.1, pz - i * 17.9);
    norm += amp;
    const nx = px * 0.8 - pz * 0.6, nz = px * 0.6 + pz * 0.8;
    px = nx * 2.03 + 11.3; pz = nz * 2.03 - 7.7;
    amp *= 0.5;
  }
  return s / norm;
}
// ridged multifractal in [0,1]: sharp crests where the noise crosses 0.5
function ridged(x, z, oct) {
  let s = 0, amp = 0.55, norm = 0, px = x, pz = z;
  for (let i = 0; i < oct; i++) {
    const v = 1 - Math.abs(2 * vnoise(px + i * 19.3, pz + i * 41.7) - 1);
    s += amp * v * v;
    norm += amp;
    const nx = px * 0.8 - pz * 0.6, nz = px * 0.6 + pz * 0.8;
    px = nx * 2.07 + 5.1; pz = nz * 2.07 + 9.4;
    amp *= 0.5;
  }
  return s / norm;
}
const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Theatre {
  constructor(json) {
    this.id = json.id;
    this.theatre = json.theatre;
    const b = json.bounds;
    this.xmin = b[0] / 2; this.xmax = b[1] / 2;
    this.zmin = b[2] / 2; this.zmax = b[3] / 2;
    this.spanX = this.xmax - this.xmin;
    this.spanZ = this.zmax - this.zmin;
    this.centre = { x: (this.xmin + this.xmax) / 2, z: (this.zmin + this.zmax) / 2 };

    // ---- decode the 257x257 satellite height grid (feet) ----
    const G0 = json.grid, N0 = G0 + 1;
    const bin = atob(json.heights);
    const base = new Float32Array(N0 * N0);
    let hlo = Infinity, hhi = -Infinity;
    for (let i = 0; i < N0 * N0; i++) {
      const v = (json.hmin + bin.charCodeAt(i) * json.hstep) * 0.5;
      base[i] = v;
      if (v < hlo) hlo = v; if (v > hhi) hhi = v;
    }

    // ---- enhance: upsample to 513x513 ----
    const G = 512, N = G + 1;
    const grid = new Float32Array(N * N);
    for (let r = 0; r < N; r++) {
      const fr = r * G0 / G, r0 = Math.min(G0 - 1, Math.floor(fr)), r1 = r0 + 1, tr = fr - r0;
      for (let c = 0; c < N; c++) {
        const fc = c * G0 / G, c0 = Math.min(G0 - 1, Math.floor(fc)), c1 = c0 + 1, tc = fc - c0;
        const v = (base[r0 * N0 + c0] * (1 - tc) + base[r0 * N0 + c1] * tc) * (1 - tr) + (base[r1 * N0 + c0] * (1 - tc) + base[r1 * N0 + c1] * tc) * tr;
        grid[r * N + c] = v;
      }
    }

    // ---- vertical exaggeration + procedural relief ----
    const cfg = ENHANCE[this.id] || ENHANCE_DEFAULT;
    const ref = hlo;
    const hiEx = ref + (hhi - ref) * cfg.exag;
    const cellX = this.spanX / G, cellZ = this.spanZ / G;
    const fPlain = 1 / 9000, fRidge = 1 / 4200, fRough = 1 / 1350, fFine = 1 / 520;
    let minH = Infinity, maxH = -Infinity;
    for (let r = 0; r < N; r++) {
      const wz = this.zmax - r * cellZ; // row 0 = north
      for (let c = 0; c < N; c++) {
        const wx = this.xmin + c * cellX;
        const i = r * N + c;
        let h = ref + (grid[i] - ref) * cfg.exag;
        const mf = smoothstep(0.20, 0.70, (h - ref) / Math.max(1, hiEx - ref)); // 0 plains .. 1 highlands
        // rolling ground everywhere (dunes, gentle hills)
        const roll = (fbm(wx * fPlain, wz * fPlain, 3) - 0.5) * 2;
        // ridged highlands + roughness where the base terrain is already high
        const ridge = ridged(wx * fRidge, wz * fRidge, 3) - 0.42;
        const rough = (fbm(wx * fRough + 91.7, wz * fRough - 43.1, 3) - 0.5) * 2;
        const fine = (fbm(wx * fFine - 17.3, wz * fFine + 61.9, 2) - 0.5) * 2;
        h += cfg.plain * roll * (0.55 + 0.45 * mf);
        h += mf * cfg.mount * ridge;
        h += mf * cfg.rough * (rough * 0.75 + fine * 0.35);
        // never carve below sea level
        if (h < 4) h = 4 + (h - 4) * 0.15;
        grid[i] = h;
        if (h < minH) minH = h; if (h > maxH) maxH = h;
      }
    }
    this.h = grid;
    this.G = G; this.N = N;
    this.hmin = minH; this.hmax = maxH;
  }

  rawH(row, col) { return this.h[row * this.N + col]; }

  height(x, z) {
    let c = ((x - this.xmin) / this.spanX) * this.G;
    let r = ((this.zmax - z) / this.spanZ) * this.G;
    if (c < 0) c = 0; else if (c > this.G) c = this.G;
    if (r < 0) r = 0; else if (r > this.G) r = this.G;
    const c0 = Math.min(Math.floor(c), this.G - 1), r0 = Math.min(Math.floor(r), this.G - 1);
    const tc = c - c0, tr = r - r0;
    const h00 = this.h[r0 * this.N + c0], h01 = this.h[r0 * this.N + c0 + 1], h10 = this.h[(r0 + 1) * this.N + c0], h11 = this.h[(r0 + 1) * this.N + c0 + 1];
    return (h00 * (1 - tc) + h01 * tc) * (1 - tr) + (h10 * (1 - tc) + h11 * tc) * tr;
  }
  frac(fx, fz) {
    return { x: this.xmin + fx * this.spanX, z: this.zmin + fz * this.spanZ };
  }
  inBounds(x, z, margin = 0) {
    return x > this.xmin + margin && x < this.xmax - margin && z > this.zmin + margin && z < this.zmax - margin;
  }
  // to pixel in a square minimap image (row 0 = north)
  mapUV(x, z) {
    return { u: (x - this.xmin) / this.spanX, v: (this.zmax - z) / this.spanZ };
  }
}
