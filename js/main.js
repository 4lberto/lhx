// LHX Web Edition — application controller: asset loading, menus, input, main loop.
import { AIRCRAFT, AIRCRAFT_ORDER, WEAPON_DEFS, UNIT_DEFS, KN } from './config.js';
import { MISSIONS, MISSION_BY_ID, THEATRES, THEATRE_ORDER } from './missions.js';
import { Theatre } from './terrain.js';
import { Game } from './game.js';
import { View } from './view.js';
import { Hud } from './hud.js';
import { AudioSys } from './audio.js';

const $ = id => document.getElementById(id);
const stage = $('stage');
const glCanvas = $('gl');
const hudCanvas = $('hud');

const app = {
  screen: 'title', missionId: null, aircraftId: 'apache', game: null,
  paused: false, endAt: null, debriefShown: false, prevScreen: 'title',
  keys: {}, cockpits: {}, cockpitImgs: {}, theatres: {}, texImgs: {}, mapImgs: {},
  tall: false, Hlog: 200,
  ui: { mode: 'cockpit', cockpitHidden: false, radarRange: 8000, radarIdx: 2, zoom: 1, cockpitImg: null, cockpitDef: null, viewRect: { x: 0, y: 0, w: 320, h: 200 }, reticle: { x: 160, y: 100 }, targetLocked: false, tall: false, Hlog: 200, panelH: 124 },
};
const RADAR_RANGES = [3000, 6000, 12000, 24000, 48000];

let view = null, hud = null, audio = null;
let lastT = 0;

// expose for debugging / testing
window.__lhx = app;

// ------------------------------------------------------------ helpers
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function showScreen(name) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('active', s.id === 'scr-' + name);
  app.screen = name || 'flight';
  if (name !== 'pause') app.keys = {};
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}
function setLoading(text, frac) {
  $('load-text').textContent = text;
  $('load-fill').style.width = Math.round(frac * 100) + '%';
}
function loadImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('img ' + src)); im.src = src; });
}

// ------------------------------------------------------------ boot
async function boot() {
  setLoading('LOADING RESOURCES…', 0.05);
  const steps = 1 + 4 + THEATRE_ORDER.length * 2;
  let done = 0;
  const tick = (label) => { done++; setLoading(label, Math.min(1, done / steps)); };

  const defs = await (await fetch('assets/cockpit/cockpits.json')).json();
  app.cockpits = defs;
  for (const k of Object.keys(defs)) {
    app.cockpitImgs[k] = await loadImage('assets/' + defs[k].img);
  }
  tick('COCKPITS LOADED');

  for (const id of THEATRE_ORDER) {
    const th = THEATRES[id];
    app.theatres[id] = new Theatre(await (await fetch(th.terrain)).json());
    tick('THEATRE ' + th.label);
    app.texImgs[id] = await loadImage(th.tex);
    tick('IMAGERY ' + th.label);
    app.mapImgs[id] = await loadImage(th.map);
  }

  view = new View(glCanvas);
  hud = new Hud(hudCanvas);
  audio = new AudioSys();
  for (const k of Object.keys(defs)) hud.setCockpit(k, app.cockpitImgs[k], defs[k]);
  for (const id of THEATRE_ORDER) hud.setMap(id, app.mapImgs[id]);
  window.__lhx.view = view; window.__lhx.hud = hud; window.__lhx.audio = audio;
  window.__lhx.updateUiForFrame = updateUiForFrame;
  Object.assign(window.__lhx, { Game, MISSIONS, MISSION_BY_ID, AIRCRAFT, UNIT_DEFS, THEATRES, launchMission, showScreen, showDebrief });

  buildMissionList();
  bindUI();
  bindKeys();
  resize();
  new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));

  setLoading('READY', 1);
  setTimeout(() => $('loading').classList.add('hidden'), 250);
  showScreen('title');
  requestAnimationFrame(loop);
}

function resize() {
  const vw = window.innerWidth || stage.clientWidth, vh = window.innerHeight || stage.clientHeight;
  app.tall = vh > vw * 1.08; // portrait / tall viewport (phone, narrow side panel...)
  stage.classList.toggle('tall', app.tall);
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  stage.style.setProperty('--u', (w / 320) + 'px');
  const tallFlight = app.tall && stage.classList.contains('flying');
  // in tall mode while flying the overlay is 320 logical px wide and as tall as the screen needs
  app.Hlog = tallFlight ? Math.max(430, Math.min(960, Math.round(320 * h / w))) : 200;
  // HUD backing store at device resolution (high-res text and instruments, no giant pixels)
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const cw = Math.max(320, Math.round(w * dpr)), ch = Math.max(app.Hlog, Math.round(h * dpr));
  if (hudCanvas.width !== cw || hudCanvas.height !== ch) { hudCanvas.width = cw; hudCanvas.height = ch; }
  if (hud) hud.setLayout(app.Hlog, tallFlight, cw, ch);
  if (view) view.resize(w, h);
}

// ------------------------------------------------------------ mission list / briefing
function buildMissionList() {
  const wrap = $('mission-list');
  wrap.innerHTML = '';
  for (const tid of THEATRE_ORDER) {
    const th = THEATRES[tid];
    const col = document.createElement('div'); col.className = 'mcol';
    col.innerHTML = `<h3>${th.label}<small>${th.region}</small></h3>`;
    for (const m of MISSIONS.filter(mm => mm.theatre === tid)) {
      const b = document.createElement('button'); b.className = 'mission-card'; b.dataset.mission = m.id;
      b.innerHTML = `<span class="m-tag"><span>${escapeHtml(m.codename)}</span><span class="m-scn">${m.scenario}</span></span><b>${escapeHtml(m.title)}</b><small>${escapeHtml(m.summary)}</small>`;
      b.addEventListener('click', () => { audio && audio.init(); openBriefing(m.id); });
      col.appendChild(b);
    }
    wrap.appendChild(col);
  }
}

function openBriefing(id) {
  app.missionId = id;
  const m = MISSION_BY_ID[id];
  if (!m) return;
  const body = $('brief-body');
  const paras = m.briefing.split('\n\n');
  let html = `<h4>${escapeHtml(m.title)} — ${escapeHtml(m.codename)}</h4>`;
  html += `<div class="brief-meta">${THEATRES[m.theatre].label} · ${escapeHtml(m.location)} · ${escapeHtml(m.date)} · ${m.scenario}</div>`;
  for (const p of paras) html += `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`;
  html += `<div class="obj"><b>OBJETIVOS</b><ul>${m.objectives.map(o => `<li>${o.primary ? '' : '<i>[opcional]</i> '}${escapeHtml(o.label)}</li>`).join('')}</ul></div>`;
  body.innerHTML = html;
  renderAircraftCard();
  showScreen('briefing');
}

function renderAircraftCard() {
  const ac = AIRCRAFT[app.aircraftId], idx = AIRCRAFT_ORDER.indexOf(app.aircraftId);
  $('ac-sprite').style.backgroundPosition = `calc(var(--u) * ${-ac.sprite * 52}) 0`;
  $('ac-name').textContent = ac.name;
  $('ac-role').textContent = ac.role;
  const labels = { speed: 'VELOCIDAD', armor: 'BLINDAJE', agility: 'AGILIDAD', firepower: 'POTENCIA' };
  $('ac-stats').innerHTML = ['speed', 'armor', 'agility', 'firepower'].map(k => `<div class="st"><span>${labels[k]}</span><div class="bar ${k === 'firepower' ? 'arm' : ''}"><i style="width:${ac.bars[k]}%"></i></div></div>`).join('');
  $('ac-weapons').textContent = ac.weapons.map(w => `${WEAPON_DEFS[w.id].name} × ${w.ammo}`).join('\n') + `\nCH ${ac.chaff} · FL ${ac.flares} · ${ac.mfds.length} MFD\n\n` + ac.blurb;
  $('ac-index').textContent = `${idx + 1} / ${AIRCRAFT_ORDER.length}`;
}

// ------------------------------------------------------------ UI bindings
function bindUI() {
  $('btn-start').addEventListener('click', () => { audio.init(); showScreen('missions'); });
  $('btn-controls').addEventListener('click', () => { app.prevScreen = app.screen === 'flight' || app.screen === 'pause' ? 'pause' : 'title'; showScreen('controls'); });
  $('btn-controls-close').addEventListener('click', () => showScreen(app.prevScreen || 'title'));
  $('btn-credits').addEventListener('click', () => showScreen('credits'));
  $('btn-credits-close').addEventListener('click', () => showScreen('title'));
  for (const b of document.querySelectorAll('[data-goto]')) b.addEventListener('click', () => showScreen(b.dataset.goto));
  $('ac-prev').addEventListener('click', () => cycleAircraft(-1));
  $('ac-next').addEventListener('click', () => cycleAircraft(1));
  $('btn-launch').addEventListener('click', () => { audio.init(); launchMission(app.missionId, app.aircraftId); });
  $('btn-brief-back').addEventListener('click', () => showScreen('missions'));

  $('btn-resume').addEventListener('click', resumeGame);
  $('btn-pause-controls').addEventListener('click', () => { app.prevScreen = 'pause'; showScreen('controls'); });
  $('btn-restart').addEventListener('click', () => launchMission(app.missionId, app.aircraftId));
  $('btn-abort').addEventListener('click', () => { if (app.game) abortMission(); });
  $('btn-db-missions').addEventListener('click', () => { leaveGame(); showScreen('missions'); });
  $('btn-db-retry').addEventListener('click', () => launchMission(app.missionId, app.aircraftId));
}
function cycleAircraft(d) {
  const i = AIRCRAFT_ORDER.indexOf(app.aircraftId);
  app.aircraftId = AIRCRAFT_ORDER[(i + d + AIRCRAFT_ORDER.length) % AIRCRAFT_ORDER.length];
  renderAircraftCard();
  if (audio) audio.play('click', .7);
}

// ------------------------------------------------------------ launching & flow
function launchMission(missionId, aircraftId) {
  const m = MISSION_BY_ID[missionId];
  if (!m) return;
  app.missionId = missionId; app.aircraftId = aircraftId;
  const theatre = app.theatres[m.theatre];
  view.setTheatre(theatre, app.texImgs[m.theatre]);
  const game = new Game(theatre, m, aircraftId);
  app.game = game;
  app.paused = false; game.paused = false;
  app.endAt = null; app.debriefShown = false;
  app.keys = {};
  app.ui.mode = 'cockpit'; app.ui.cockpitHidden = false; app.ui.radarIdx = 1; app.ui.radarRange = RADAR_RANGES[1]; app.ui.zoom = 1;
  stage.classList.add('flying');
  resize();
  showScreen(null);
  if (m.startMsg) game.msg(m.startMsg, 'info', 7);
  lastT = performance.now();
  audio.init();
  // warm up one frame
  try { view.sync(game, 0.016); } catch (e) { console.error(e); }
}

function pauseGame() {
  const g = app.game;
  if (!g || g.state !== 'flying' || app.paused || app.screen !== 'flight') return;
  app.paused = true; g.paused = true;
  audio.silenceEngine();
  const m = MISSION_BY_ID[app.missionId];
  $('pause-mission').textContent = `${m.title} · ${THEATRES[m.theatre].label} · ${AIRCRAFT[app.aircraftId].name}`;
  showScreen('pause');
}
function resumeGame() {
  if (!app.game) return;
  app.paused = false; app.game.paused = false;
  showScreen(null);
  lastT = performance.now();
}
function abortMission() {
  const g = app.game; if (!g) return;
  if (g.state === 'flying') { g.state = 'lost'; g.failReason = 'Mission aborted'; g.emit({ type: 'end', won: false }); }
  app.paused = false; g.paused = false;
  showDebrief();
}
function leaveGame() {
  app.game = null; app.paused = false; app.endAt = null; app.debriefShown = false;
  stage.classList.remove('flying');
  resize();
  audio.silenceEngine();
  hud.ctx.clearRect(0, 0, 320, 200);
}

function medalFor(score, won) {
  if (!won) return { name: 'SIN MEDALLA', dim: true };
  if (score >= 1100) return { name: 'MEDAL OF HONOR', dim: false };
  if (score >= 700) return { name: 'DISTINGUISHED SERVICE CROSS', dim: false };
  if (score >= 400) return { name: 'SILVER STAR', dim: false };
  if (score >= 150) return { name: 'AIR MEDAL', dim: false };
  return { name: 'SIN MEDALLA', dim: true };
}

function showDebrief() {
  const g = app.game; if (!g) return;
  app.debriefShown = true;
  audio.silenceEngine();
  const m = MISSION_BY_ID[app.missionId];
  const won = g.state === 'won';
  const title = $('db-title');
  title.textContent = won ? 'MISSION COMPLETE' : 'MISSION FAILED';
  title.classList.toggle('fail', !won);
  $('db-sub').textContent = `${m.title} — ${m.codename} · ${THEATRES[m.theatre].label} · ${AIRCRAFT[app.aircraftId].name}` + (won ? '' : (g.failReason ? ' · ' + g.failReason : ''));
  const objEl = $('db-objectives');
  let oh = '<b>OBJETIVOS</b>';
  for (const o of g.objectives) {
    let mark, cls, txt = o.label;
    if (o.type === 'destroy') {
      const ok = !!o.done; mark = ok ? '[OK]' : '[X]';
      cls = ok ? (o.primary ? 'ok' : 'opt') : 'fail';
      txt += ` (${o.total - o.alive}/${o.total})`;
      if (!o.primary) txt += ` +${o.bonus || 0}`;
    } else if (o.type === 'protect') {
      mark = o.alive >= o.min ? '[OK]' : '[X]'; cls = o.alive >= o.min ? 'ok' : 'fail';
      txt += ` (${o.alive}/${o.total})`;
    } else if (o.type === 'pickup' || o.type === 'extract') {
      mark = o.done ? '[OK]' : '[X]'; cls = o.done ? 'ok' : 'fail';
    }
    oh += `<div class="${cls}">${mark} ${escapeHtml(txt)}</div>`;
  }
  objEl.innerHTML = oh;
  const t = g.time;
  const med = medalFor(g.stats.score, won);
  const rows = [
    ['Tiempo de misión', `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`],
    ['Enemigos destruidos', g.stats.kills],
    ['Fuego amigo', g.stats.friendlyKills],
    ['Puntuación', g.stats.noScore ? 'RENUNCIADA' : g.stats.score],
  ];
  $('db-stats').innerHTML = '<table>' + rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('') + '</table>';
  const ma = document.querySelector('.medal-art'); ma.classList.toggle('dim', med.dim);
  $('db-medal-text').innerHTML = `<div>${won ? 'CONDECORACIÓN' : 'SIN CONDECORACIÓN'}</div><div style="color:#fff;font-size:.8em;margin-top:calc(var(--u)*1.5)">${med.name}</div>`;
  showScreen('debrief');
}

// ------------------------------------------------------------ input
function bindKeys() {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', e => { app.keys[e.code] = false; });
  window.addEventListener('blur', () => { app.keys = {}; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
}

function onKeyDown(e) {
  const code = e.code;
  const flyingNow = app.game && app.screen === 'flight' && !app.paused && app.game.state === 'flying';
  // let a focused menu button handle Enter / Space itself (avoids double activation)
  if (!flyingNow && (code === 'Enter' || code === 'Space') && e.target && e.target.tagName === 'BUTTON') return;
  // Global stop for page scroll on game keys while flying / paused
  if (app.game && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab', 'Backspace', 'F1', 'F2', 'F3', 'F5', 'F9', 'Quote', 'Slash', 'BracketLeft', 'BracketRight', 'Comma', 'Period', 'Minus', 'Equal', 'NumpadAdd', 'NumpadSubtract'].includes(code)) {
    if (app.screen === 'flight' || app.screen === 'pause') e.preventDefault();
  }
  app.keys[code] = true;

  if (app.screen === 'title' && (code === 'Enter' || code === 'Space')) { audio && audio.init(); showScreen('missions'); e.preventDefault(); return; }
  if (app.screen === 'pause') {
    if (code === 'Escape' || code === 'KeyP') { e.preventDefault(); resumeGame(); }
    return;
  }
  if (app.screen === 'debrief') {
    if (code === 'Enter') { launchMission(app.missionId, app.aircraftId); e.preventDefault(); }
    if (code === 'Escape') { leaveGame(); showScreen('missions'); }
    return;
  }
  if (app.screen === 'briefing') {
    if (code === 'Enter') { audio.init(); launchMission(app.missionId, app.aircraftId); e.preventDefault(); }
    if (code === 'Escape' || code === 'Backspace') { showScreen('missions'); e.preventDefault(); }
    return;
  }
  if (app.screen === 'missions' && (code === 'Escape' || code === 'Backspace')) { showScreen('title'); return; }
  if (app.screen === 'controls' && (code === 'Escape' || code === 'Enter' || code === 'Backspace')) { showScreen(app.prevScreen || 'title'); return; }
  if (app.screen === 'credits' && (code === 'Escape' || code === 'Enter')) { showScreen('title'); return; }
  if (app.screen === 'pause' || app.screen === 'debrief') return;

  if (flyingNow) {
    const g = app.game, p = g.player, ui = app.ui;
    if (e.repeat && !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) { /* single-shot keys below ignore repeats */ }
    switch (code) {
      case 'KeyP': case 'Escape': e.preventDefault(); pauseGame(); return;
      case 'F1': ui.mode = 'cockpit'; e.preventDefault(); break;
      case 'F2': ui.mode = 'mast'; e.preventDefault(); break;
      case 'F3': ui.mode = 'map'; e.preventDefault(); break;
      case 'F5': ui.mode = 'chase'; e.preventDefault(); break;
      case 'F9': ui.mode = 'satellite'; e.preventDefault(); break;
      case 'Backspace': ui.cockpitHidden = !ui.cockpitHidden; break;
      case 'Digit1': g.setThrottle(0); break;
      case 'Digit2': g.setThrottle(.3); break;
      case 'Digit3': g.setThrottle(.5); break;
      case 'Digit4': g.setThrottle(.7); break;
      case 'Digit5': g.setThrottle(1); break;
      case 'Digit6': g.adjustThrottle(-.1); break;
      case 'Digit7': g.adjustThrottle(.1); break;
      case 'BracketLeft': g.selectWeapon(-1); break;
      case 'BracketRight': g.selectWeapon(1); break;
      case 'Enter': case 'Tab': e.preventDefault(); g.nextTarget(); break;
      case 'Quote': g.bestTarget(); break;
      case 'KeyC': g.releaseChaff(); break;
      case 'KeyF': g.releaseFlare(); break;
      case 'KeyR': if (e.ctrlKey) { g.cheatResupply(); } else if (!e.repeat) g.toggleRadarJam(); break;
      case 'KeyI': if (!e.repeat) g.toggleIrJam(); break;
      case 'Comma': app.ui.radarIdx = Math.max(0, app.ui.radarIdx - 1); app.ui.radarRange = RADAR_RANGES[app.ui.radarIdx]; break;
      case 'Period': app.ui.radarIdx = Math.min(RADAR_RANGES.length - 1, app.ui.radarIdx + 1); app.ui.radarRange = RADAR_RANGES[app.ui.radarIdx]; break;
      case 'Equal': case 'NumpadAdd': {
        // view zoom in (original LHX: "+ Zoom In")
        app.ui.zoom = Math.min(6, Math.round(app.ui.zoom * 1.25 * 100) / 100);
        g.msg('ZOOM ×' + app.ui.zoom.toFixed(2).replace(/0$/, ''), 'info', 1.6);
        break;
      }
      case 'Minus': case 'NumpadSubtract': {
        // view zoom out (original LHX: "- Zoom Out")
        app.ui.zoom = Math.max(1, Math.round(app.ui.zoom / 1.25 * 100) / 100);
        g.msg('ZOOM ×' + app.ui.zoom.toFixed(2).replace(/0$/, ''), 'info', 1.6);
        break;
      }
      case 'KeyA': if (e.ctrlKey) { g.cycleMfd(0, 0); } else g.cycleMfd(0, e.shiftKey ? -1 : 1); break;
      case 'KeyS': g.cycleMfd(1, e.shiftKey ? -1 : 1); break;
      case 'KeyD': g.cycleMfd(2, e.shiftKey ? -1 : 1); break;
      case 'KeyW': g.nextWaypoint(); break;
      case 'KeyG': g.toggleGear(); break;
      case 'KeyV': g.togglePlane(); break;
      case 'KeyX': g.dropSupplies(); break;
      case 'KeyZ': g.pickUpSupplies(); break;
      case 'KeyT': g.toggleTimeCompression(); break;
      case 'KeyQ': if (e.ctrlKey || e.metaKey) { e.preventDefault(); abortMission(); } break;
      case 'KeyM': app.muted = !app.muted; audio.setMuted(app.muted); if (app.muted) g.msg('SOUND OFF', 'info', 2); else g.msg('SOUND ON', 'info', 2); break;
    }
  }
}

function readFlightInput() {
  const k = app.keys;
  const cp = ((k.ArrowUp || k.Numpad8) ? 1 : 0) - ((k.ArrowDown || k.Numpad2) ? 1 : 0);
  const cr = ((k.ArrowRight || k.Numpad6) ? 1 : 0) - ((k.ArrowLeft || k.Numpad4) ? 1 : 0);
  const cy = ((k.KeyE || k.Digit0) ? 1 : 0) - ((k.KeyQ || k.Digit9) ? 1 : 0);
  return { cp, cr, cy, fire: !!k.Space };
}

// ------------------------------------------------------------ UI state per frame
function updateUiForFrame(g) {
  const ui = app.ui, ac = g.ac, p = g.player;
  const cdef = app.cockpits[ac.cockpit];
  ui.cockpitDef = cdef;
  ui.cockpitImg = app.cockpitImgs[ac.cockpit];
  const sx = cdef.skybox; // [x0,y0,x1,y1]
  ui.tall = app.tall && stage.classList.contains('flying');
  ui.Hlog = app.Hlog;
  ui.panelH = 124;
  ui.targetLocked = !!(g.targetId != null && g.threats && (g.threats.locking.length > 0));
  // zoomed target camera: rendered live inside whichever MFD is currently showing the CAM page
  ui.targetInset = null;
  const tsel = g.targetId != null ? g.getUnit(g.targetId) : null;
  if (tsel && tsel.alive && hud) {
    for (const r of hud.mfdLayout(ac, ui)) {
      if (g.mfdMode(r.idx) === 'CAM') {
        ui.targetInset = { x: r.x + r.w * (1 / 80), y: r.y + r.h * (9 / 57), w: r.w * (78 / 80), h: r.h * (47 / 57) };
        break;
      }
    }
  }
  if (ui.tall) {
    // tall/portrait layout: world fills the screen above a bottom instrument panel
    const wTop = app.Hlog - ui.panelH;
    if (ui.mode === 'map') {
      ui.reticle = { x: 160, y: 100 };
      ui.viewRect = { x: 2, y: 20, w: 316, h: app.Hlog - 24 };
    } else {
      ui.reticle = { x: 160, y: Math.round(wTop * 0.50) };
      ui.viewRect = { x: 2, y: 20, w: 316, h: wTop - 24 };
    }
    void p;
    return;
  }
  if (ui.mode === 'cockpit') {
    ui.reticle = { x: cdef.view[0], y: cdef.view[1] };
    ui.viewRect = { x: Math.max(0, sx[0]) + 1, y: Math.max(0, sx[1]) + 1, w: Math.min(319, sx[2]) - Math.max(0, sx[0]) - 1, h: Math.min(199, sx[3]) - Math.max(0, sx[1]) - 1 };
    if (ui.cockpitHidden) ui.viewRect = { x: 2, y: 18, w: 316, h: 168 };
  } else if (ui.mode === 'mast') {
    ui.reticle = { x: 160, y: 84 };
    ui.viewRect = { x: 2, y: 20, w: 316, h: 166 };
  } else if (ui.mode === 'chase') {
    ui.reticle = { x: 160, y: 92 };
    ui.viewRect = { x: 2, y: 20, w: 316, h: 162 };
  } else if (ui.mode === 'satellite') {
    ui.reticle = { x: 160, y: 100 };
    ui.viewRect = { x: 2, y: 20, w: 316, h: 178 };
  } else {
    ui.reticle = { x: 160, y: 100 };
    ui.viewRect = { x: 2, y: 20, w: 316, h: 170 };
  }
  void p;
}

// ------------------------------------------------------------ main loop
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - lastT) / 1000, 0.05);
  lastT = now;
  const g = app.game;
  if (!g) return;
  if (app.paused) return;

  if (g.state === 'flying') {
    const input = readFlightInput();
    g.update(dt, input);
  } else {
    g._age(dt);
  }
  view.sync(g, dt);
  const ev = g.drainEvents();
  view.handleEvents(ev, g, audio);
  if (g.state !== 'flying' && app.endAt == null) {
    app.endAt = now + (g.state === 'won' ? 1700 : 1500);
  }
  updateUiForFrame(g);
  const cdef = app.cockpits[g.ac.cockpit];
  view.showPlayer = app.ui.mode === 'chase' || app.ui.mode === 'satellite' || app.ui.mode === 'map';
  const sw = stage.clientWidth || 4, sh = stage.clientHeight || 3;
  view.updateCamera(g, app.ui.mode, cdef, dt, {
    aspect: sw / sh,
    px: app.ui.reticle.x / 320,
    py: app.ui.reticle.y / (app.ui.Hlog || 200),
    hLog: app.ui.Hlog || 200,
    inset: app.ui.targetInset,
    zoom: app.ui.zoom || 1,
  });
  if (app.ui.mode !== 'map') view.render();
  hud.draw(g, view, app.ui);
  audio.update(g, dt);

  if (g.state !== 'flying' && !app.debriefShown && app.endAt != null && now >= app.endAt) {
    showDebrief();
  }
}

boot().catch(err => {
  console.error(err);
  const lt = $('load-text'); if (lt) { lt.textContent = 'ERROR: ' + err.message; lt.style.color = '#ff5555'; }
});
