// Global tuning data for LHX Web Edition.
// Units: positions/altitudes in feet, speeds internally ft/s, 1 knot = 1.68781 ft/s.
export const G = 32.174;
export const KN = 1.68781;
export const DEG = Math.PI / 180;

export const WEAPON_DEFS = {
  cannon:   { name: '30MM CHAIN GUN', short: '30MM', kind: 'bullet',  rof: .105, speed: 3200, life: 1.6, dmg: 11, spread: .008, snd: 'cannon',  heavy: true },
  gun20:    { name: '20MM GUN',       short: '20MM', kind: 'bullet',  rof: .085, speed: 3400, life: 1.6, dmg: 9,  spread: .007, snd: 'cannon' },
  minigun:  { name: '7.62MM MINIGUN', short: '7.62', kind: 'bullet',  rof: .055, speed: 3000, life: 1.4, dmg: 6,  spread: .014, snd: 'minigun' },
  rocket:   { name: '2.75" ROCKETS',  short: 'RKT',  kind: 'rocket',  rof: .30,  speed: 1350, accel: 700, maxSpeed: 2200, life: 5.5, dmg: 60,  splash: 75, spread: .014, snd: 'rocket',  gravity: 60 },
  hellfire: { name: 'HELLFIRE AGM',   short: 'AGM',  kind: 'missile', rof: 1.0,  speed: 620,  accel: 650, maxSpeed: 1500, life: 14,  dmg: 200, splash: 95, turn: 1.9, snd: 'missile', seeker: 'agm' },
  stinger:  { name: 'STINGER AAM',    short: 'AAM',  kind: 'missile', rof: .9,   speed: 820,  accel: 700, maxSpeed: 1900, life: 11,  dmg: 90,  splash: 60, turn: 2.6, snd: 'missile', seeker: 'ir' },
  sidewinder:{name: 'AIM-9 SIDEWINDER', short: 'AAM', kind: 'missile', rof: .9, speed: 850,  accel: 700, maxSpeed: 2000, life: 11,  dmg: 90,  splash: 60, turn: 2.8, snd: 'missile', seeker: 'ir' },
  // enemy surface-to-air missiles
  sa6m:     { name: 'SA-6',  kind: 'missile', speed: 760, accel: 480, maxSpeed: 1750, turn: 1.15, life: 14, dmg: 55, splash: 80, seeker: 'radar' },
  sa8m:     { name: 'SA-8',  kind: 'missile', speed: 720, accel: 520, maxSpeed: 1800, turn: 1.45, life: 12, dmg: 50, splash: 75, seeker: 'radar' },
  erocket:  { name: 'S-5 ROCKET', kind: 'erocket', speed: 900, life: 7, dmg: 26, splash: 90 },
};

export const AIRCRAFT_ORDER = ['apache', 'lhx', 'blackhawk', 'osprey'];

export const AIRCRAFT = {
  apache: {
    id: 'apache', name: 'AH-64A APACHE', role: 'Attack helicopter', sprite: 0, cockpit: 'apache',
    hover: .5, climbMax: 42, drag: .058, maxPitch: .42, pitchAccel: .86, maxRoll: .60, rollAccel: .52,
    pitchRate: 2.6, rollRate: 2.8, yawRate: .95, bankRate: 1.05, maxSpeed: 180,
    health: 130, armor: 1.0, eyeUp: 6.0, eyeFwd: 1.5, gearHeight: 7.5, rotorR: 24,
    weapons: [ { id: 'cannon', ammo: 1200 }, { id: 'rocket', ammo: 38 }, { id: 'hellfire', ammo: 8 }, { id: 'stinger', ammo: 4 } ],
    chaff: 30, flares: 30, stealth: 0, canGear: true, planeMode: false,
    mfds: [ ['CAM', 'WPN', 'OBJ', 'TGT', 'MAP', 'SYS'] ],
    bars: { speed: 55, armor: 85, agility: 60, firepower: 95 },
    blurb: 'El caballo de batalla. Cañón de 30 mm, cohetes, Hellfire y Stingers.\nMuy blindado y estable; algo pesado.',
  },
  lhx: {
    id: 'lhx', name: 'LHX LIGHT HELICOPTER', role: 'Stealth scout / attack', sprite: 2, cockpit: 'lhx',
    hover: .5, climbMax: 52, drag: .070, maxPitch: .46, pitchAccel: .95, maxRoll: .68, rollAccel: .62,
    pitchRate: 3.2, rollRate: 3.4, yawRate: 1.05, bankRate: 1.20, maxSpeed: 210,
    health: 95, armor: .85, eyeUp: 5.2, eyeFwd: 2.2, gearHeight: 6.0, rotorR: 20,
    weapons: [ { id: 'gun20', ammo: 600 }, { id: 'rocket', ammo: 16 }, { id: 'hellfire', ammo: 6 }, { id: 'stinger', ammo: 6 } ],
    chaff: 24, flares: 24, stealth: .5, canGear: true, planeMode: false,
    mfds: [ ['MAP', 'OBJ', 'WPN', 'TGT', 'CAM', 'SYS'], ['CAM', 'WPN', 'OBJ', 'TGT', 'MAP', 'SYS'], ['SYS', 'WPN', 'OBJ', 'TGT', 'CAM', 'MAP'] ],
    bars: { speed: 78, armor: 55, agility: 95, firepower: 80 },
    blurb: 'Tres MFD, muy ágil y rápido. Baja firma radar: los SAM tardan más\nen engancharte. Armadura ligera.',
  },
  blackhawk: {
    id: 'blackhawk', name: 'UH-60 BLACK HAWK', role: 'Utility / transport helicopter', sprite: 1, cockpit: 'blackhawk',
    hover: .5, climbMax: 40, drag: .062, maxPitch: .40, pitchAccel: .80, maxRoll: .55, rollAccel: .46,
    pitchRate: 2.4, rollRate: 2.5, yawRate: .85, bankRate: .95, maxSpeed: 165,
    health: 150, armor: 1.2, eyeUp: 6.5, eyeFwd: 2.0, gearHeight: 7.5, rotorR: 27,
    weapons: [ { id: 'minigun', ammo: 3000 }, { id: 'rocket', ammo: 14 }, { id: 'stinger', ammo: 2 } ],
    chaff: 24, flares: 28, stealth: 0, canGear: true, planeMode: false,
    mfds: [ ['CAM', 'WPN', 'OBJ', 'MAP', 'TGT', 'SYS'] ],
    bars: { speed: 50, armor: 95, agility: 50, firepower: 55 },
    blurb: 'Resistente y con mucha munición de 7.62 mm. Sin Hellfire:\nlos blindados duros requieren cohetes o paciencia.',
  },
  osprey: {
    id: 'osprey', name: 'V-22 OSPREY', role: 'Tiltrotor · helicóptero ⇄ avión (V)', sprite: 3, cockpit: 'osprey',
    hover: .5, climbMax: 36, drag: .068, maxPitch: .38, pitchAccel: .78, maxRoll: .50, rollAccel: .44,
    pitchRate: 2.0, rollRate: 2.1, yawRate: .70, bankRate: .85, maxSpeed: 190,
    planeMaxKn: 380, planeMinKn: 95, planeAccel: 28, planeBank: 1.6,
    health: 115, armor: 1.0, eyeUp: 7.5, eyeFwd: 3.0, gearHeight: 8.5, rotorR: 19,
    weapons: [ { id: 'minigun', ammo: 1500 }, { id: 'rocket', ammo: 12 }, { id: 'sidewinder', ammo: 6 } ],
    chaff: 24, flares: 24, stealth: 0, canGear: true, planeMode: true,
    mfds: [ ['MAP', 'OBJ', 'WPN', 'TGT', 'CAM', 'SYS'], ['CAM', 'WPN', 'OBJ', 'TGT', 'MAP', 'SYS'] ],
    bars: { speed: 72, armor: 70, agility: 42, firepower: 65 },
    blurb: 'Pulsa V para pasar a modo avión: muy rápido para interceptar.\nEn helicóptero es torpe; en avión no puede quedarse quieto.',
  },
};

// ---------------------------------------------------------------- units
// cat: sam | aaa | radar | armor | apc | soft | air | structure | deco | friend
export const UNIT_DEFS = {
  // ---- threat / enemy ----
  sa6:  { name: 'SA-6 GAINFUL', scale: 1.9, cat: 'sam', hp: 40, radius: 42, height: 18, score: 150, threat: 'SAM',
          sam: { range: 11500, lock: 2.4, reload: 7.5, missile: 'sa6m', maxAir: 2 } },
  sa8:  { name: 'SA-8 GECKO', scale: 1.9, cat: 'sam', hp: 45, radius: 36, height: 16, score: 160, threat: 'SAM',
          sam: { range: 9000, lock: 2.0, reload: 6.0, missile: 'sa8m', maxAir: 2 } },
  zsu23:{ name: 'ZSU-23-4 SHILKA', scale: 1.9, cat: 'aaa', hp: 36, radius: 26, height: 12, score: 80, threat: 'AAA',
          aa: { range: 2800, dmg: 4, interval: .30, chance: .40 } },
  zsu57:{ name: 'S-60 57MM AAA', scale: 1.9, cat: 'aaa', hp: 34, radius: 30, height: 12, score: 90, threat: 'AAA',
          aa: { range: 3600, dmg: 5, interval: .42, chance: .45 } },
  radar:{ name: 'EARLY WARNING RADAR', scale: 1.9, cat: 'radar', hp: 32, radius: 38, height: 22, score: 110, threat: 'RADAR' },
  t72:  { name: 'T-72 TANK', scale: 1.85, cat: 'armor', hp: 78, armor: 1.5, radius: 24, height: 10, score: 95, threat: 'ARMOR', moveSpeed: 26,
          aa: { range: 2300, dmg: 3, interval: .45, chance: .28 },
          ground: { range: 4200, dmg: 9, interval: 3.0, chance: .45 } },
  t55:  { name: 'T-55 TANK', scale: 1.85, cat: 'armor', hp: 62, armor: 1.3, radius: 24, height: 10, score: 80, threat: 'ARMOR', moveSpeed: 25,
          aa: { range: 2100, dmg: 3, interval: .45, chance: .25 },
          ground: { range: 3800, dmg: 8, interval: 2.8, chance: .45 } },
  bmp2: { name: 'BMP-2 IFV', scale: 1.85, cat: 'apc', hp: 46, armor: 1.2, radius: 22, height: 9, score: 60, threat: 'ARMOR', moveSpeed: 42,
          aa: { range: 1900, dmg: 2, interval: .35, chance: .25 },
          ground: { range: 3200, dmg: 5, interval: 2.2, chance: .42 } },
  btr70:{ name: 'BTR-70 APC', scale: 1.85, cat: 'apc', hp: 36, armor: 1.1, radius: 22, height: 9, score: 45, threat: 'ARMOR', moveSpeed: 40,
          aa: { range: 1500, dmg: 2, interval: .45, chance: .20 },
          ground: { range: 2600, dmg: 5, interval: 1.7, chance: .55 } },
  brdm: { name: 'BRDM-2 SCOUT', scale: 1.85, cat: 'apc', hp: 26, radius: 20, height: 8, score: 35, threat: 'ARMOR', moveSpeed: 46,
          ground: { range: 2200, dmg: 4, interval: 1.8, chance: .5 } },
  truck:{ name: 'SUPPLY TRUCK', scale: 1.85, cat: 'soft', hp: 20, radius: 22, height: 10, score: 30, threat: 'SOFT', moveSpeed: 38 },
  man:  { name: 'INFANTRY', scale: 2.2, cat: 'soft', hp: 3, radius: 6, height: 7, score: 10, threat: 'SOFT', moveSpeed: 7 },
  mig27:{ name: 'MIG-27 FLUBBER', scale: 1.5, cat: 'air', air: true, hp: 52, radius: 46, height: 20, score: 220, threat: 'FIGHTER', speedKn: 340,
          turn: .38, agl: 650, gunDmg: 3, rocketDmg: 22 },
  hind: { name: 'MI-24 HIND', scale: 1.55, cat: 'air', air: true, hp: 72, radius: 36, height: 20, score: 170, threat: 'HELI', speedKn: 115,
          turn: .55, agl: 420, gunDmg: 3, rocketDmg: 24 },
  havoc:{ name: 'MI-28 HAVOC', scale: 1.55, cat: 'air', air: true, hp: 88, radius: 36, height: 20, score: 200, threat: 'HELI', speedKn: 125,
          turn: .60, agl: 380, gunDmg: 4, rocketDmg: 26 },
  bunker:{ name: 'COMMAND BUNKER', scale: 1.5, cat: 'structure', hp: 280, hard: true, armor: 2.4, radius: 58, height: 30, score: 320, threat: 'BUNKER' },
  factory:{ name: 'FACTORY', scale: 1.25, cat: 'structure', hp: 130, radius: 75, height: 45, score: 100, threat: 'STRUCT' },
  hangar:{ name: 'HANGAR', scale: 1.3, cat: 'structure', hp: 90, radius: 55, height: 30, score: 70, threat: 'STRUCT' },
  house: { name: 'HOUSE', scale: 1.45, cat: 'deco', hp: 25, radius: 30, height: 22, score: 0 },
  tent:  { name: 'TENT', scale: 1.7, cat: 'deco', hp: 12, radius: 25, height: 14, score: 0 },
  oil:   { name: 'OIL TANKS', scale: 1.45, cat: 'structure', hp: 60, radius: 45, height: 25, score: 50, threat: 'STRUCT' },
  tower: { name: 'CONTROL TOWER', scale: 1.5, cat: 'structure', hp: 50, radius: 22, height: 45, score: 60, threat: 'STRUCT' },
  crate: { name: 'SUPPLY CRATE', scale: 2.8, cat: 'deco', hp: 10, radius: 12, height: 6, score: 0 },
  palm:  { name: 'PALM', scale: 1.55, cat: 'deco', hp: 6, radius: 14, height: 35, score: 0 },
  tree:  { name: 'TREE', scale: 1.6, cat: 'deco', hp: 6, radius: 14, height: 32, score: 0 },

  // ---- friendlies ----
  m1:    { name: 'M1 ABRAMS', scale: 1.85, cat: 'friend', side: 'friendly', hp: 95, armor: 1.6, radius: 24, height: 10, score: 250, moveSpeed: 24,
           ground: { range: 4200, dmg: 16, interval: 2.0, chance: .72 } },
  m2:    { name: 'M2 BRADLEY', scale: 1.85, cat: 'friend', side: 'friendly', hp: 55, armor: 1.2, radius: 22, height: 9, score: 200, moveSpeed: 38,
           ground: { range: 3000, dmg: 8, interval: 1.4, chance: .6 },
           aa: { range: 1600, dmg: 2, interval: .4, chance: .2 } },
  m113:  { name: 'M113 APC', scale: 1.85, cat: 'friend', side: 'friendly', hp: 65, armor: 1.1, radius: 22, height: 9, score: 150, moveSpeed: 40,
           ground: { range: 2200, dmg: 5, interval: 1.6, chance: .45 },
           aa: { range: 1300, dmg: 2, interval: .5, chance: .18 } },
  ftruck:{ name: 'US ARMY TRUCK', scale: 1.85, cat: 'friend', side: 'friendly', hp: 36, radius: 22, height: 10, score: 100, moveSpeed: 45 },
  uh60:  { name: 'UH-60 BLACK HAWK', scale: 1.5, cat: 'friend', side: 'friendly', air: true, hp: 60, radius: 36, height: 18, score: 250, speedKn: 90, moveSpeed: 90 },
  fman:  { name: 'CIVILIAN', scale: 2.0, cat: 'friend', side: 'friendly', hp: 2, radius: 6, height: 7, score: 50 },
};

export const SIDE_LABEL = { enemy: 'HOSTILE', friendly: 'FRIENDLY', neutral: 'NEUTRAL' };

// Mission definitions live in missions.js
