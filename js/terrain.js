// Theatre terrain loaded from the compact assets built by tools/build_assets.py.
// Coordinates: x = east (ft), z = north (ft), y = up (ft, MSL). Data was authored in half-feet (x east, z north).
export class Theatre {
  constructor(json) {
    this.id = json.id;
    this.theatre = json.theatre;
    const b = json.bounds;
    this.xmin = b[0] / 2; this.xmax = b[1] / 2;
    this.zmin = b[2] / 2; this.zmax = b[3] / 2;
    this.spanX = this.xmax - this.xmin;
    this.spanZ = this.zmax - this.zmin;
    this.G = json.grid; this.N = this.G + 1;
    this.hmin = json.hmin; this.hstep = json.hstep;
    const bin = atob(json.heights);
    this.h = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) this.h[i] = bin.charCodeAt(i);
    this.centre = { x: (this.xmin + this.xmax) / 2, z: (this.zmin + this.zmax) / 2 };
  }
  rawH(row, col) {
    return (this.hmin + this.h[row * this.N + col] * this.hstep) * 0.5; // feet
  }
  height(x, z) {
    let c = ((x - this.xmin) / this.spanX) * this.G;
    let r = ((this.zmax - z) / this.spanZ) * this.G;
    if (c < 0) c = 0; else if (c > this.G) c = this.G;
    if (r < 0) r = 0; else if (r > this.G) r = this.G;
    const c0 = Math.min(Math.floor(c), this.G - 1), r0 = Math.min(Math.floor(r), this.G - 1);
    const tc = c - c0, tr = r - r0;
    const h00 = this.rawH(r0, c0), h01 = this.rawH(r0, c0 + 1), h10 = this.rawH(r0 + 1, c0), h11 = this.rawH(r0 + 1, c0 + 1);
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
