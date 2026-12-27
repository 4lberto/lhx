// Procedural low-poly models (in the spirit of the flat-shaded meshes of the 1990 original).
// Every model faces -Z (north at heading 0), +X is right, +Y is up, origin at the ground contact point.
import * as THREE from '../vendor/three.module.min.js';

const matCache = new Map();
export function mat(color, extra) {
  const key = color + (extra ? JSON.stringify(extra) : '');
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .92, metalness: .05, flatShading: true }, extra || {}));
    matCache.set(key, m);
  }
  return m;
}
const glassMat = () => mat(0x0c1a2c, { roughness: .25, metalness: .4 });

function add(g, geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, name) {
  const m = new THREE.Mesh(geo, mat(color));
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  if (name) m.name = name;
  g.add(m); return m;
}
const B = (g, w, h, d, color, x, y, z, rx, ry, rz, name) => add(g, new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz, name);
const C = (g, rTop, rBot, h, seg, color, x, y, z, rx, ry, rz, name) => add(g, new THREE.CylinderGeometry(rTop, rBot, h, seg), color, x, y, z, rx, ry, rz, name);
const S = (g, r, color, x, y, z, sx = 1, sy = 1, sz = 1, name) => {
  const m = add(g, new THREE.SphereGeometry(r, 8, 6), color, x, y, z, 0, 0, 0, name); m.scale.set(sx, sy, sz); return m;
};
const K = (g, r, h, seg, color, x, y, z, rx, ry, rz, name) => add(g, new THREE.ConeGeometry(r, h, seg), color, x, y, z, rx, ry, rz, name);

// ---------------------------------------------------------------- rotor helper
function rotorBlades(g, r, blades, color, name, disc = true) {
  const hub = new THREE.Group(); hub.name = name;
  hub.add(new THREE.Mesh(new THREE.CylinderGeometry(r * .07 + .3, r * .07 + .3, 1.2, 8), mat(0x222222)));
  for (let i = 0; i < blades; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(r * 2, .12, r * .16), mat(color));
    b.rotation.y = (i / blades) * Math.PI + (i % 2 ? Math.PI / 2 : 0) * 0;
    b.position.y = .2;
    hub.add(b);
  }
  if (disc) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .05, 20), mat(0x0c0c0c, { transparent: true, opacity: .13, depthWrite: false }));
    d.name = 'blur'; d.position.y = .35; hub.add(d);
  }
  g.add(hub);
  return hub;
}

// ---------------------------------------------------------------- helicopters
function heli(o) {
  const g = new THREE.Group();
  const { len, wid, body, belly, accent, canopy, rotorR, tailLen, tailH, kind } = o;
  const y0 = o.gear || 3.5;
  const midY = y0 + o.h * .45;
  // fuselage
  B(g, wid, o.h, len * .55, body, 0, midY, -len * .06);
  B(g, wid * .82, o.h * .5, len * .25, body, 0, midY - o.h * .1, -len * .38);          // nose
  K(g, wid * .5, len * .16, 6, belly, 0, midY - o.h * .18, -len * .52, -Math.PI / 2, 0, 0); // nose cone
  B(g, wid * .86, o.h * .38, len * .62, belly, 0, midY - o.h * .42, -len * .02);       // belly
  B(g, wid * .62, o.h * .34, len * .2, canopy, 0, midY + o.h * .42, -len * .27, -.18); // canopy
  B(g, wid * .72, o.h * .42, len * .22, accent, 0, midY + o.h * .3, len * .1);         // engine housing
  // exhausts
  C(g, 1.1, 1.2, 3.5, 6, 0x1e1e1e, wid * .42, midY + o.h * .36, len * .16, 0, 0, 1.2);
  C(g, 1.1, 1.2, 3.5, 6, 0x1e1e1e, -wid * .42, midY + o.h * .36, len * .16, 0, 0, -1.2);
  // tail boom
  const tz0 = len * .22;
  B(g, wid * .36, o.h * .34, tailLen, accent, 0, midY + o.h * .22, tz0 + tailLen / 2);
  B(g, wid * .30, o.h * .4, tailLen * .45, body, 0, midY + o.h * .12, tz0 + tailLen * .28);
  // vertical fin + stabiliser
  B(g, .7, tailH, tailLen * .2 + 2, body, 0, midY + o.h * .22 + tailH * .35, tz0 + tailLen - 1.5, .25);
  B(g, o.tailspan || 7, .45, 2.6, accent, 0, midY + o.h * .22, tz0 + tailLen * .72, 0, 0, 0);
  // tail rotor
  const tr = new THREE.Group(); tr.name = 'tailrotor';
  tr.position.set((o.tailSide || 1) * 1.1, midY + o.h * .55 + tailH * .3, tz0 + tailLen + .4);
  for (let i = 0; i < 2; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(.22, tailH * 1.2, .9), mat(0x151515));
    b.rotation.x = i * Math.PI / 2; tr.add(b);
  }
  g.add(tr);
  // main rotor
  const rm = new THREE.Group(); rm.name = 'rotor';
  rm.position.set(0, midY + o.h * .62 + 2.2, -len * .02);
  C(rm, .5, .6, 3, 8, 0x2a2a2a, 0, 0, 0);
  rotorBlades(rm, rotorR, o.blades || 4, 0x101010, 'spin');
  g.add(rm);
  // landing gear
  if (o.wheels !== false) {
    const wc = 0x101010;
    S(g, 1.6, wc, wid * .5, 1.6, -len * .28);
    S(g, 1.6, wc, -wid * .5, 1.6, -len * .28);
    S(g, 1.3, wc, 0, 1.3, len * .26);
  }
  // wings / weapon pods
  if (o.wings) {
    const wy = midY - o.h * .02, wz = -len * .1, span = o.wingSpan;
    B(g, span, .7, 5, body, 0, wy, wz);
    for (const sx of [-1, 1]) {
      const px = sx * span * .38;
      if (o.pods === 'rocket') C(g, 1.6, 1.6, 8, 7, 0x3a3a2c, px, wy - 2.2, wz - .5, Math.PI / 2, 0, 0);
      else if (o.pods === 'missile') {
        C(g, 1.2, 1.2, 7, 6, 0x4a4a3a, px, wy - 2.0, wz - .5, Math.PI / 2, 0, 0);
        C(g, 1.2, 1.2, 7, 6, 0x4a4a3a, sx * span * .46, wy - 2.0, wz - .5, Math.PI / 2, 0, 0);
      } else if (o.pods === 'missile4') {
        C(g, .9, .9, 9, 6, 0x555548, px, wy - 1.8, wz - 1.5, Math.PI / 2, 0, 0);
        C(g, .9, .9, 9, 6, 0x555548, px, wy - 1.8, wz + 1.5, Math.PI / 2, 0, 0);
      }
    }
    if (o.tailTooth) { B(g, 1.2, 7, 1.6, body, 0, midY + o.h * .05, tz0 + tailLen + 1, .3); }
  }
  return g;
}

function osprey() {
  const g = new THREE.Group();
  const white = 0xd8d8d0, grey = 0x9fa3a6, dark = 0x34383c, red = 0xb22a22;
  const y = 9;
  // fuselage
  B(g, 8.5, 8, 46, white, 0, y + 4, 0);
  B(g, 7.4, 6, 10, white, 0, y + 2.4, -26);
  K(g, 3.7, 9, 6, grey, 0, y + 2.2, -34.5, -Math.PI / 2, 0, 0);
  B(g, 8.8, 1.6, 46, grey, 0, y + .4, 0);
  B(g, 6.2, 3.2, 10, glassMat(), 0, y + 6.4, -21);
  B(g, 8.9, 1.4, 30, red, 0, y + 4.3, 6);           // red cheat line
  // tail
  B(g, 5.5, 5.5, 14, white, 0, y + 8, 27);
  B(g, .9, 16, 9, white, 0, y + 15, 33, .35);
  B(g, 18, .8, 5, grey, 0, y + 9.5, 31);
  // wing
  B(g, 52, 1.6, 8, grey, 0, y + 10.5, -1);
  // nacelles + rotors (tilt)
  for (const sx of [-1, 1]) {
    const nac = new THREE.Group(); nac.name = sx < 0 ? 'nacelleL' : 'nacelleR';
    nac.position.set(sx * 23, y + 10, -1);
    B(nac, 5, 5.4, 16, grey, 0, 1.6, 0);
    K(nac, 2.5, 5, 6, dark, 0, 1.6, -10.2, -Math.PI / 2, 0, 0);
    const ro = new THREE.Group(); ro.name = sx < 0 ? 'rotorL' : 'rotorR';
    ro.position.set(0, 5.2, -1);
    C(ro, .7, .7, 2.4, 6, 0x222222, 0, .4, 0);
    rotorBlades(ro, 19, 3, 0x121212, 'spin');
    nac.add(ro);
    g.add(nac);
  }
  // gear
  S(g, 1.7, 0x101010, 4.4, 1.7, -20); S(g, 1.7, 0x101010, -4.4, 1.7, -20);
  S(g, 1.6, 0x101010, 4.2, 1.6, 10); S(g, 1.6, 0x101010, -4.2, 1.6, 10);
  return g;
}

function jet() {
  const g = new THREE.Group();
  const camo = 0x5f6648, camo2 = 0x4a5236, bellyc = 0x9aa6b4, dark = 0x20262c;
  // fuselage
  C(g, 2.4, 2.9, 46, 8, camo, 0, 9, 0, Math.PI / 2, 0, 0);
  K(g, 2.4, 11, 8, camo, 0, 9, -28.5, -Math.PI / 2, 0, 0);
  // nose intake
  B(g, 3.2, 3, 6, dark, 0, 7.6, -23);
  // canopy
  B(g, 2.6, 2.4, 8, glassMat(), 0, 12, -15, -.2);
  // swept wings (boxes)
  B(g, 13, .8, 13, camo2, 10.5, 8.6, 2, 0, -0.55, 0.08);
  B(g, 13, .8, 13, camo2, -10.5, 8.6, 2, 0, 0.55, -0.08);
  K(g, 2.6, 7, 5, camo2, 12.5, 8.8, 8.5, 0, 0, -Math.PI / 2);
  K(g, 2.6, 7, 5, camo2, -12.5, 8.8, 8.5, 0, 0, Math.PI / 2);
  // tail
  B(g, 9, .7, 6, camo2, 4.5, 9.6, 21, 0, -0.45, 0);
  B(g, 9, .7, 6, camo2, -4.5, 9.6, 21, 0, 0.45, 0);
  B(g, .9, 13, 9, camo, 0, 16, 20, .35);
  // engine nozzles
  C(g, 2.3, 2.6, 8, 8, dark, 0, 9.2, 25, Math.PI / 2, 0, 0);
  // underwing pylons
  B(g, 1, 2.2, 5, dark, 10, 7.2, -1); B(g, 1, 2.2, 5, dark, -10, 7.2, -1);
  return g;
}

// ---------------------------------------------------------------- ground vehicles
function tank(o) {
  const g = new THREE.Group();
  const { hull, turret, track = 0x161616, len = 22, wid = 10 } = o;
  B(g, wid, 3.4, len, hull, 0, 3.4, 0);
  B(g, wid * .8, 1.6, len * .8, hull, 0, 5.6, 0);
  B(g, 2.6, 3.2, len * 1.04, track, -wid * .46, 2.2, 0);
  B(g, 2.6, 3.2, len * 1.04, track, wid * .46, 2.2, 0);
  C(g, wid * .32, wid * .38, 3.2, 7, turret, 0, 6.7, -1.5);
  S(g, 2.6, turret, 0, 7.6, -1.5, 1, .65, 1);
  C(g, .55, .7, len * .72, 6, turret, 0, 7.9, -len * .52, Math.PI / 2, 0, 0);
  B(g, .9, .9, 1.6, 0x111111, 0, 7.9, -len * .9);
  if (o.era) { B(g, wid * .86, .8, len * .9, 0x2c3320, 0, 5.3, 0); }
  return g;
}

function apc(o) {
  const g = new THREE.Group();
  const { hull, turret, len = 19, wid = 9 } = o;
  B(g, wid, 4.2, len, hull, 0, 4.2, 0);
  B(g, wid * .8, 1.4, len * .7, hull, 0, 6.8, -len * .05);
  B(g, 2.4, 3.4, len * 1.02, 0x161616, -wid * .45, 2.2, 0);
  B(g, 2.4, 3.4, len * 1.02, 0x161616, wid * .45, 2.2, 0);
  if (turret) {
    C(g, 2.2, 2.6, 2.4, 6, turret, 0, 8, -2);
    C(g, .35, .4, 9, 5, turret, 0, 8.6, -7.5, Math.PI / 2, 0, 0);
  }
  return g;
}

function truck(o) {
  const g = new THREE.Group();
  const { cab = 0x4c5a38, cargo = 0x6b5a3a, len = 22 } = o;
  B(g, 8, 7, 7, cab, 0, 7.5, -len * .34);
  B(g, 6.6, 2.4, 1, glassMat(), 0, 9.4, -len * .34 - 3.55);
  B(g, 8.4, 6.5, len * .58, cargo, 0, 7, len * .16);
  B(g, 8.6, .6, len * .6, 0x2a2a2a, 0, 10.4, len * .16);
  for (const z of [-len * .33, len * .05, len * .3]) {
    B(g, 1.6, 3.6, 3.6, 0x111111, -4.1, 1.9, z); B(g, 1.6, 3.6, 3.6, 0x111111, 4.1, 1.9, z);
  }
  return g;
}

function samSa6() {
  const g = new THREE.Group();
  const c = 0x55603a, d = 0x38402a;
  B(g, 10, 3.8, 23, c, 0, 3.8, 0);
  B(g, 2.6, 3.6, 24, 0x151515, -4.6, 2.2, 0); B(g, 2.6, 3.6, 24, 0x151515, 4.6, 2.2, 0);
  B(g, 8, 2.6, 10, d, 0, 6.6, -3);
  // two big launcher arms with missiles pointing forward/up
  for (const sx of [-1, 1]) {
    B(g, 1.6, 2, 20, d, sx * 3.2, 9.4, -1, -0.5);
    C(g, 1.05, 1.05, 20, 7, 0xb9b9a6, sx * 4.3, 10.8, -1.5, -0.5 + Math.PI / 2, 0, 0);
    K(g, 1.05, 3, 7, 0x9a2a22, sx * 4.3, 10.8 - Math.sin(.5) * 11.4, -1.5 - Math.cos(.5) * 11.4, -0.5 + Math.PI / 2, 0, 0);
  }
  // radar dish on top
  C(g, 3.2, 3.2, .7, 10, 0xcfcfc0, 0, 9.2, 4.2, 1.2, 0, 0);
  return g;
}

function samSa8() {
  const g = new THREE.Group();
  const c = 0x5a5f42, d = 0x3c402c;
  B(g, 9, 4.2, 20, c, 0, 5, 0);
  B(g, 8.4, 2, 5, c, 0, 7.6, -9.2);
  for (const z of [-6, 0, 6]) { S(g, 2.8, 0x151515, -4.6, 2.8, z, .7, 1, 1); S(g, 2.8, 0x151515, 4.6, 2.8, z, .7, 1, 1); }
  C(g, 4.4, 4.6, 4, 8, d, 0, 9.4, 1);
  // 6 missile tubes
  for (const sx of [-1, 1]) for (const dy of [0, 1]) {
    C(g, .95, .95, 12, 6, 0xb9b9a6, sx * 2.4, 11 + dy * 2.2, -4.5 + dy * 1.5, Math.PI / 2 - .22, 0, 0);
  }
  C(g, 2.8, 2.8, .6, 10, 0xcfcfc0, 0, 13.2, 2.6, 1.1, 0, 0);
  return g;
}

function zsu23() {
  const g = new THREE.Group();
  const c = 0x4f5a38, d = 0x39422a;
  B(g, 10, 3.6, 21, c, 0, 3.6, 0);
  B(g, 2.6, 3.6, 22, 0x151515, -4.6, 2.2, 0); B(g, 2.6, 3.6, 22, 0x151515, 4.6, 2.2, 0);
  C(g, 3.4, 4, 3.6, 7, d, 0, 7.2, -2);
  B(g, 6, 2.6, 5, d, 0, 9.4, -2);
  for (const sx of [-1, 1]) for (const dy of [0, 1]) {
    C(g, .35, .4, 12, 5, 0x2a2a2a, sx * 1.2, 9.7 + dy * 1.1, -10, Math.PI / 2, 0, 0);
  }
  C(g, 2.4, 2.4, .6, 10, 0xbdbdb0, 0, 11.8, 3, 1.15, 0, 0);
  return g;
}

function zsu57() {
  const g = new THREE.Group();
  const c = 0x525c3c, d = 0x3c442a;
  B(g, 8, 2.2, 11, d, 0, 1.1, 0);
  B(g, 3, 6, 3, c, 0, 5, 0);
  B(g, 5, 3, 4, c, 0, 8.4, 0);
  C(g, .55, .65, 24, 6, 0x2c2c2c, 0, 13.2, -9, Math.PI / 2 - .42, 0, 0);
  S(g, 2.2, 0xcfcfc0, 2.2, 10.4, 1.6, .35, 1, 1);
  S(g, 1.7, 0x151515, 4.5, 1.7, 0, .6, 1, 1); S(g, 1.7, 0x151515, -4.5, 1.7, 0, .6, 1, 1);
  return g;
}

function radarTruck() {
  const g = new THREE.Group();
  const c = 0x55603a, d = 0x3a422a;
  B(g, 8, 6, 22, c, 0, 5.6, 0);
  B(g, 7.6, 4, 8, c, 0, 5, -12);
  for (const z of [-11, 4, 10]) { B(g, 1.8, 3.6, 3.6, 0x141414, -4.2, 1.9, z); B(g, 1.8, 3.6, 3.6, 0x141414, 4.2, 1.9, z); }
  // big mesh dish
  const dish = C(g, 7.5, 7.5, 1, 14, 0xc9cfc4, 0, 15.5, 2, 1.25, 0, .25);
  dish.material = mat(0xc9cfc4, { side: THREE.DoubleSide });
  C(g, .5, .5, 10, 6, d, 0, 11.5, 3.2);
  return g;
}

function bunker() {
  const g = new THREE.Group();
  const concrete = 0x74735f, dark = 0x1b1b16, earth = 0x5d553b;
  const dome = add(g, new THREE.SphereGeometry(30, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), concrete, 0, 0, 0);
  dome.scale.set(1, .55, 1);
  B(g, 22, 3.2, 3, dark, 0, 8, -27.5);
  B(g, 9, 12, 4, 0x55544a, 0, 6, -28.8);
  B(g, 70, 4, 70, earth, 0, 1.8, 0);
  C(g, 2.2, 2.2, 14, 6, 0x44443a, 16, 16, 8);
  return g;
}

function factory() {
  const g = new THREE.Group();
  B(g, 92, 34, 52, 0x7d776a, 0, 17, 0);
  B(g, 96, 3, 56, 0x5c574d, 0, 35, 0);
  C(g, 4, 4.5, 48, 8, 0x8a8478, -28, 58, 4);
  C(g, 3.2, 3.8, 40, 8, 0x8a8478, 28, 54, -6);
  for (let i = -3; i <= 3; i++) B(g, 6, 8, 1, 0x27303a, i * 12, 16, -26.2);
  return g;
}

function hangar() {
  const g = new THREE.Group();
  B(g, 42, 16, 46, 0x606a70, 0, 8, 0);
  const roof = add(g, new THREE.CylinderGeometry(21, 21, 46, 10, 1, false, 0, Math.PI), 0x768188, 0, 16, 0, Math.PI / 2, 0, Math.PI / 2);
  B(g, 22, 12, 1, 0x1b2228, 0, 6, -23.2);
  return g;
}

function house() {
  const g = new THREE.Group();
  B(g, 26, 14, 20, 0xb3a585, 0, 7, 0);
  const roof = K(g, 20, 12, 4, 0x8a5236, 0, 20, 0, 0, Math.PI / 4, 0);
  roof.scale.set(1.15, 1, .85);
  B(g, 5, 8, 1, 0x3a2a1a, 2, 4, -10.4);
  B(g, 4, 4, 1, 0x27303a, -6, 8, -10.4);
  return g;
}

function tent() {
  const g = new THREE.Group();
  K(g, 16, 12, 4, 0x56613c, 0, 6, 0, 0, Math.PI / 4, 0);
  return g;
}

function oilTanks() {
  const g = new THREE.Group();
  C(g, 9, 9, 20, 10, 0xb8b8ac, -11, 10, 0); C(g, 9, 9, 20, 10, 0xa8a89c, 11, 10, 2);
  C(g, 6, 6, 14, 10, 0xb8b8ac, 0, 7, 16);
  return g;
}

function tower() {
  const g = new THREE.Group();
  B(g, 6, 38, 6, 0x8a8a80, 0, 19, 0);
  B(g, 16, 9, 16, 0x6e7880, 0, 42, 0);
  B(g, 16.4, 3, 16.4, 0x222a30, 0, 44, 0);
  S(g, 1, 0xff3030, 0, 48, 0);
  return g;
}

function crate() {
  const g = new THREE.Group();
  B(g, 12, 7, 12, 0x9a7a3a, 0, 3.5, 0);
  B(g, 12.4, 1.2, 12.4, 0xffcc33, 0, 6.6, 0);
  B(g, 3, 7.3, 12.6, 0x2a2a2a, 0, 3.5, 0);
  return g;
}

function palm() {
  const g = new THREE.Group();
  C(g, .9, 1.3, 32, 6, 0x6b5230, 0, 16, 0, .06, 0, .07);
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(3.2, 20, 4), mat(0x2c5a2c));
    leaf.position.set(Math.cos(a) * 7, 34, Math.sin(a) * 7);
    leaf.rotation.set(Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15);
    leaf.scale.set(1, 1, .28);
    g.add(leaf);
  }
  return g;
}

function tree() {
  const g = new THREE.Group();
  C(g, .8, 1.1, 10, 6, 0x5a4228, 0, 5, 0);
  K(g, 9, 22, 6, 0x2f5a2f, 0, 20, 0);
  K(g, 6.5, 14, 6, 0x3a6a36, 0, 30, 0);
  return g;
}

function man(color) {
  const g = new THREE.Group();
  B(g, 2.2, 5.2, 1.6, color, 0, 4, 0);
  S(g, 1.3, 0xb08a66, 0, 7.6, 0);
  B(g, 2, .6, 2.6, color, 0, 7.9, 0);
  return g;
}

// ---------------------------------------------------------------- builders by kind
const BUILDERS = {
  // player & enemy aircraft
  apache: () => heli({ len: 46, wid: 6.4, h: 7.5, body: 0x3f4a2c, belly: 0x2c3320, accent: 0x4c5636, canopy: 0x0c1a2c, rotorR: 24, tailLen: 21, tailH: 8, tailspan: 8, wings: true, wingSpan: 15, pods: 'rocket', gear: 5, blades: 4, tailSide: 1 }),
  lhx: () => heli({ len: 42, wid: 5.2, h: 6.2, body: 0x3d434b, belly: 0x2a2f35, accent: 0x4a525c, canopy: 0x0d1a26, rotorR: 20, tailLen: 22, tailH: 7.5, tailspan: 7, wings: true, wingSpan: 11, pods: 'missile4', gear: 4, blades: 5, tailSide: -1 }),
  blackhawk: () => heli({ len: 48, wid: 7.4, h: 9, body: 0x33383d, belly: 0x24282c, accent: 0x3c4248, canopy: 0x0c1a2c, rotorR: 27, tailLen: 21, tailH: 8, tailspan: 8, gear: 6, blades: 4, tailSide: 1 }),
  osprey: () => osprey(),
  hind: () => heli({ len: 52, wid: 7, h: 9.5, body: 0x4e5634, belly: 0x333a24, accent: 0x5b4a30, canopy: 0x13202a, rotorR: 26, tailLen: 22, tailH: 7, tailspan: 8, wings: true, wingSpan: 17, pods: 'rocket', gear: 6, blades: 5, tailSide: -1 }),
  havoc: () => heli({ len: 48, wid: 6.4, h: 8, body: 0x3d452e, belly: 0x2a3020, accent: 0x4a4a38, canopy: 0x101c28, rotorR: 24, tailLen: 23, tailH: 8.5, tailspan: 8, wings: true, wingSpan: 14, pods: 'missile', gear: 5, blades: 5, tailSide: -1 }),
  uh60: () => heli({ len: 48, wid: 7.4, h: 9, body: 0x3a4148, belly: 0x2a3036, accent: 0x444c53, canopy: 0x0c1a2c, rotorR: 27, tailLen: 21, tailH: 8, tailspan: 8, gear: 6, blades: 4, tailSide: 1 }),
  mig27: () => jet(),

  // tanks / apcs
  t72: () => tank({ hull: 0x4b5733, turret: 0x3e4a2c, era: true }),
  t55: () => tank({ hull: 0x59603c, turret: 0x495034, len: 21 }),
  m1: () => tank({ hull: 0x7d7450, turret: 0x6c6344, track: 0x1e1e1c, len: 23, wid: 11 }),
  bmp2: () => apc({ hull: 0x4e5a36, turret: 0x3e4a2c }),
  btr70: () => apc({ hull: 0x56603c, turret: 0x3e4a2c, len: 20 }),
  m2: () => apc({ hull: 0x6f6c4e, turret: 0x5c5940 }),
  m113: () => apc({ hull: 0x6d6c50 }),
  brdm: () => apc({ hull: 0x4f5a38, len: 15, wid: 7.5 }),
  truck: () => truck({ cab: 0x4c5a38, cargo: 0x64583c }),
  ftruck: () => truck({ cab: 0x6b6c4a, cargo: 0x5c6044 }),

  // air defence
  sa6: () => samSa6(),
  sa8: () => samSa8(),
  zsu23: () => zsu23(),
  zsu57: () => zsu57(),
  radar: () => radarTruck(),

  // structures / scenery
  bunker: () => bunker(),
  factory: () => factory(),
  hangar: () => hangar(),
  house: () => house(),
  tent: () => tent(),
  oil: () => oilTanks(),
  tower: () => tower(),
  crate: () => crate(),
  palm: () => palm(),
  tree: () => tree(),
  man: () => man(0x5a5036),
  fman: () => man(0x3c4a5a),
};

const protoCache = new Map();
export function createModel(kind) {
  let p = protoCache.get(kind);
  if (!p) {
    const b = BUILDERS[kind] || BUILDERS.truck;
    p = b();
    protoCache.set(kind, p);
  }
  const g = p.clone(true);
  // collect animated parts
  const info = { rotors: [], tailrotors: [], blades: [], nacelles: [], rotorsL: [], rotorsR: [] };
  g.traverse(o => {
    if (o.name === 'rotor') info.rotors.push(o);
    else if (o.name === 'tailrotor') info.tailrotors.push(o);
    else if (o.name === 'spin') info.blades.push(o);
    else if (o.name === 'nacelleL') info.nacelles.push({ o, side: -1 });
    else if (o.name === 'nacelleR') info.nacelles.push({ o, side: 1 });
    else if (o.name === 'rotorL') info.rotorsL.push(o);
    else if (o.name === 'rotorR') info.rotorsR.push(o);
  });
  g.userData.anim = info;
  return g;
}
