// Simulation core for LHX Web Edition: flight model, weapons, AI, missions.
// Coordinates: x = east (ft), y = up (ft MSL), z = north (ft). heading: radians clockwise from north.
import { G, KN, DEG, WEAPON_DEFS, AIRCRAFT, UNIT_DEFS } from './config.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

function distPointSegment(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const ls = abx * abx + aby * aby + abz * abz;
  let t = ls > 0 ? (apx * abx + apy * aby + apz * abz) / ls : 0;
  t = clamp(t, 0, 1);
  const cx = ax + abx * t - px, cy = ay + aby * t - py, cz = az + abz * t - pz;
  return Math.hypot(cx, cy, cz);
}

export class Game {
  constructor(theatre, mission, aircraftId) {
    this.theatre = theatre;
    this.mission = mission;
    this.acId = aircraftId;
    this.ac = AIRCRAFT[aircraftId];
    this.time = 0;
    this.state = 'flying'; // flying | won | lost
    this.timeScale = 1;
    this.failReason = null;
    this.units = [];
    this.projectiles = [];
    this.decoys = [];
    this.events = [];
    this.messages = [];
    this.nextId = 1;
    this.camShake = 0;
    this.stats = { kills: 0, friendlyKills: 0, score: 0, shots: 0, hits: 0, noScore: false };
    this.waypointIdx = 0;
    this.targetId = null;
    this._warnCd = { bounds: 0, alt: 0, ammo: 0, rearm: 0, base: 0 };

    const sp = mission.spawn;
    const bp = theatre.frac(sp.fx, sp.fz);
    this.basePoint = { x: bp.x, z: bp.z };
    if (mission.pickup) this.pickupPoint = theatre.frac(mission.pickup.fx, mission.pickup.fz);

    this._initPlayer(sp, bp);
    this._initUnits();
    this.objectives = mission.objectives.map(o => Object.assign({ done: false, failed: false, t: 0, total: 0, alive: 0 }, o));
    this.mfdModes = this.ac.mfds.map(() => 0);
    this.threats = { locking: [], missiles: [], air: [], samsNear: 0 };
    this._refreshObjectives();
    const first = this.targetableUnits().sort((a, b) => this._d2(a) - this._d2(b))[0];
    this.targetId = first ? first.id : null;
  }

  // ------------------------------------------------------------ setup
  _initPlayer(sp, bp) {
    const ac = this.ac, th = this.theatre;
    const ground = th.height(bp.x, bp.z);
    this.player = {
      x: bp.x, y: ground + ac.gearHeight, z: bp.z, vx: 0, vy: 0, vz: 0,
      heading: (sp.heading || 0) * DEG, pitch: 0, roll: 0,
      throttle: 0, onGround: true, mode: 'heli', gearDown: true,
      health: ac.health, maxHealth: ac.health,
      weapons: ac.weapons.map(w => ({ id: w.id, ammo: w.ammo, max: w.ammo })),
      sel: 0, chaff: ac.chaff, flares: ac.flares, radarJam: false, irJam: false,
      fireCd: 0, cmCd: 0, hitFlash: 0, rearmT: 0, carry: false, resumed: false,
      agl: 0, speed: 0, threats: { lock: 0, missile: 0 },
    };
  }

  _initUnits() {
    const th = this.theatre;
    for (const u of this.mission.units) {
      const def = UNIT_DEFS[u.kind];
      if (!def) { console.warn('unknown unit kind', u.kind); continue; }
      const pos = th.frac(u.fx, u.fz);
      const side = u.side || (def.side === 'friendly' ? 'friendly' : (def.cat === 'deco' ? 'neutral' : 'enemy'));
      const air = !!def.air && !u.onGround;
      const g = th.height(pos.x, pos.z);
      const sc = def.scale || 1;
      const unit = {
        id: this.nextId++, kind: u.kind, def, side, name: u.name || def.name, cat: def.cat, air,
        tag: u.tag || null, behavior: u.behavior || (air ? 'air' : 'static'),
        x: pos.x, z: pos.z, y: air ? g + (u.agl || def.agl || 450) : g,
        heading: (u.heading || 0) * DEG,
        hp: def.hp, maxHp: def.hp, alive: true,
        radius: def.radius * sc, height: (def.height || 10) * sc, scale: sc,
        route: (u.route || []).map(([fx, fz]) => th.frac(fx, fz)), routeIdx: 0,
        delay: u.delay || 0, baseSpeed: air ? 0 : (def.moveSpeed || 0),
        prefer: u.prefer || null, onGround: !!u.onGround,
        lockT: 0, samState: 'idle', reloadT: rnd(1.0, 2.5), fireT: 0, groundT: rnd(.5, 2), aaT: rnd(.2, .8),
        airT: rnd(1.5, 3.5), baseAttackT: 0, orbit: rnd(0, Math.PI * 2), dir: Math.random() < .5 ? -1 : 1,
        hitFlash: 0, agl: u.agl || def.agl || 450, home: { x: pos.x, z: pos.z },
        speed: air ? def.speedKn * KN : 0, landT: 0, stopped: false, baseWarn: 0,
      };
      this.units.push(unit);
    }
  }

  // ------------------------------------------------------------ helpers
  emit(e) { this.events.push(e); }
  drainEvents() { const e = this.events; this.events = []; return e; }
  msg(text, cls = 'info', ttl = 6) {
    const last = this.messages[this.messages.length - 1];
    if (last && last.text === text && last.age < 1.5) return;
    this.messages.push({ text, cls, age: 0, ttl });
  }
  unitCentre(u) { return { x: u.x, y: u.y + (u.height || 8) * 0.5, z: u.z }; }
  playerCentre() { return { x: this.player.x, y: this.player.y + 3, z: this.player.z }; }
  isTargetable(u) { return u.alive && u.side === 'enemy' && u.cat !== 'deco'; }
  targetableUnits() { return this.units.filter(u => this.isTargetable(u)); }
  getUnit(id) { for (const u of this.units) if (u.id === id) return u; return null; }

  hasLOS(ax, ay, az, bx, by, bz) {
    for (let i = 1; i <= 5; i++) {
      const t = i / 6;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ay + (by - ay) * t;
      if (this.theatre.height(x, z) > y + 8) return false;
    }
    return true;
  }

  // ------------------------------------------------------------ actions (called from input)
  setThrottle(v) { this.player.throttle = clamp(v, 0, 1); }
  adjustThrottle(d) { this.player.throttle = clamp(this.player.throttle + d, 0, 1); }
  selectWeapon(dir) {
    const p = this.player, n = p.weapons.length;
    p.sel = (p.sel + dir + n) % n;
    this.msg('WEAPON: ' + WEAPON_DEFS[p.weapons[p.sel].id].name, 'info', 2.5);
    this.emit({ type: 'click' });
  }
  nextTarget() {
    const p = this.player;
    const list = this.targetableUnits().sort((a, b) => this._d2(a) - this._d2(b));
    if (!list.length) { this.targetId = null; this.msg('NO TARGETS', 'info', 2); return; }
    const i = list.findIndex(u => u.id === this.targetId);
    const next = list[(i + 1 + list.length) % list.length];
    this.targetId = next.id;
    this.emit({ type: 'click' });
  }
  bestTarget() {
    const p = this.player;
    const f = this.aimDir();
    const list = this.targetableUnits();
    if (!list.length) { this.targetId = null; return; }
    let best = null, bestAng = 0.40; // ~23 deg cone
    for (const u of list) {
      const c = this.unitCentre(u);
      const dx = c.x - p.x, dy = c.y - (p.y + 3), dz = c.z - p.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 1) continue;
      const ang = Math.acos(clamp((dx * f.x + dy * f.y + dz * f.z) / d, -1, 1));
      if (ang < bestAng) { bestAng = ang; best = u; }
    }
    if (!best) {
      best = list.slice().sort((a, b) => this._d2(a) - this._d2(b))[0];
    }
    this.targetId = best.id;
    this.emit({ type: 'click' });
  }
  _d2(u) { const p = this.player; return (u.x - p.x) ** 2 + (u.z - p.z) ** 2; }

  aimDir() {
    const p = this.player;
    const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
    return { x: Math.sin(p.heading) * cp, y: -sp, z: Math.cos(p.heading) * cp };
  }
  aimPoint(dist = 2000) {
    const p = this.player, f = this.aimDir();
    return { x: p.x + f.x * dist, y: p.y + 3 + f.y * dist, z: p.z + f.z * dist };
  }

  toggleGear() {
    if (!this.ac.canGear) return;
    this.player.gearDown = !this.player.gearDown;
    this.msg('LANDING GEAR ' + (this.player.gearDown ? 'DOWN' : 'UP'), 'info', 2);
    this.emit({ type: 'click' });
  }
  togglePlane() {
    const p = this.player, ac = this.ac;
    if (!ac.planeMode) { this.msg('ONLY THE OSPREY CAN SWITCH MODE', 'info', 2.5); return; }
    if (p.mode === 'plane') {
      p.mode = 'heli'; p.throttle = Math.max(p.throttle, ac.hover + .06);
      this.msg('HELICOPTER MODE', 'info', 2.5); this.emit({ type: 'click' });
      return;
    }
    if (p.onGround) { this.msg('AIRBORNE ONLY', 'warn', 2.5); return; }
    const hs = Math.hypot(p.vx, p.vz);
    const agl = p.y - this.theatre.height(p.x, p.z);
    if (agl < 55 || hs < 30 * KN) { this.msg('TOO LOW / TOO SLOW', 'warn', 2.5); return; }
    p.mode = 'plane'; p.throttle = Math.max(p.throttle, .75);
    // the tiltrotors bite: give the wing a little boost so it does not stall on transition
    const sp = Math.max(hs, 85 * KN);
    p.vx = Math.sin(p.heading) * sp; p.vz = Math.cos(p.heading) * sp;
    p.vy = Math.max(p.vy, 6);
    this.msg('AIRPLANE MODE — NACELLES FORWARD', 'info', 3);
    this.emit({ type: 'click' });
  }
  cycleMfd(i, dir) {
    const modes = this.ac.mfds[i];
    if (!modes) return;
    this.mfdModes[i] = (this.mfdModes[i] + dir + modes.length) % modes.length;
    this.emit({ type: 'click' });
  }
  mfdMode(i) { const modes = this.ac.mfds[i]; return modes ? modes[this.mfdModes[i] % modes.length] : null; }
  nextWaypoint() {
    const prim = this.objectives.filter(o => o.primary);
    if (!prim.length) return;
    this.waypointIdx = (this.waypointIdx + 1) % prim.length;
    this.emit({ type: 'click' });
  }
  toggleRadarJam() { this.player.radarJam = !this.player.radarJam; this.msg('RADAR JAMMER ' + (this.player.radarJam ? 'ON' : 'OFF'), 'info', 2); this.emit({ type: 'click' }); }
  toggleIrJam() { this.player.irJam = !this.player.irJam; this.msg('IR JAMMER ' + (this.player.irJam ? 'ON' : 'OFF'), 'info', 2); this.emit({ type: 'click' }); }
  toggleTimeCompression() { this.timeScale = this.timeScale === 1 ? 2 : 1; this.msg('TIME ' + (this.timeScale === 2 ? '×2' : '×1'), 'info', 2); }
  cheatResupply() {
    const p = this.player;
    for (const w of p.weapons) w.ammo = w.max;
    p.chaff = this.ac.chaff; p.flares = this.ac.flares; p.health = p.maxHealth;
    this.stats.noScore = true;
    this.msg('RESUPPLY — SCORE FORFEITED', 'warn', 3);
    this.emit({ type: 'click' });
  }

  releaseChaff() { this._releaseDecoy('chaff'); }
  releaseFlare() { this._releaseDecoy('flare'); }
  _releaseDecoy(type) {
    const p = this.player;
    if (p.onGround) return;
    const have = type === 'chaff' ? p.chaff : p.flares;
    if (have <= 0 || p.cmCd > 0) { if (have <= 0) this.msg('NO ' + type.toUpperCase() + ' LEFT', 'warn', 2); return; }
    if (type === 'chaff') p.chaff--; else p.flares--;
    p.cmCd = .55;
    const decoy = {
      id: this.nextId++, type, x: p.x + rnd(-8, 8), y: p.y + 2, z: p.z + rnd(-8, 8),
      vx: p.vx * .25 + rnd(-25, 25), vy: type === 'flare' ? rnd(-35, -18) : rnd(-8, -3), vz: p.vz * .25 + rnd(-25, 25),
      life: type === 'chaff' ? 3.2 : 4.0, age: 0,
    };
    this.decoys.push(decoy);
    const seeker = type === 'chaff' ? 'radar' : 'ir';
    const prob = type === 'flare' ? (p.irJam ? .85 : .70) : (p.radarJam ? .82 : .72);
    let fooled = 0;
    for (const pr of this.projectiles) {
      if (pr.side !== 'enemy' || pr.kind !== 'missile' || pr.seeker !== seeker) continue;
      if (pr.targetId !== 'player' && !pr.targetDecoy) continue;
      const d = Math.hypot(pr.x - p.x, pr.y - (p.y + 3), pr.z - p.z);
      if (d < 4200 && Math.random() < prob) {
        pr.targetId = null; pr.targetDecoy = decoy; pr.isDecoyed = true; fooled++;
      }
    }
    this.msg(type === 'chaff' ? 'CHAFF' + (fooled ? ' — MISSILE DECOYED' : '') : 'FLARE' + (fooled ? ' — MISSILE DECOYED' : ''), fooled ? 'good' : 'info', 2.5);
    this.emit({ type: 'decoy', decoy, fooled });
  }

  dropSupplies() {
    const p = this.player, th = this.theatre;
    const agl = p.y - th.height(p.x, p.z);
    if (agl > 180) { this.msg('TOO HIGH TO DROP SUPPLIES', 'warn', 2.5); return; }
    const u = {
      id: this.nextId++, kind: 'crate', def: UNIT_DEFS.crate, side: 'neutral', name: 'SUPPLY CRATE', cat: 'deco', air: false,
      tag: null, behavior: 'static', x: p.x, z: p.z, y: th.height(p.x, p.z), heading: p.heading, hp: 10, maxHp: 10, alive: true,
      radius: 12 * 2.8, height: 6 * 2.8, scale: 2.8, route: [], routeIdx: 0, delay: 0, baseSpeed: 0, hitFlash: 0,
    };
    this.units.push(u);
    this.msg('SUPPLIES DROPPED', 'info', 2.5);
  }
  pickUpSupplies() {
    const p = this.player, th = this.theatre;
    const agl = p.y - th.height(p.x, p.z);
    if (agl > 60) { this.msg('COME LOWER TO PICK UP SUPPLIES', 'warn', 2.5); return false; }
    const u = this.units.find(u => u.alive && u.kind === 'crate' && Math.hypot(u.x - p.x, u.z - p.z) < 160);
    if (!u) return false;
    u.alive = false;
    this.emit({ type: 'kill', unit: u, quiet: true });
    for (const w of p.weapons) w.ammo = Math.min(w.max, w.ammo + Math.ceil(w.max * .3));
    p.chaff = Math.min(this.ac.chaff, p.chaff + 8); p.flares = Math.min(this.ac.flares, p.flares + 8);
    this.stats.score += 25;
    this.msg('SUPPLIES ON BOARD — +25', 'good', 3);
    this.emit({ type: 'radio' });
    return true;
  }

  // ------------------------------------------------------------ main update
  update(dtRaw, input) {
    if (this.state !== 'flying') { this._age(dtRaw); return; }
    this._age(dtRaw);
    let remaining = Math.min(dtRaw * this.timeScale, 0.12);
    while (remaining > 0 && this.state === 'flying') {
      const dt = Math.min(remaining, 1 / 45);
      remaining -= dt;
      this._step(dt, input || { cp: 0, cr: 0, cy: 0, fire: false });
    }
  }
  _age(dt) {
    for (const m of this.messages) m.age += dt;
    if (this.messages.length > 6) this.messages = this.messages.slice(-6);
    this.messages = this.messages.filter(m => m.age < m.ttl);
    const p = this.player;
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt * 2.2);
    if (this.camShake > 0) this.camShake = Math.max(0, this.camShake - dt * 1.8);
    for (const k in this._warnCd) this._warnCd[k] = Math.max(0, this._warnCd[k] - dt);
  }

  _step(dt, input) {
    this.time += dt;
    this._updatePlayer(dt, input);
    this._updatePlayerFire(dt, input);
    if (this.state !== 'flying') return;
    this._updateUnits(dt);
    this._updateDecoys(dt);
    this._updateProjectiles(dt);
    this._updateObjectives(dt);
    this._updateThreats();
  }

  // ------------------------------------------------------------ player flight
  _updatePlayer(dt, input) {
    const p = this.player, ac = this.ac, th = this.theatre;
    const ground = th.height(p.x, p.z);
    const cp = input.cp, cr = input.cr, cy = input.cy;

    if (p.onGround) {
      p.pitch = lerp(p.pitch, 0, Math.min(1, 8 * dt));
      p.roll = lerp(p.roll, 0, Math.min(1, 8 * dt));
      p.heading += cy * .7 * dt;
      const fr = Math.exp(-4 * dt); p.vx *= fr; p.vz *= fr;
      p.x += p.vx * dt; p.z += p.vz * dt;
      p.y = th.height(p.x, p.z) + ac.gearHeight;
      p.vy = 10; // so lift-off does not register as a hard descent
      if (p.mode === 'plane') p.mode = 'heli';
      if (p.throttle > ac.hover + 0.045) {
        p.onGround = false;
        p.y += 0.8; // clear the ground this frame so the contact check does not re-land us
        p.vy = Math.max(p.vy, 8);
        if (!p._liftMsg) { p._liftMsg = true; this.msg('LIFT-OFF — COLLECTIVE ' + Math.round(p.throttle * 100) + '%', 'info', 3); this.emit({ type: 'radio' }); }
      }
    } else if (p.mode === 'plane') {
      // ---------------- fixed wing (Osprey aeroplane mode)
      p.pitch += (cp * 0.38 - p.pitch) * Math.min(1, 2.2 * dt);
      p.roll += (cr * 0.65 - p.roll) * Math.min(1, 2.6 * dt);
      let hs = Math.hypot(p.vx, p.vz);
      let speed = Math.max(hs, 40);
      const targetSpeed = (0.25 + 0.75 * p.throttle) * ac.planeMaxKn * KN;
      speed += clamp(targetSpeed - speed, -ac.planeAccel * 1.5 * dt, ac.planeAccel * 1.2 * dt);
      p.heading += (Math.sin(p.roll) * ac.planeBank * clamp(speed / (120 * KN), 0.45, 1.25) + cy * .45) * dt;
      const climb = -Math.sin(p.pitch) * speed * .78 - (p.throttle - .5) * 24;
      p.vy += (climb - p.vy) * Math.min(1, 3 * dt);
      if (speed < ac.planeMinKn * KN * 0.6) { p.vy -= 26 * dt; } // stall sink
      p.vx = Math.sin(p.heading) * speed; p.vz = Math.cos(p.heading) * speed;
      p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
    } else {
      // ---------------- helicopter
      const tp = cp * ac.maxPitch, tr = cr * ac.maxRoll;
      p.pitch += (tp - p.pitch) * Math.min(1, ac.pitchRate * dt);
      p.roll += (tr - p.roll) * Math.min(1, ac.rollRate * dt);
      const thr = p.throttle;
      const power = 0.55 + 0.9 * thr;
      const aF = G * Math.sin(p.pitch) * ac.pitchAccel * power;
      const aR = G * Math.sin(p.roll) * ac.rollAccel * power;
      const fX = Math.sin(p.heading), fZ = Math.cos(p.heading), rX = Math.cos(p.heading), rZ = -Math.sin(p.heading);
      p.vx += (fX * aF + rX * aR) * dt; p.vz += (fZ * aF + rZ * aR) * dt;
      const drag = Math.exp(-ac.drag * dt); p.vx *= drag; p.vz *= drag;
      const vyT = (thr - ac.hover) * 2 * ac.climbMax;
      p.vy += (vyT - p.vy) * Math.min(1, 2.2 * dt);
      const hs = Math.hypot(p.vx, p.vz);
      p.heading += (cy * ac.yawRate + Math.sin(p.roll) * ac.bankRate * clamp(hs / 70, 0.15, 1)) * dt;
      p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
    }
    p.heading = wrap(p.heading);
    if (p.heading < 0) p.heading += Math.PI * 2;

    // bounds
    const margin = 400;
    let outside = false;
    if (p.x < th.xmin + margin) { p.x = th.xmin + margin; if (p.vx < 0) p.vx = 0; outside = true; }
    if (p.x > th.xmax - margin) { p.x = th.xmax - margin; if (p.vx > 0) p.vx = 0; outside = true; }
    if (p.z < th.zmin + margin) { p.z = th.zmin + margin; if (p.vz < 0) p.vz = 0; outside = true; }
    if (p.z > th.zmax - margin) { p.z = th.zmax - margin; if (p.vz > 0) p.vz = 0; outside = true; }
    if (outside && this._warnCd.bounds <= 0) { this.msg('LEAVING OPERATIONAL AREA — TURN BACK', 'warn', 3); this._warnCd.bounds = 3; }

    // ceiling
    const gh = th.height(p.x, p.z);
    if (p.y > gh + 9500) { p.y = gh + 9500; if (p.vy > 0) p.vy = 0; if (this._warnCd.alt <= 0) { this.msg('ALTITUDE LIMIT', 'warn', 2.5); this._warnCd.alt = 4; } }

    // ground contact
    if (!p.onGround) {
      const gh2 = th.height(p.x, p.z);
      if (p.y <= gh2 + ac.gearHeight) {
        const vs = -p.vy, hs = Math.hypot(p.vx, p.vz);
        const tilt = Math.abs(p.roll), nose = Math.abs(p.pitch);
        const onBase = Math.hypot(p.x - this.basePoint.x, p.z - this.basePoint.z) < 400;
        const crash = vs > 48 || hs > 90 || tilt > 0.6 || nose > 0.55;
        p.y = gh2 + ac.gearHeight;
        if (crash) {
          p.onGround = true; p.vx = 0; p.vz = 0; p.vy = 0; p.pitch = 0; p.roll = 0; p.mode = 'heli';
          p.throttle = Math.min(p.throttle, .25);
          this.msg('CRASH LANDING!', 'warn', 3);
          this._damagePlayer(35 + vs * .8 + hs * .15 + tilt * 40, 'ground impact');
        } else {
          const hard = vs > 16 || hs > 30;
          p.onGround = true; p.mode = 'heli';
          p.vx *= .25; p.vz *= .25; p.vy = 0;
          p.throttle = Math.min(p.throttle, ac.hover + .02);
          if (hard) { this.msg('HARD LANDING', 'warn', 2.5); this._damagePlayer(8, 'hard landing'); }
          else if (!p._landMsg) { p._landMsg = true; this.msg('TOUCHDOWN' + (onBase ? ' AT BASE' : ''), 'good', 3); this.emit({ type: 'radio' }); }
        }
      }
    } else { p._landMsg = false; }

    // derived values
    p.agl = p.y - th.height(p.x, p.z);
    p.speed = Math.hypot(p.vx, p.vz, p.mode === 'plane' || !p.onGround ? p.vy : 0);
    const hsN = Math.hypot(p.vx, p.vz) / KN;

    // auto rearm at base
    if (p.onGround && Math.hypot(p.x - this.basePoint.x, p.z - this.basePoint.z) < 400) {
      p.rearmT += dt;
      const need = p.weapons.some(w => w.ammo < w.max) || p.chaff < this.ac.chaff || p.flares < this.ac.flares;
      if (p.rearmT > 2.2 && need) {
        for (const w of p.weapons) w.ammo = w.max;
        p.chaff = this.ac.chaff; p.flares = this.ac.flares; p.rearmT = 0;
        this.msg('REARMED AT BASE', 'good', 3); this.emit({ type: 'radio' });
      }
    } else p.rearmT = 0;

    // warnings
    if (!p.onGround && p.mode === 'heli' && p.agl < 45 && p.vy < -12 && this._warnCd.alt <= 0 && !p._pullUp) {
      this.msg('PULL UP — LOW ALTITUDE', 'warn', 2); this._warnCd.alt = 2.5; this.emit({ type: 'alarm', kind: 'pullup' });
    }
    void hsN;
  }

  _damagePlayer(dmg, source) {
    if (this.state !== 'flying') return;
    const p = this.player, ac = this.ac;
    const d = dmg / ac.armor;
    p.health = Math.max(0, p.health - d);
    p.hitFlash = 1;
    this.camShake = Math.min(1, this.camShake + d / 22);
    this.emit({ type: 'hit', dmg: d, source });
    if (p.health <= 0) {
      this.state = 'lost'; this.failReason = 'Aircraft destroyed';
      this.emit({ type: 'explosion', x: p.x, y: p.y, z: p.z, size: 'big', snd: 'big' });
      this.emit({ type: 'end', won: false });
    }
  }

  // ------------------------------------------------------------ player weapons
  _updatePlayerFire(dt, input) {
    const p = this.player, ac = this.ac;
    p.fireCd -= dt; p.cmCd -= dt;
    if (p.onGround) return;
    if (!input.fire || p.fireCd > 0) return;
    const w = p.weapons[p.sel], def = WEAPON_DEFS[w.id];
    if (w.ammo <= 0) {
      p.fireCd = .5;
      if (this._warnCd.ammo <= 0) { this.msg('OUT OF ' + def.name + ' — CHANGE WEAPON [ ]', 'warn', 3); this._warnCd.ammo = 2; this.emit({ type: 'click' }); }
      return;
    }
    w.ammo--;
    p.fireCd = def.rof;
    this._firePlayerWeapon(w.id, def);
  }

  _firePlayerWeapon(id, def) {
    const p = this.player;
    const f = this.aimDir();
    const h = p.heading, pitch = p.pitch;
    // gun / launcher mouth: slightly below nose
    const ox = p.x + Math.sin(h) * 10, oy = p.y + 2.5, oz = p.z + Math.cos(h) * 10;
    this.stats.shots++;
    if (def.kind === 'bullet') {
      const sp = def.spread;
      let dx = f.x + rnd(-sp, sp), dy = f.y + rnd(-sp, sp), dz = f.z + rnd(-sp, sp);
      const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
      this.projectiles.push({
        id: this.nextId++, side: 'player', kind: 'bullet', owner: 'player', weapon: id,
        x: ox, y: oy, z: oz, px: ox, py: oy, pz: oz,
        vx: dx * def.speed, vy: dy * def.speed, vz: dz * def.speed,
        sp: def.speed, life: def.life, dmg: def.dmg, splash: 0, tracer: true, heavy: !!def.heavy,
      });
      this.emit({ type: 'fire', snd: def.snd });
    } else if (def.kind === 'rocket') {
      const sp = def.spread;
      let dx = f.x + rnd(-sp, sp), dy = f.y + rnd(-sp, sp), dz = f.z + rnd(-sp, sp);
      const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
      this.projectiles.push({
        id: this.nextId++, side: 'player', kind: 'rocket', owner: 'player', weapon: id,
        x: ox + Math.sin(h) * 4, y: oy - 1.5, z: oz + Math.cos(h) * 4, px: ox, py: oy, pz: oz,
        vx: dx * def.speed, vy: dy * def.speed, vz: dz * def.speed,
        sp: def.speed, maxSpeed: def.maxSpeed, accel: def.accel, gravity: def.gravity || 0,
        life: def.life, dmg: def.dmg, splash: def.splash,
      });
      this.emit({ type: 'fire', snd: 'rocket' });
    } else {
      // guided missile
      let targetId = null, targetDecoy = null;
      const sel = this.targetId != null ? this.getUnit(this.targetId) : null;
      if (def.seeker === 'agm') {
        if (sel && sel.alive && sel.side === 'enemy') targetId = sel.id;
      } else {
        if (sel && sel.alive && sel.def.air && sel.side === 'enemy') targetId = sel.id;
        else {
          let best = null, bestD = 1e9;
          for (const u of this.units) {
            if (!u.alive || !u.air || u.side !== 'enemy') continue;
            const dx = u.x - p.x, dz = u.z - p.z, dy = u.y - p.y;
            const d = Math.hypot(dx, dy, dz);
            if (d > 24000) continue;
            const dot = (dx * f.x + dy * f.y + dz * f.z) / (d || 1);
            if (dot < 0.35) continue;
            if (d < bestD) { bestD = d; best = u; }
          }
          if (best) targetId = best.id;
        }
      }
      const speed = def.speed;
      const sx = Math.sin(h) * 6, sz = Math.cos(h) * 6;
      this.projectiles.push({
        id: this.nextId++, side: 'player', kind: 'missile', owner: 'player', weapon: id,
        x: ox + sx, y: oy - 2.5, z: oz + sz, px: ox, py: oy, pz: oz,
        vx: f.x * speed, vy: f.y * speed - 4, vz: f.z * speed,
        sp: speed, maxSpeed: def.maxSpeed, accel: def.accel, turn: def.turn,
        life: def.life, dmg: def.dmg, splash: def.splash, seeker: def.seeker, targetId, targetDecoy,
      });
      this.emit({ type: 'fire', snd: 'missile' });
      if (id === 'hellfire' && targetId == null) this.msg('HELLFIRE SIN OBJETIVO — VUELO BALÍSTICO', 'info', 2.5);
    }
  }

  // ------------------------------------------------------------ units AI
  _nearestFriendlyGround(u) {
    let best = null, bd = 1e12;
    for (const o of this.units) {
      if (!o.alive || o.side !== 'friendly' || o.air) continue;
      const d = (o.x - u.x) ** 2 + (o.z - u.z) ** 2;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }
  _nearestOfSide(u, side, maxRange, includeAir = false) {
    let best = null, bd = maxRange ? maxRange * maxRange : 1e12;
    for (const o of this.units) {
      if (!o.alive || o.side !== side) continue;
      if (o.cat === 'deco') continue;
      if (!includeAir && o.air) continue;
      const d = (o.x - u.x) ** 2 + (o.z - u.z) ** 2;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  _updateUnits(dt) {
    const p = this.player, th = this.theatre;
    const pAlive = this.state === 'flying';
    for (const u of this.units) {
      if (!u.alive) continue;
      if (u.hitFlash > 0) u.hitFlash -= dt;
      if (u.delay > 0) { u.delay -= dt; continue; }
      u.fireT -= dt; u.groundT -= dt; u.aaT -= dt; u.airT -= dt; u.reloadT -= dt;

      if (u.air) { this._updateAirUnit(u, dt); continue; }

      // ---- ground movement
      if (u.behavior === 'convoy' || u.behavior === 'patrol') {
        if (u.route.length && !u.stopped) this._moveRoute(u, dt, u.behavior === 'patrol');
        u.y = th.height(u.x, u.z);
      } else if (u.behavior === 'hunt') {
        const tgt = this._nearestFriendlyGround(u);
        if (tgt) {
          const dx = tgt.x - u.x, dz = tgt.z - u.z, d = Math.hypot(dx, dz);
          const range = (u.def.ground ? u.def.ground.range : 1800) * 0.82;
          if (d > range) {
            const sp = u.baseSpeed || 25;
            u.x += (dx / d) * sp * dt; u.z += (dz / d) * sp * dt;
            u.heading = Math.atan2(dx, dz);
          } else {
            u.heading = lerp(u.heading, Math.atan2(dx, dz), Math.min(1, 1.2 * dt));
          }
          u.y = th.height(u.x, u.z);
        }
      } else if (u.behavior === 'static') {
        u.y = th.height(u.x, u.z);
      }

      // ---- ground attack on opposing ground units
      if (u.def.ground && pAlive) {
        const tgt = this._nearestOfSide(u, u.side === 'enemy' ? 'friendly' : 'enemy', u.def.ground.range, false);
        if (tgt && u.groundT <= 0) {
          u.groundT = u.def.ground.interval * rnd(.75, 1.25);
          const c = this.unitCentre(u), tc = this.unitCentre(tgt);
          this.emit({ type: 'tracer', from: [c.x, c.y + 2, c.z], to: [tc.x + rnd(-10, 10), tc.y + rnd(-3, 5), tc.z + rnd(-10, 10)], color: u.side === 'enemy' ? 0xff8040 : 0x80ff80, speed: 2600 });
          this.emit({ type: 'shot', x: c.x, y: c.y, z: c.z, snd: 'cannon_far' });
          if (Math.random() < u.def.ground.chance) {
            this._applyDamage(tgt, u.def.ground.dmg * rnd(.8, 1.2), 'shell', u);
          }
        }
      }

      // ---- anti-air guns vs player
      if (u.def.aa && pAlive && !p.onGround) {
        const ax = u.x, ay = u.y + (u.height || 8) + 2, az = u.z;
        const dist = Math.hypot(p.x - ax, p.y + 3 - ay, p.z - az);
        const agl = p.y - th.height(p.x, p.z);
        if (dist < u.def.aa.range && agl > 20 && this.hasLOS(ax, ay, az, p.x, p.y + 3, p.z)) {
          if (u.aaT <= 0) {
            u.aaT = u.def.aa.interval * rnd(.85, 1.2);
            // visual burst of 3 tracers
            for (let i = 0; i < 3; i++) {
              this.emit({ type: 'tracer', from: [ax + rnd(-3, 3), ay, az + rnd(-3, 3)], to: [p.x + rnd(-45, 45), p.y + rnd(-30, 40), p.z + rnd(-45, 45)], color: 0xffd040, speed: 2800, life: .45 });
            }
            this.emit({ type: 'shot', x: ax, y: ay, z: az, snd: 'aaa' });
            const chance = u.def.aa.chance * (1 - this.ac.stealth * .45) * (p.radarJam ? .88 : 1) * clamp(1.3 - dist / u.def.aa.range, .25, 1) * (p.mode === 'plane' ? .8 : 1);
            if (Math.random() < chance) this._damagePlayer(u.def.aa.dmg * rnd(.7, 1.3), u.name);
          }
        }
      }

      // ---- surface-to-air missiles
      if (u.def.sam && pAlive) {
        const s = u.def.sam;
        const cx = u.x, cy = u.y + (u.height || 12) + 3, cz = u.z;
        const d = Math.hypot(p.x - cx, p.y + 3 - cy, p.z - cz);
        const agl = p.y - th.height(p.x, p.z);
        const radarAlive = this.units.some(o => o.alive && o.kind === 'radar');
        const range = s.range * (1 - this.ac.stealth * .5) * (p.radarJam ? .68 : 1) * (radarAlive ? 1.12 : 1);
        const inRange = d < range && agl > 60 && !p.onGround && this.hasLOS(cx, cy, cz, p.x, p.y + 3, p.z);
        if (inRange) {
          if (u.samState === 'idle') {
            u.samState = 'locking'; u.lockT = s.lock * (1 + this.ac.stealth * .5) * (p.radarJam ? 1.6 : 1) * (radarAlive ? 1 : 1.3);
            this.emit({ type: 'alarm', kind: 'lock', x: cx, y: cy, z: cz });
          }
          u.lockT -= dt;
          if (u.lockT <= 0 && u.reloadT <= 0) {
            const active = this.projectiles.filter(pr => pr.ownerId === u.id && pr.kind === 'missile').length;
            if (active < s.maxAir) this._launchSam(u, s, cx, cy, cz);
          }
        } else if (u.samState !== 'idle') {
          if (u.samState === 'locking' && u.lockT > 0) this.msg('LOCK BROKEN — ' + u.def.name, 'good', 2.5);
          u.samState = 'idle'; u.lockT = 0;
        }
      }
    }
  }

  _moveRoute(u, dt, loop) {
    const th = this.theatre;
    if (!u.route.length) return;
    let tgt = u.route[Math.min(u.routeIdx, u.route.length - 1)];
    let dx = tgt.x - u.x, dz = tgt.z - u.z, d = Math.hypot(dx, dz);
    const sp = u.baseSpeed || 30;
    if (d < sp * dt + 10) {
      if (u.routeIdx < u.route.length - 1) u.routeIdx++;
      else if (loop) u.routeIdx = 0;
      else { u.stopped = true; return; }
      tgt = u.route[Math.min(u.routeIdx, u.route.length - 1)];
      dx = tgt.x - u.x; dz = tgt.z - u.z; d = Math.hypot(dx, dz);
      if (d < 1) return;
    }
    u.x += (dx / d) * sp * dt; u.z += (dz / d) * sp * dt;
    u.heading = Math.atan2(dx, dz);
    u.y = th.height(u.x, u.z);
  }

  _launchSam(u, s, cx, cy, cz) {
    const p = this.player, m = WEAPON_DEFS[s.missile];
    const dx = p.x - cx, dy = (p.y + 3) - cy, dz = p.z - cz, d = Math.hypot(dx, dy, dz) || 1;
    const sp = m.speed;
    this.projectiles.push({
      id: this.nextId++, side: 'enemy', kind: 'missile', owner: 'sam', ownerId: u.id, weapon: s.missile,
      x: cx, y: cy + 4, z: cz, px: cx, py: cy + 4, pz: cz,
      vx: (dx / d) * sp + rnd(-20, 20), vy: (dy / d) * sp + 60, vz: (dz / d) * sp + rnd(-20, 20),
      sp, maxSpeed: m.maxSpeed, accel: m.accel, turn: m.turn, life: m.life, dmg: m.dmg, splash: m.splash,
      seeker: 'radar', targetId: 'player', targetDecoy: null, unitName: u.def.name, smokeT: 0,
    });
    u.reloadT = s.reload * rnd(.85, 1.15);
    u.samState = 'idle'; u.lockT = 0;
    this.emit({ type: 'launch', x: cx, y: cy, z: cz, name: u.def.name });
    this.msg('MISSILE LAUNCH — ' + u.def.name, 'alarm', 3.5);
  }

  _updateAirUnit(u, dt) {
    const th = this.theatre, p = this.player;
    const def = u.def;
    const speed = def.speedKn * KN;
    let tx, tz, isConvoyTarget = false, convoyTgt = null;
    let orbitR = 1700;
    if (u.behavior === 'airbase') {
      tx = this.basePoint.x; tz = this.basePoint.z; orbitR = 2100;
      const dBase = Math.hypot(u.x - tx, u.z - tz);
      if (dBase < 3000 && u.delay <= 0) {
        u.baseAttackT += dt;
        if (this._warnCd.base <= 0 && u.baseAttackT > .8) {
          this.msg('BASE UNDER ATTACK — ' + u.name + ' BOMBING RUN!', 'alarm', 3);
          this._warnCd.base = 2.5;
          this.emit({ type: 'alarm', kind: 'base' });
        }
        if (u.baseAttackT >= (this.mission.baseAttackLimit || 5)) {
          this.state = 'lost'; this.failReason = 'Airbase destroyed by ' + u.name;
          this.msg('AIRBASE DESTROYED', 'alarm', 5);
          this.emit({ type: 'end', won: false });
          return;
        }
      } else if (u.baseAttackT > 0) u.baseAttackT = Math.max(0, u.baseAttackT - dt * .5);
    } else if (u.prefer === 'convoy') {
      convoyTgt = this._nearestFriendlyGround(u) || null;
      // prefer convoy-tagged vehicles
      let best = null, bd = 1e12;
      for (const o of this.units) if (o.alive && o.side === 'friendly' && o.tag === 'convoy') { const d = (o.x - u.x) ** 2 + (o.z - u.z) ** 2; if (d < bd) { bd = d; best = o; } }
      if (best) convoyTgt = best;
      if (convoyTgt) { tx = convoyTgt.x; tz = convoyTgt.z; isConvoyTarget = true; } else { tx = p.x; tz = p.z; }
      orbitR = 1300;
    } else {
      tx = p.x; tz = p.z; orbitR = u.kind === 'mig27' ? 1600 : 1100;
    }
    // steering
    const dx = tx - u.x, dz = tz - u.z, d = Math.hypot(dx, dz);
    let goalX, goalZ;
    if (d > orbitR + 350) { goalX = tx; goalZ = tz; }
    else {
      u.orbit += u.dir * (speed / orbitR) * dt;
      goalX = tx + Math.cos(u.orbit) * orbitR; goalZ = tz + Math.sin(u.orbit) * orbitR;
    }
    const desired = Math.atan2(goalX - u.x, goalZ - u.z);
    const turnRate = def.turn || .5;
    u.heading += clamp(wrap(desired - u.heading), -turnRate * dt, turnRate * dt);
    u.x += Math.sin(u.heading) * speed * dt;
    u.z += Math.cos(u.heading) * speed * dt;
    const gh = th.height(u.x, u.z);
    const desiredY = Math.max(gh + (def.agl || 450), Math.min(gh + 2400, 900 + gh));
    u.y += clamp(desiredY - u.y, -60 * dt, 60 * dt);
    u.heading = wrap(u.heading);

    if (this.state !== 'flying') return;

    // ---- attack player
    const pd = Math.hypot(p.x - u.x, p.y - u.y, p.z - u.z);
    const pAlive = !p.onGround && p.health > 0;
    if (pAlive && pd < 5200) {
      const fX = Math.sin(u.heading), fZ = Math.cos(u.heading);
      const facing = ((p.x - u.x) * fX + (p.z - u.z) * fZ) / (pd || 1);
      if (u.airT <= 0) {
        if (facing > 0.2 && pd < 4200) {
          // rocket salvo aimed at the predicted player position
          u.airT = rnd(3.8, 5.5);
          const lead = pd / 900 * rnd(.6, 1.1);
          for (let i = 0; i < 2; i++) {
            const aimX = p.x + p.vx * lead + rnd(-90, 90), aimY = p.y + 3 + p.vy * lead + rnd(-25, 25), aimZ = p.z + p.vz * lead + rnd(-90, 90);
            const ox = u.x + fX * 6, oy = u.y - 3, oz = u.z + fZ * 6;
            const ddx = aimX - ox, ddy = aimY - oy, ddz = aimZ - oz, dd = Math.hypot(ddx, ddy, ddz) || 1;
            const rs = 760;
            this.projectiles.push({
              id: this.nextId++, side: 'enemy', kind: 'erocket', owner: u.id, weapon: 'erocket',
              x: ox, y: oy, z: oz, px: ox, py: oy, pz: oz,
              vx: (ddx / dd) * rs, vy: (ddy / dd) * rs, vz: (ddz / dd) * rs,
              sp: rs, life: Math.min(7, dd / rs + .25), dmg: def.rocketDmg || 22, splash: 95, tx: aimX, ty: aimY, tz: aimZ,
            });
          }
          this.emit({ type: 'shot', x: u.x, y: u.y, z: u.z, snd: 'rocket_far' });
        } else u.airT = rnd(.6, 1.2);
      }
    }
    // gun fire on anything nearby (player or friendly ground)
    if (u.aaT <= 0) {
      u.aaT = rnd(.35, .6);
      if (pAlive && pd < 3200) {
        const fX = Math.sin(u.heading), fZ = Math.cos(u.heading);
        const facing = ((p.x - u.x) * fX + (p.z - u.z) * fZ) / (pd || 1);
        if (facing > 0.1) {
          this.emit({ type: 'tracer', from: [u.x, u.y - 2, u.z], to: [p.x + rnd(-40, 40), p.y + rnd(-25, 35), p.z + rnd(-40, 40)], color: 0xffb040, speed: 3000, life: .3 });
          if (Math.random() < .22 * (1 - this.ac.stealth * .4) * (p.mode === 'plane' ? .7 : 1)) this._damagePlayer((def.gunDmg || 3) * rnd(.7, 1.3), u.name);
        }
      } else if (isConvoyTarget && convoyTgt && Math.hypot(convoyTgt.x - u.x, convoyTgt.z - u.z) < 2800) {
        if (Math.random() < .4) this._applyDamage(convoyTgt, (def.gunDmg || 3) * 1.5, 'bullet', u);
        this.emit({ type: 'tracer', from: [u.x, u.y - 2, u.z], to: [convoyTgt.x + rnd(-15, 15), convoyTgt.y + 6, convoyTgt.z + rnd(-15, 15)], color: 0xffb040, speed: 3000, life: .3 });
      }
    }
    // convoy-targeting helicopters lob rockets at vehicles when near
    if (isConvoyTarget && convoyTgt && u.fireT <= 0 && Math.hypot(convoyTgt.x - u.x, convoyTgt.z - u.z) < 3600) {
      u.fireT = rnd(3.2, 4.8);
      const aimX = convoyTgt.x + rnd(-25, 25), aimY = convoyTgt.y + 6, aimZ = convoyTgt.z + rnd(-25, 25);
      const ox = u.x, oy = u.y - 3, oz = u.z;
      const ddx = aimX - ox, ddy = aimY - oy, ddz = aimZ - oz, dd = Math.hypot(ddx, ddy, ddz) || 1;
      const rs = 760;
      this.projectiles.push({
        id: this.nextId++, side: 'enemy', kind: 'erocket', owner: u.id, weapon: 'erocket',
        x: ox, y: oy, z: oz, px: ox, py: oy, pz: oz, vx: (ddx / dd) * rs, vy: (ddy / dd) * rs, vz: (ddz / dd) * rs,
        sp: rs, life: Math.min(7, dd / rs + .25), dmg: def.rocketDmg || 22, splash: 95, tx: aimX, ty: aimY, tz: aimZ,
      });
      this.emit({ type: 'shot', x: u.x, y: u.y, z: u.z, snd: 'rocket_far' });
    }
  }

  // ------------------------------------------------------------ projectiles
  _updateDecoys(dt) {
    for (const d of this.decoys) {
      d.age += dt; d.life -= dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      d.vy -= 18 * dt; d.vx *= Math.exp(-1.2 * dt); d.vz *= Math.exp(-1.2 * dt);
    }
    this.decoys = this.decoys.filter(d => d.life > 0);
  }

  _updateProjectiles(dt) {
    const th = this.theatre, p = this.player;
    const alive = [];
    for (const pr of this.projectiles) {
      pr.life -= dt;
      pr.px = pr.x; pr.py = pr.y; pr.pz = pr.z;
      if (pr.kind === 'missile') this._guide(pr, dt);
      if (pr.kind === 'rocket') {
        const sp = Math.hypot(pr.vx, pr.vy, pr.vz) || 1;
        const nsp = Math.min(pr.maxSpeed || sp, sp + (pr.accel || 0) * dt);
        pr.vx *= nsp / sp; pr.vy *= nsp / sp; pr.vz *= nsp / sp;
        if (pr.gravity) pr.vy -= pr.gravity * dt;
      }
      if (pr.kind === 'erocket' && pr.tx != null) {
        // detonate when reaching the aim point
        if ((pr.x - pr.tx) * (pr.px - pr.tx) + (pr.y - pr.ty) * (pr.py - pr.ty) + (pr.z - pr.tz) * (pr.pz - pr.tz) < 0) {
          this._explode(pr, pr.x, pr.y, pr.z); continue;
        }
      }
      pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.z += pr.vz * dt;
      if (pr.kind === 'missile' && pr.targetDecoy) {
        const d = pr.targetDecoy;
        if (Math.hypot(pr.x - d.x, pr.y - d.y, pr.z - d.z) < 60 || d.life <= 0) {
          if (d.life > 0) this.emit({ type: 'explosion', x: pr.x, y: pr.y, z: pr.z, size: 'sm', snd: 'explosion_far' });
          continue;
        }
      }
      if (pr.life <= 0) {
        if (pr.splash) this._explode(pr, pr.x, pr.y, pr.z);
        continue;
      }
      if (pr.kind === 'missile' || pr.kind === 'rocket' || pr.kind === 'erocket') {
        // terrain hit
        if (pr.y <= th.height(pr.x, pr.z)) { this._explode(pr, pr.x, th.height(pr.x, pr.z), pr.z); continue; }
        // unit hit
        let hit = null;
        for (const u of this.units) {
          if (!u.alive) continue;
          if (u.id === pr.ownerId) continue;
          if (pr.side === 'enemy' && u.side === 'enemy') continue;
          const c = this.unitCentre(u);
          const r = u.radius + 10;
          const dist = distPointSegment(c.x, c.y, c.z, pr.px, pr.py, pr.pz, pr.x, pr.y, pr.z);
          if (dist < r) { hit = u; break; }
        }
        if (hit) { this._explode(pr, pr.x, pr.y, pr.z); continue; }
        if (pr.side === 'enemy' && (pr.kind === 'erocket' || pr.kind === 'missile')) {
          // proximity fuse vs the player
          const pd = Math.hypot(pr.x - p.x, pr.y - (p.y + 3), pr.z - p.z);
          if (pd < 65) { this._explode(pr, pr.x, pr.y, pr.z); continue; }
        }
      } else if (pr.kind === 'bullet') {
        // terrain
        if (pr.y <= th.height(pr.x, pr.z)) {
          this.emit({ type: 'puff', x: pr.x, y: th.height(pr.x, pr.z) + 1, z: pr.z });
          continue;
        }
        // units
        let hit = null;
        for (const u of this.units) {
          if (!u.alive) continue;
          const c = this.unitCentre(u);
          const r = Math.max(u.radius * .82, (u.height || 8) * .55);
          const dist = distPointSegment(c.x, c.y, c.z, pr.px, pr.py, pr.pz, pr.x, pr.y, pr.z);
          if (dist < r) { hit = u; break; }
        }
        if (hit) {
          const w = WEAPON_DEFS[pr.weapon];
          this._applyDamage(hit, pr.dmg, 'bullet', { side: 'player', weapon: 'bullet' });
          this.emit({ type: 'spark', x: pr.x, y: pr.y, z: pr.z });
          this.stats.hits++;
          void w;
          continue;
        }
      }
      alive.push(pr);
    }
    this.projectiles = alive;
  }

  _guide(pr, dt) {
    let tx, ty, tz, ok = false;
    if (pr.targetDecoy) { tx = pr.targetDecoy.x; ty = pr.targetDecoy.y; tz = pr.targetDecoy.z; ok = true; }
    else if (pr.targetId === 'player') {
      const p = this.player;
      if (this.state === 'flying' && !p.onGround) {
        const lead = pr.seeker === 'radar' ? clamp(Math.hypot(pr.x - p.x, pr.y - p.y, pr.z - p.z) / (pr.sp || 800), 0, 2.2) : .25;
        tx = p.x + p.vx * lead; ty = p.y + 3 + p.vy * lead; tz = p.z + p.vz * lead; ok = true;
      } else { ok = false; }
    } else if (pr.targetId != null) {
      const u = this.getUnit(pr.targetId);
      if (u && u.alive) {
        const c = this.unitCentre(u);
        tx = c.x; ty = c.y; tz = c.z; ok = true;
        if (u.air) { // lead air targets slightly
          const lead = clamp(Math.hypot(tx - pr.x, ty - pr.y, tz - pr.z) / (pr.sp || 800), 0, 2.0);
          const spd = u.def.speedKn ? u.def.speedKn * KN : 0;
          tx += Math.sin(u.heading) * spd * lead; tz += Math.cos(u.heading) * spd * lead;
        }
      }
    }
    if (!ok) return;
    const dx = tx - pr.x, dy = ty - pr.y, dz = tz - pr.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1) return;
    let sp = Math.hypot(pr.vx, pr.vy, pr.vz) || pr.sp || 700;
    const nsp = Math.min(pr.maxSpeed || sp, sp + (pr.accel || 0) * dt);
    const cur = [pr.vx / sp, pr.vy / sp, pr.vz / sp];
    const des = [dx / dist, dy / dist, dz / dist];
    const dot = clamp(cur[0] * des[0] + cur[1] * des[1] + cur[2] * des[2], -1, 1);
    const ang = Math.acos(dot);
    let dir;
    if (ang < 1e-4) dir = des;
    else {
      const t = Math.min(1, (pr.turn * dt) / ang);
      dir = [cur[0] + (des[0] - cur[0]) * t, cur[1] + (des[1] - cur[1]) * t, cur[2] + (des[2] - cur[2]) * t];
      const l = Math.hypot(dir[0], dir[1], dir[2]) || 1; dir = [dir[0] / l, dir[1] / l, dir[2] / l];
    }
    pr.sp = nsp;
    pr.vx = dir[0] * nsp; pr.vy = dir[1] * nsp; pr.vz = dir[2] * nsp;
  }

  _explode(pr, x, y, z) {
    const radius = pr.splash || 0, dmg = pr.dmg || 0;
    const size = radius >= 85 ? 'big' : radius >= 60 ? 'med' : 'sm';
    this.emit({ type: 'explosion', x, y, z, size, snd: 'explosion' });
    if (pr.side === 'player') {
      for (const u of this.units) {
        if (!u.alive) continue;
        const c = this.unitCentre(u);
        const d = Math.hypot(c.x - x, c.y - y, c.z - z);
        const rr = radius + u.radius * .8;
        if (d < rr) {
          const f = clamp(1 - d / rr, 0.2, 1);
          this._applyDamage(u, dmg * f, 'explosion', pr);
        }
      }
    } else {
      // enemy explosion: hurt player and friendlies
      const p = this.player;
      if (this.state === 'flying' && !p.onGround) {
        const d = Math.hypot(p.x - x, (p.y + 3) - y, p.z - z);
        const rr = radius + 25;
        if (d < rr) {
          const f = clamp(1 - d / rr, 0.25, 1);
          this._damagePlayer(dmg * f, pr.owner === 'sam' ? 'missile' : 'rocket');
        }
      }
      for (const u of this.units) {
        if (!u.alive || u.side !== 'friendly') continue;
        const c = this.unitCentre(u);
        const d = Math.hypot(c.x - x, c.y - y, c.z - z);
        const rr = radius + u.radius * .8;
        if (d < rr) this._applyDamage(u, dmg * clamp(1 - d / rr, .2, 1), 'explosion', pr);
      }
    }
  }

  _applyDamage(unit, dmg, wkind, source) {
    if (!unit.alive || this.state !== 'flying') return;
    let d = dmg;
    if (wkind === 'bullet') {
      d /= (unit.def.armor || 1);
      if (unit.def.hard) d *= 0.18;
      if (unit.cat === 'air') d *= 1.25;
    } else if (wkind === 'explosion') {
      if (unit.def.hard) d *= 0.85;
    }
    unit.hp -= d;
    unit.hitFlash = 0.18;
    if (unit.hp <= 0) this._killUnit(unit, source);
  }

  _killUnit(unit, source) {
    if (!unit.alive) return;
    unit.alive = false;
    const c = this.unitCentre(unit);
    const big = unit.cat === 'structure' || unit.cat === 'armor' || unit.cat === 'air' || unit.kind === 'bunker';
    this.emit({ type: 'kill', unit, x: c.x, y: c.y, z: c.z, big });
    if (unit.side === 'enemy') {
      this.stats.kills++;
      if (unit.cat !== 'deco') {
        const sc = unit.def.score || 0;
        if (!this.stats.noScore) this.stats.score += sc;
        this.msg('DESTROYED: ' + unit.name + (sc ? '  +' + sc : ''), 'good', 4);
        this.emit({ type: 'radio' });
      }
    } else if (unit.side === 'friendly') {
      this.stats.friendlyKills++;
      const pen = Math.abs(unit.def.score || 0);
      this.stats.score -= pen;
      this.msg('FRATRICIDE! ' + unit.name + ' — ' + (source && source.side === 'enemy' ? 'LOST' : 'FRIENDLY FIRE') + '  -' + pen, 'alarm', 5);
      this.emit({ type: 'alarm', kind: 'fratricide' });
    }
  }

  _updateThreats() {
    const p = this.player, th = this.theatre;
    const t = this.threats;
    t.locking.length = 0; t.missiles.length = 0; t.air.length = 0; t.samsNear = 0;
    if (this.state !== 'flying') return;
    for (const u of this.units) {
      if (!u.alive) continue;
      if (u.def.sam) {
        const d = Math.hypot(u.x - p.x, u.z - p.z);
        if (d < 16000) {
          t.samsNear++;
          if (u.samState === 'locking' && u.lockT > 0) t.locking.push({ name: u.def.name, id: u.id, t: u.lockT });
        }
      }
      if (u.air && u.delay <= 0 && Math.hypot(u.x - p.x, u.z - p.z) < 12000) t.air.push({ name: u.name, id: u.id });
    }
    for (const pr of this.projectiles) {
      if (pr.side === 'enemy' && pr.kind === 'missile' && (pr.targetId === 'player' || !pr.targetDecoy) && !pr.isDecoyed) {
        t.missiles.push({ id: pr.id, name: pr.unitName || 'SAM', x: pr.x, y: pr.y, z: pr.z, t: Math.hypot(pr.x - p.x, pr.y - p.y, pr.z - p.z) / (pr.sp || 800) });
      }
    }
    p.threats.lock = t.locking.length;
    p.threats.missile = t.missiles.length;
    void th;
  }

  // ------------------------------------------------------------ objectives
  _refreshObjectives() {
    for (const o of this.objectives) {
      if (o.type === 'destroy') {
        const us = this.units.filter(u => u.tag === o.tag);
        o.total = us.length; o.alive = us.filter(u => u.alive).length;
        o.done = o.total > 0 && o.alive === 0;
      } else if (o.type === 'protect') {
        const us = this.units.filter(u => u.tag === o.tag);
        o.total = us.length; o.alive = us.filter(u => u.alive).length;
        o.done = o.alive >= o.min;
        o.failed = o.alive < o.min;
      }
    }
  }

  _updateObjectives(dt) {
    const p = this.player, th = this.theatre;
    this._refreshObjectives();
    for (const o of this.objectives) {
      if (o.type === 'pickup' && !o.done) {
        const site = this.pickupPoint;
        const d = Math.hypot(p.x - site.x, p.z - site.z);
        const agl = p.y - th.height(p.x, p.z);
        const sp = Math.hypot(p.vx, p.vz, p.vy);
        const ok = d < (this.mission.pickup.radius || 160) && agl < 45 && sp < 25 * KN;
        if (ok) { o.t += dt; p.carry = true; } else o.t = Math.max(0, o.t - dt * 1.5);
        if (o.t >= 2.0 && !o.done) {
          o.done = true; p.carry = true;
          this.msg('THE PILOT IS NOW ON BOARD', 'good', 4);
          if (!this.stats.noScore) this.stats.score += 300;
          this.emit({ type: 'radio' }); this.emit({ type: 'alarm', kind: 'done' });
        }
      } else if (o.type === 'extract' && !o.done) {
        const pick = this.objectives.find(x => x.type === 'pickup');
        if (pick && !pick.done) { o.t = 0; continue; }
        const d = Math.hypot(p.x - this.basePoint.x, p.z - this.basePoint.z);
        const agl = p.y - th.height(p.x, p.z);
        const sp = Math.hypot(p.vx, p.vz, p.vy);
        const ok = d < 320 && (p.onGround || (agl < 30 && sp < 20 * KN));
        if (ok) { o.t += dt; } else o.t = Math.max(0, o.t - dt * 1.5);
        if (o.t >= 1.5 && !o.done) {
          o.done = true;
          this.msg('PILOT EXTRACTED — MISSION COMPLETE', 'good', 4);
          if (!this.stats.noScore) this.stats.score += 300;
          this.emit({ type: 'alarm', kind: 'done' });
        }
      }
    }
    // optional bonuses
    for (const o of this.objectives) {
      if (!o.primary && o.type === 'destroy' && o.done && !o._bonus) {
        o._bonus = true;
        if (!this.stats.noScore) { this.stats.score += (o.bonus || 0); }
        this.msg('BONUS OBJECTIVE COMPLETE  +' + (o.bonus || 0), 'good', 3.5);
      }
    }
    // announce completed primary objectives (destroy)
    for (const o of this.objectives) {
      if (o.type === 'destroy' && o.primary && o.done && !o._ann) {
        o._ann = true;
        const allDone = this.objectives.filter(x => x.primary).every(x => x.done);
        if (!allDone) { this.msg('OBJETIVO CUMPLIDO: ' + o.label, 'good', 4); this.emit({ type: 'radio' }); }
      }
    }
    // fail checks
    const prot = this.objectives.find(o => o.type === 'protect' && o.primary);
    if (prot && prot.failed) { this.state = 'lost'; this.failReason = 'Convoy destroyed'; this.emit({ type: 'end', won: false }); return; }
    // win check
    const prim = this.objectives.filter(o => o.primary);
    if (prim.length && prim.every(o => o.done)) {
      this.state = 'won'; this.failReason = null;
      this.msg('MISSION COMPLETE', 'good', 6);
      this.emit({ type: 'end', won: true });
    }
  }
}
