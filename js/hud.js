// 320x200 2D overlay: original cockpit art, live MFD pages, HUD symbology, tactical map.
import { WEAPON_DEFS, AIRCRAFT, KN, DEG } from './config.js';

const G = '#3dff7a', G2 = '#1fa04a', AMBER = '#ffcc33', RED = '#ff5555', WHITE = '#ffffff', CYAN = '#8fe8ff', DIM = '#6b8f7b';
const FONT = '6px "Courier New",Courier,monospace';
const FONTB = 'bold 6px "Courier New",Courier,monospace';
const FONT7 = '7px "Courier New",Courier,monospace';
const FONTB8 = 'bold 8px "Courier New",Courier,monospace';

function pad(n, w) { let s = String(Math.round(n)); while (s.length < w) s = '0' + s; return s; }
function fmtDist(ft) { const m = ft * 0.3048; return m >= 1000 ? (m / 1000).toFixed(1) + 'KM' : Math.round(m) + 'M'; }
function bar(v, n) { let s = ''; const k = Math.round(Math.max(0, Math.min(1, v)) * n); for (let i = 0; i < n; i++) s += i < k ? '#' : '-'; return s; }
function cut(s, n) { return s.length > n ? s.slice(0, n) : s; }
function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.cockpitImgs = {};
    this.cockpitDefs = {};
    this.mapImgs = {};
    this._tmp = {};
    this.H = 200;      // logical HUD height: 200 in landscape, taller in portrait / tall mode
    this.tall = false; // tall mode replaces the cockpit art with a full-screen HUD + big bottom panel
    this.kx = 1; this.ky = 1; // logical -> device pixel scale of the backing canvas
  }

  setCockpit(key, img, def) { this.cockpitImgs[key] = img; this.cockpitDefs[key] = def; }
  setMap(id, img) { this.mapImgs[id] = img; }
  setLayout(H, tall, cw, ch) {
    this.H = H || 200; this.tall = !!tall;
    // the canvas backing store is rendered at device resolution: scale the logical 320xH space up
    this.kx = cw ? cw / 320 : 1;
    this.ky = ch ? ch / this.H : 1;
  }

  text(str, x, y, color = G, align = 'left', font = FONT, shadow = true) {
    const ctx = this.ctx;
    ctx.font = font; ctx.textAlign = align; ctx.textBaseline = 'top';
    if (shadow) { ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillText(str, x + 1, y + 1); }
    ctx.fillStyle = color; ctx.fillText(str, x, y);
  }
  textOut(str, x, y, color = G, align = 'left', font = FONT) {
    const ctx = this.ctx;
    ctx.font = font; ctx.textAlign = align; ctx.textBaseline = 'top';
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineJoin = 'round';
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color; ctx.fillText(str, x, y);
  }

  // ============================================================ main draw
  draw(game, view, ui) {
    const ctx = this.ctx, ac = game.ac, p = game.player;
    ctx.setTransform(this.kx, 0, 0, this.ky, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, 320, this.H);

    if (ui.mode === 'map') {
      this._drawTacticalMap(game, ui);
      this._drawHitFlash(game);
      return;
    }

    if (this.tall) {
      // ---- tall / portrait layout: full-height world with a large HUD and a bottom instrument panel
      if (ui.mode !== 'satellite') this._drawReticle(game, ui);
      this._drawObjectiveMarkers(game, view, ui);
      this._drawTargetBox(game, view, ui);
      this._drawHeadingTape(game, ui);
      this._drawWarnings(game, ui);
      this._drawMessages(game, this.H - (ui.panelH || 124) - 2);
      this._drawTallPanel(game, ui);
      this._drawHitFlash(game);
      return;
    }

    const cdef = ui.cockpitDef || this.cockpitDefs[ac.cockpit];
    const showCockpit = ui.mode === 'cockpit' && !ui.cockpitHidden && ui.cockpitImg;
    if (showCockpit && cdef) {
      ctx.drawImage(ui.cockpitImg, 0, 0);
      cdef.mfds.forEach((r, i) => {
        ctx.fillStyle = '#010603';
        ctx.fillRect(r[0], r[1], r[2], r[3]);
        this._drawMfd(game, i, r, ui);
      });
    }

    if (ui.mode !== 'satellite') this._drawReticle(game, ui);
    this._drawObjectiveMarkers(game, view, ui);
    this._drawTargetBox(game, view, ui);
    this._drawHeadingTape(game, ui);
    this._drawReadouts(game, ui, showCockpit);
    this._drawWarnings(game, ui);
    let msgBottom = 183;
    if (ui.mode === 'cockpit' && !ui.cockpitHidden && cdef) msgBottom = cdef.skybox[3] - 1;
    this._drawMessages(game, msgBottom);
    this._drawHitFlash(game);
  }

  // ============================================================ reticle
  _drawReticle(game, ui) {
    const ctx = this.ctx, r = ui.reticle;
    const c = G;
    const sc = this.tall ? 1.3 : 1;
    ctx.save(); ctx.translate(r.x, r.y); ctx.scale(sc, sc); ctx.translate(-r.x, -r.y);
    ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3;
    const segs = [[-9, 0, -3, 0], [3, 0, 9, 0], [0, -6, 0, -2], [0, 2, 0, 6]];
    for (const [ax, ay, bx, by] of segs) { ctx.beginPath(); ctx.moveTo(r.x + ax, r.y + ay); ctx.lineTo(r.x + bx, r.y + by); ctx.stroke(); }
    ctx.strokeStyle = c; ctx.lineWidth = 1;
    for (const [ax, ay, bx, by] of segs) { ctx.beginPath(); ctx.moveTo(r.x + ax, r.y + ay); ctx.lineTo(r.x + bx, r.y + by); ctx.stroke(); }
    ctx.fillStyle = c; ctx.fillRect(r.x - 1, r.y - 1, 2, 2);
    // acquisition brackets
    const w = ui.targetLocked ? 13 : 8;
    ctx.strokeStyle = ui.targetLocked ? RED : G2;
    ctx.beginPath();
    ctx.moveTo(r.x - w, r.y - w + 3); ctx.lineTo(r.x - w, r.y - w); ctx.lineTo(r.x - w + 3, r.y - w);
    ctx.moveTo(r.x + w, r.y - w + 3); ctx.lineTo(r.x + w, r.y - w); ctx.lineTo(r.x + w - 3, r.y - w);
    ctx.moveTo(r.x - w, r.y + w - 3); ctx.lineTo(r.x - w, r.y + w); ctx.lineTo(r.x - w + 3, r.y + w);
    ctx.moveTo(r.x + w, r.y + w - 3); ctx.lineTo(r.x + w, r.y + w); ctx.lineTo(r.x + w - 3, r.y + w);
    ctx.stroke();
    ctx.restore();
  }

  // ============================================================ target box & objective markers
  _drawTargetBox(game, view, ui) {
    const ctx = this.ctx, p = game.player;
    const t = game.targetId != null ? game.getUnit(game.targetId) : null;
    const rect = ui.viewRect;
    const cx = ui.reticle.x, cy = ui.reticle.y;
    const tf = this.tall ? FONTB8 : FONT, tlh = this.tall ? 9 : 7, tbox = this.tall ? 18 : 14;
    const mark = (x, y, dist, label, color, name, offscreen, half) => {
      half = Math.max(this.tall ? 5 : 4, Math.min(32, half || 6));
      ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3;
      this._brackets(x, y, half); ctx.stroke();
      ctx.strokeStyle = color; ctx.lineWidth = 1; this._brackets(x, y, half); ctx.stroke();
      ctx.fillStyle = color; ctx.fillRect(x - 1, y - 1, 2, 2);
      if (label) {
        const ty = y - half - tbox > rect.y + 10 ? y - half - tbox : Math.min(y + half + 4, rect.y + rect.h - tbox - 2);
        this.text(name, x, ty, color, 'center', tf);
        this.text(label, x, ty + tlh, color, 'center', tf);
      }
      void offscreen;
    };
    const arrowTo = (sx, sy, color, label, behind, ldy = 0) => {
      // direction on screen relative to reticle
      let dx = sx - cx, dy = sy - cy;
      if (behind) { dx = -dx; dy = -dy; }
      let ang = Math.atan2(dy, dx);
      // clamp inside an ellipse inside the view rect around the reticle
      const rx = Math.min(rect.w * .42, 70), ry = rect.h * .36;
      const ax = cx + Math.cos(ang) * rx, ay = cy + Math.sin(ang) * ry;
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang);
      ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-5, -5); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, -4); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill();
      ctx.restore();
      if (label) this.text(label, Math.max(rect.x + 2, Math.min(rect.x + rect.w - 2, ax)), Math.max(rect.y + 12, ay + (this.tall ? 8 : 6) + ldy), color, 'center', this.tall ? FONTB8 : FONT);
    };

    if (t && t.alive) {
      const c = game.unitCentre(t);
      const o = view.project(c.x, c.y, c.z, this._tmp);
      const dist = Math.hypot(c.x - p.x, c.y - (p.y + 3), c.z - p.z);
      const inside = o.front && o.x > rect.x + 2 && o.x < rect.x + rect.w - 2 && o.y > rect.y + 2 && o.y < rect.y + rect.h - 2;
      const half = Math.max(4, Math.min(32, t.radius / Math.max(60, dist) * 148 * .95));
      if (inside) {
        mark(o.x, o.y, dist, fmtDist(dist), AMBER, cut(t.name, 16), false, half);
        // health bar
        const bw = Math.max(18, half * 2), bx = o.x - bw / 2, by = o.y + half + 2;
        if (by < rect.y + rect.h - 4) {
          ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(bx, by, bw, 3);
          ctx.fillStyle = t.hp / t.maxHp > .5 ? G : AMBER; ctx.fillRect(bx, by, bw * Math.max(0, t.hp / t.maxHp), 3);
        }
      } else {
        arrowTo(o.x, o.y, AMBER, cut(t.name, 12) + ' ' + fmtDist(dist), !o.front);
      }
    }
    // objective markers (pickup / extract / highlighted waypoints like the original 2D symbol pass)
    for (const o of game.objectives) {
      let wx, wz, label, col = AMBER;
      if (o.type === 'pickup' && !o.done && game.pickupPoint) { wx = game.pickupPoint.x; wz = game.pickupPoint.z; label = 'PICKUP '; }
      else if (o.type === 'extract' && !o.done && p.carry) { wx = game.basePoint.x; wz = game.basePoint.z; label = 'BASE '; }
      else continue;
      const gy = game.theatre.height(wx, wz);
      const pr = view.project(wx, gy + 12, wz, this._tmp);
      const dist = Math.hypot(wx - p.x, wz - p.z);
      const inside = pr.front && pr.x > rect.x + 4 && pr.x < rect.x + rect.w - 4 && pr.y > rect.y + 4 && pr.y < rect.y + rect.h - 4;
      if (inside) {
        ctx.save(); ctx.translate(pr.x, pr.y); ctx.rotate(Math.PI / 4);
        ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(-5, -5, 10, 10);
        ctx.fillStyle = col; ctx.fillRect(-4, -4, 8, 8); ctx.restore();
        this.text(label + fmtDist(dist), pr.x, Math.min(rect.y + rect.h - 16, pr.y + 9), col, 'center', tf);
      } else {
        arrowTo(pr.x, pr.y, col, label + fmtDist(dist), !pr.front, this.tall ? 13 : 10);
      }
    }
  }
  _brackets(x, y, h) {
    const ctx = this.ctx; ctx.beginPath();
    const l = Math.min(6, h * .6);
    ctx.moveTo(x - h, y - h + l); ctx.lineTo(x - h, y - h); ctx.lineTo(x - h + l, y - h);
    ctx.moveTo(x + h, y - h + l); ctx.lineTo(x + h, y - h); ctx.lineTo(x + h - l, y - h);
    ctx.moveTo(x - h, y + h - l); ctx.lineTo(x - h, y + h); ctx.lineTo(x - h + l, y + h);
    ctx.moveTo(x + h, y + h - l); ctx.lineTo(x + h, y + h); ctx.lineTo(x + h - l, y + h);
    ctx.stroke();
  }

  _drawObjectiveMarkers() { /* handled inside _drawTargetBox */ }

  // ============================================================ heading tape
  _drawHeadingTape(game, ui) {
    if (ui.mode === 'satellite') return;
    const ctx = this.ctx, p = game.player;
    let hdg = (p.heading / DEG) % 360; if (hdg < 0) hdg += 360;
    const x0 = 160, halfW = 36, halfA = 48;
    const y0 = 2;
    if (this.tall) { ctx.save(); ctx.translate(160, 5); ctx.scale(1.3, 1.3); ctx.translate(-160, 0); }
    ctx.fillStyle = 'rgba(0,10,4,.45)'; ctx.fillRect(x0 - halfW - 4, y0 - 1, halfW * 2 + 8, 15);
    ctx.strokeStyle = G2; ctx.lineWidth = 1;
    for (let d = 0; d < 360; d += 10) {
      const diff = ((d - hdg + 540) % 360) - 180;
      if (Math.abs(diff) > halfA) continue;
      const x = Math.round(x0 + diff / halfA * halfW) + .5;
      const major = d % 30 === 0;
      ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + (major ? 5 : 3)); ctx.stroke();
      if (major) {
        const lab = d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : d === 270 ? 'W' : pad(d, 3);
        this.text(lab, x, y0 + 6, d % 90 === 0 ? CYAN : G, 'center', FONT, false);
      }
    }
    ctx.fillStyle = AMBER;
    ctx.beginPath(); ctx.moveTo(x0, y0 + 1); ctx.lineTo(x0 - 3, y0 - 2 + 1); ctx.lineTo(x0 + 3, y0 - 2 + 1); ctx.closePath(); ctx.fill();
    this.text(pad(hdg, 3), x0, y0 + 13, AMBER, 'center', FONTB);
    if (this.tall) ctx.restore();
  }

  // ============================================================ readouts
  _drawReadouts(game, ui, showCockpit) {
    const p = game.player, ac = game.ac;
    const kn = Math.hypot(p.vx, p.vz) / KN;
    const alt = Math.round(p.y);
    const agl = Math.round(Math.max(0, p.agl));
    if (ui.mode === 'satellite') return;
    if (this.tall) return; // tall mode paints its readouts in the bottom panel
    // top corners (over the sky window)
    this.text('SPD ' + pad(kn, 3) + 'KT', 3, 2, G);
    this.text('ALT ' + pad(alt, 4) + 'FT', 317, 2, G, 'right');
    this.text('AGL ' + pad(agl, 4), 317, 9, DIM, 'right');
    if (ui.mode !== 'cockpit' || ui.cockpitHidden) {
      // full HUD: weapon block bottom-left, secondary info bottom-right
      const w = p.weapons[p.sel], def = WEAPON_DEFS[w.id];
      const y = 200 - 14;
      ctxBg(this.ctx, 2, y, 96, 12);
      this.text('>' + def.short + ' ' + pad(w.ammo, 4), 4, y + 1, w.ammo > 0 ? AMBER : RED, 'left', FONTB);
      let extra = '';
      p.weapons.forEach((ww, i) => { if (i !== p.sel && ww.ammo > 0) extra += WEAPON_DEFS[ww.id].short + ' ' + ww.ammo + ' '; });
      if (extra) this.text(cut(extra, 20), 4, y + 7, G, 'left', FONT);
      ctxBg(this.ctx, 218, y, 100, 12);
      this.text('CH ' + pad(p.chaff, 2) + ' FL ' + pad(p.flares, 2) + ' THR ' + pad(p.throttle * 100, 3) + '%', 316, y + 1, G, 'right', FONT);
      this.text('HP ' + pad(p.health, 3) + '  ' + (p.mode === 'plane' ? 'AIRPLANE' : 'HELI'), 316, y + 7, p.health / p.maxHealth < .3 ? RED : G, 'right', FONT);
    }
  }

  // ============================================================ MFD pages
  _drawMfd(game, i, r, ui, forceMode) {
    const ctx = this.ctx, p = game.player, ac = game.ac;
    const [x, y, w, h] = r;
    const mode = forceMode || game.mfdMode(i);
    if (mode === 'CAM') {
      // live zoomed target camera (rendered by WebGL into this rectangle); only the bezel/text are drawn here
      this._drawCamMfd(game, x, y, w, h, ui);
      ctx.strokeStyle = '#0c3a1c'; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
      return;
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = '#010803'; ctx.fillRect(x, y, w, h);
    // title
    ctx.fillStyle = '#0a2a16'; ctx.fillRect(x, y, w, 8);
    this.text('<' + mode + '>', x + w / 2, y + 1, G, 'center', FONTB, false);
    const cy = y + 10;
    if (mode === 'OBJ') {
      this._drawObjMfd(game, x, y, w, h);
    } else if (mode === 'WPN') {
      let row = 0;
      const lines = [];
      p.weapons.forEach((ww, k) => {
        const d = WEAPON_DEFS[ww.id];
        const sel = k === p.sel;
        lines.push([(sel ? '>' : ' ') + d.short + '  ' + (ww.ammo > 0 ? pad(ww.ammo, 4) : 'EMPTY'), sel ? AMBER : (ww.ammo > 0 ? G : G2), sel]);
      });
      lines.push(['CH ' + pad(p.chaff, 2) + ' FL ' + pad(p.flares, 2), G]);
      lines.push(['RDRJ ' + (p.radarJam ? 'ON ' : 'OFF') + ' IRJ ' + (p.irJam ? 'ON' : 'OFF'), (p.radarJam || p.irJam) ? CYAN : G2]);
      for (const [s, col, sel] of lines) {
        if (row > 6) break;
        this.text(s, x + 2, cy + row * 7, col, 'left', sel ? FONTB : FONT, false);
        row++;
      }
      const wd = WEAPON_DEFS[p.weapons[p.sel].id];
      if (cy + row * 7 <= y + h - 6) this.text(cut(wd.name, 22), x + w / 2, y + h - 6, AMBER, 'center', FONT, false);
    } else if (mode === 'TGT') {
      const t = game.targetId != null ? game.getUnit(game.targetId) : null;
      if (t && t.alive) {
        const c = game.unitCentre(t);
        const d = Math.hypot(c.x - p.x, c.y - (p.y + 3), c.z - p.z);
        const brg = (Math.atan2(c.x - p.x, c.z - p.z) / DEG + 360) % 360;
        this.text(cut(t.name, 22), x + 2, cy, AMBER, 'left', FONTB, false);
        this.text((t.side === 'enemy' ? t.def.threat || t.cat.toUpperCase() : 'FRIENDLY') + ' ' + fmtDist(d), x + 2, cy + 7, G, 'left', FONT, false);
        this.text('BRG ' + pad(brg, 3) + ' HP ' + Math.max(0, Math.round(100 * t.hp / t.maxHp)) + '%', x + 2, cy + 14, G, 'left', FONT, false);
        this.text('[' + bar(t.hp / t.maxHp, 16) + ']', x + 2, cy + 21, t.hp / t.maxHp > .4 ? G : RED, 'left', FONT, false);
        this.text('KILL +' + (t.def.score || 0), x + 2, cy + 28, G2, 'left', FONT, false);
      } else {
        this.text('NO TARGET', x + w / 2, cy + 8, G2, 'center', FONT, false);
        this.text('ENTER: NEXT', x + w / 2, cy + 17, G2, 'center', FONT, false);
        this.text("'   : AIMED", x + w / 2, cy + 24, G2, 'center', FONT, false);
      }
      const t2 = game.threats;
      let ly = y + h - 14;
      if (t2.air.length) { this.text('AIR: ' + cut(t2.air[0].name, 14), x + 2, ly, RED, 'left', FONT, false); ly += 7; }
      if (t2.samsNear) this.text('SAM NEAR: ' + t2.samsNear, x + 2, ly, AMBER, 'left', FONT, false);
    } else if (mode === 'MAP') {
      this._drawMiniMap(game, x, y + 8, w, h - 8, ui);
    } else if (mode === 'SYS') {
      const hp = p.health / p.maxHealth;
      const lines = [
        ['AIRFRAME ' + Math.round(hp * 100) + '%', hp > .5 ? G : hp > .25 ? AMBER : RED],
        ['[' + bar(hp, 16) + ']', hp > .5 ? G : hp > .25 ? AMBER : RED],
        ['THR ' + pad(p.throttle * 100, 3) + '%  ' + (p.onGround ? 'GROUND' : p.mode === 'plane' ? 'AIRPLANE' : 'HELI'), G],
        ['SPD ' + pad(Math.hypot(p.vx, p.vz) / KN, 3) + 'KT ALT ' + pad(p.y, 4), G],
        ['AGL ' + pad(Math.max(0, p.agl), 4) + '  MFD' + (i + 1), G2],
        ['CH ' + pad(p.chaff, 2) + ' FL ' + pad(p.flares, 2) + '  GEAR ' + (p.gearDown ? 'DN' : 'UP'), G2],
        ['RDRJ ' + (p.radarJam ? 'ON' : 'OFF') + ' IRJ ' + (p.irJam ? 'ON' : 'OFF'), p.radarJam || p.irJam ? CYAN : G2],
      ];
      let row = 0;
      for (const [s, col] of lines) {
        if (row > 6) break;
        this.text(s, x + 2, cy + row * 7, col, 'left', FONT, false);
        row++;
      }
    }
    ctx.restore();
    // thin frame ticks like an MFD bezel
    ctx.strokeStyle = '#0c3a1c'; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
  }

  _drawMiniMap(game, x, y, w, h, ui) {
    const ctx = this.ctx, p = game.player, th = game.theatre;
    const range = ui.radarRange || 6000;
    const img = this.mapImgs[th.id];
    if (img) {
      const M = 512;
      const cx = (p.x - th.xmin) / th.spanX * M, cy = (th.zmax - p.z) / th.spanZ * M;
      const half = range / th.spanX * M;
      // clip the source rectangle to the image so drawImage stays correctly scaled near map edges
      let sx0 = cx - half, sy0 = cy - half, sw = half * 2, sh = half * 2;
      let dx = x, dy = y, dw = w, dh = h;
      if (sx0 < 0) { const k = -sx0 / sw; dx += dw * k; dw *= 1 - k; sw *= 1 - k; sx0 = 0; }
      if (sy0 < 0) { const k = -sy0 / sh; dy += dh * k; dh *= 1 - k; sh *= 1 - k; sy0 = 0; }
      if (sx0 + sw > M) { const k = (sx0 + sw - M) / sw; dw *= 1 - k; sw *= 1 - k; }
      if (sy0 + sh > M) { const k = (sy0 + sh - M) / sh; dh *= 1 - k; sh *= 1 - k; }
      ctx.save(); ctx.globalAlpha = .85;
      if (sw > 0 && sh > 0) ctx.drawImage(img, sx0, sy0, sw, sh, dx, dy, dw, dh);
      ctx.restore();
      ctx.fillStyle = 'rgba(0,12,6,.35)'; ctx.fillRect(x, y, w, h);
    }
    const px = x + w / 2, py = y + h / 2;
    const sx = (w / 2) / range, sz = (h / 2) / range;
    // grid rings
    ctx.strokeStyle = 'rgba(61,255,122,.25)'; ctx.lineWidth = 1;
    ctx.strokeRect(x + w * .25 + .5, y + h * .25 + .5, w * .5, h * .5);
    for (const u of game.units) {
      if (!u.alive || u.cat === 'deco') continue;
      const dx = (u.x - p.x) * sx, dz = (p.z - u.z) * sz;
      if (Math.abs(dx) > w / 2 || Math.abs(dz) > h / 2) continue;
      const ux = px + dx, uz = py + dz;
      if (u.side === 'enemy') {
        ctx.fillStyle = u.id === game.targetId ? WHITE : RED;
        ctx.fillRect(Math.round(ux) - 1, Math.round(uz) - 1, 3, 3);
        if (u.air) { ctx.fillRect(Math.round(ux) - 2, Math.round(uz) - 3, 1, 1); ctx.fillRect(Math.round(ux) + 2, Math.round(uz) - 3, 1, 1); }
      } else if (u.side === 'friendly') {
        ctx.fillStyle = G; ctx.fillRect(Math.round(ux) - 1, Math.round(uz) - 1, 2, 2);
      }
    }
    // objectives
    for (const o of game.objectives) {
      let wx = null, wz = null, col = AMBER;
      if (o.type === 'pickup' && !o.done && game.pickupPoint) { wx = game.pickupPoint.x; wz = game.pickupPoint.z; }
      else if (o.type === 'extract' && !o.done && p.carry) { wx = game.basePoint.x; wz = game.basePoint.z; }
      if (wx == null) continue;
      const dx = (wx - p.x) * sx, dz = (p.z - wz) * sz;
      const k = Math.max(Math.abs(dx) / (w / 2 - 4), Math.abs(dz) / (h / 2 - 4), 1);
      const ux = px + dx / k, uz = py + dz / k;
      ctx.save(); ctx.translate(Math.round(ux), Math.round(uz)); ctx.rotate(Math.PI / 4); ctx.fillStyle = col; ctx.fillRect(-2, -2, 4, 4); ctx.restore();
    }
    // player arrow
    const hdg = p.heading;
    ctx.save(); ctx.translate(px, py); ctx.rotate(hdg);
    ctx.fillStyle = WHITE; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(3, 3); ctx.lineTo(0, 1.5); ctx.lineTo(-3, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    this.text((range / 1000) + 'K', x + 2, y + h - 7, G, 'left', FONT, false);
    this.text('N^', x + w - 2, y + 1, G, 'right', FONT, false);
  }

  // ============================================================ CAM page: zoomed target camera
  _drawCamMfd(game, x, y, w, h, ui) {
    const ctx = this.ctx;
    const t = game.targetId != null ? game.getUnit(game.targetId) : null;
    const alive = !!(t && t.alive);
    if (alive) ctx.clearRect(x, y, w, h); // let the WebGL camera view underneath show through
    else { ctx.fillStyle = '#010803'; ctx.fillRect(x, y, w, h); }
    ctx.fillStyle = '#0a2a16'; ctx.fillRect(x, y, w, 8);
    this.text('<CAM>', x + w / 2, y + 1, G, 'center', FONTB, false);
    const ix = x + w * (1 / 80), iy = y + h * (9 / 57), iw = w * (78 / 80), ih = h * (47 / 57);
    if (!alive) {
      this.text('NO TARGET', x + w / 2, iy + ih * 0.34, G2, 'center', FONT, false);
      this.text("ENTER / '", x + w / 2, iy + ih * 0.34 + 9, G2, 'center', FONT, false);
      return;
    }
    const p = game.player, c = game.unitCentre(t);
    const dist = Math.hypot(c.x - p.x, c.y - (p.y + 3), c.z - p.z);
    // centre crosshair
    const cx = ix + iw / 2, cy = iy + ih / 2;
    const segs = [[-6, 0, -2, 0], [2, 0, 6, 0], [0, -5, 0, -2], [0, 2, 0, 5]];
    ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 2.4;
    for (const [ax, ay, bx, by] of segs) { ctx.beginPath(); ctx.moveTo(cx + ax, cy + ay); ctx.lineTo(cx + bx, cy + by); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(61,255,122,.95)'; ctx.lineWidth = 1;
    for (const [ax, ay, bx, by] of segs) { ctx.beginPath(); ctx.moveTo(cx + ax, cy + ay); ctx.lineTo(cx + bx, cy + by); ctx.stroke(); }
    ctx.fillStyle = G; ctx.fillRect(cx - .5, cy - .5, 1.5, 1.5);
    // bottom caption strip: target name + range
    ctx.fillStyle = 'rgba(0,10,4,.62)'; ctx.fillRect(ix, iy + ih - 8, iw, 8);
    this.text(cut(cut(t.name, 13) + ' ' + fmtDist(dist), 21), ix + iw / 2, iy + ih - 7, AMBER, 'center', FONT, false);
    // amber corner ticks
    ctx.strokeStyle = 'rgba(255,204,51,.9)'; ctx.lineWidth = 1;
    const k = 4;
    ctx.beginPath();
    ctx.moveTo(ix + k + .5, iy + .5); ctx.lineTo(ix + .5, iy + .5); ctx.lineTo(ix + .5, iy + k + .5);
    ctx.moveTo(ix + iw - k - .5, iy + .5); ctx.lineTo(ix + iw - .5, iy + .5); ctx.lineTo(ix + iw - .5, iy + k + .5);
    ctx.moveTo(ix + k + .5, iy + ih - .5); ctx.lineTo(ix + .5, iy + ih - .5); ctx.lineTo(ix + .5, iy + ih - k - .5);
    ctx.moveTo(ix + iw - k - .5, iy + ih - .5); ctx.lineTo(ix + iw - .5, iy + ih - .5); ctx.lineTo(ix + iw - .5, iy + ih - k - .5);
    ctx.stroke();
  }

  // ============================================================ OBJ page: mission objectives
  _drawObjMfd(game, x, y, w, h) {
    const SHORT = { drill: 'BLANCOS', sam: 'SAM', radar: 'RADAR', aaa: 'AAA', armor: 'BLINDADOS', palace: 'BUNKER', mig: 'MIG-27', helo: 'HELO' };
    const short = (o) => o.type === 'pickup' ? 'PILOTO' : o.type === 'extract' ? 'BASE' : o.type === 'protect' ? 'CONVOY' : (SHORT[o.tag] || cut(o.label, 10));
    let row = 0;
    const cy = y + 10;
    for (const o of game.objectives) {
      let txt, col;
      const ok = !!o.done;
      if (o.type === 'destroy') txt = (ok ? '[x] ' : '[ ] ') + short(o) + ' ' + (o.total - o.alive) + '/' + o.total;
      else if (o.type === 'protect') txt = (ok ? '[x] ' : '[ ] ') + 'CONVOY ' + o.alive + '/' + o.total;
      else txt = (ok ? '[x] ' : '[ ] ') + short(o);
      if (ok) col = o.primary ? G : G2;
      else col = o.primary ? AMBER : '#4f8a68';
      this.text(cut(txt, 21), x + 2, cy + row * 7, col, 'left', FONT, false);
      row++;
      if (row >= 6) break;
    }
    const t = game.time;
    this.text('SCORE ' + (game.stats.noScore ? '---' : game.stats.score) + '  ' + Math.floor(t / 60) + ':' + pad(t % 60, 2), x + 2, y + h - 7, AMBER, 'left', FONT, false);
  }

  // ============================================================ MFD screen rectangles for the current layout
  mfdLayout(ac, ui) {
    const n = ac.mfds.length, out = [];
    if (this.tall) {
      const H = this.H, ph = ui.panelH || 124, y0 = H - ph;
      if (n >= 3) {
        const s = 1.25, mw = 80 * s, mh = 57 * s, gap = 5, x0 = (320 - (3 * mw + 2 * gap)) / 2, y = y0 + ph - mh - 3;
        for (let i = 0; i < 3; i++) out.push({ idx: i, x: x0 + i * (mw + gap), y, w: mw, h: mh });
      } else if (n === 2) {
        const s = 1.55, mw = 80 * s, mh = 57 * s, gap = 8, x0 = (320 - (2 * mw + gap)) / 2, y = y0 + ph - mh - 3;
        for (let i = 0; i < 2; i++) out.push({ idx: i, x: x0 + i * (mw + gap), y, w: mw, h: mh });
      } else {
        const s = 1.55, mw = 80 * s, mh = 57 * s, y = y0 + ph - mh - 3;
        out.push({ idx: 0, x: (320 - mw) / 2, y, w: mw, h: mh });
      }
      return out;
    }
    const cdef = ui.cockpitDef;
    if (ui.mode === 'cockpit' && !ui.cockpitHidden && cdef) {
      cdef.mfds.forEach((r, i) => out.push({ idx: i, x: r[0], y: r[1], w: r[2], h: r[3] }));
    }
    return out;
  }

  // ============================================================ warnings
  _drawWarnings(game, ui) {
    const ctx = this.ctx, p = game.player, t = game.threats;
    const blink = Math.floor(game.time * 5) % 2 === 0;
    let y = this.tall ? 46 : 26;
    const dy = this.tall ? 14 : 11;
    if (t.missiles.length) {
      const m = t.missiles[0];
      this._banner('!! MISSILE INBOUND — ' + m.name + '  ' + fmtDist(Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z)) + ' !!', 160, y, blink ? RED : '#ffaaaa', ctx);
      y += dy;
    } else if (t.locking.length) {
      const l = t.locking[0];
      this._banner('RADAR LOCK — ' + l.name + '  ' + l.t.toFixed(1) + 's', 160, y, blink ? AMBER : '#ffe9a0', ctx);
      y += dy;
    } else if (t.air.length) {
      this._banner('AIR THREAT: ' + t.air[0].name, 160, y, AMBER, ctx);
      y += dy;
    }
    if (ui.mode !== 'satellite' && !p.onGround && p.agl < 55 && p.vy < -8) {
      if (blink) this._banner('PULL UP — LOW ALTITUDE', 160, y, RED, ctx);
    }
    const yCrit = this.tall ? this.H - (ui.panelH || 124) - 12 : 186;
    if (p.health / p.maxHealth < .3 && blink) this._banner('HULL CRITICAL — ' + Math.round(p.health) + ' HP', 160, yCrit, RED, ctx);
  }
  _banner(s, x, y, color, ctx) {
    const sc = this.tall ? 1.3 : 1;
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc); ctx.translate(-x, -y);
    ctx.font = FONTB; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const w = ctx.measureText(s).width + 8;
    ctx.fillStyle = 'rgba(20,0,0,.6)'; ctx.fillRect(x - w / 2, y - 1, w, 9);
    ctx.fillStyle = color; ctx.fillText(s, x, y);
    ctx.restore();
  }

  // ============================================================ messages
  _drawMessages(game, bottom = 197) {
    const ctx = this.ctx;
    const msgs = game.messages.slice(-3);
    const lh = this.tall ? 10 : 8, bh = this.tall ? 11 : 9;
    let y = bottom - msgs.length * lh + 1;
    for (const m of msgs) {
      const rem = m.ttl - m.age;
      const a = Math.max(0, Math.min(1, rem / 1.2));
      const col = m.cls === 'alarm' ? (Math.floor(game.time * 6) % 2 ? '#ff8888' : RED) : m.cls === 'warn' ? AMBER : m.cls === 'good' ? G : CYAN;
      ctx.globalAlpha = a;
      let f = this.tall ? FONTB8 : FONT;
      ctx.font = f; let tw = ctx.measureText(m.text).width;
      if (this.tall && tw > 306) { f = FONT7; ctx.font = f; tw = ctx.measureText(m.text).width; }
      if (tw > 306) { f = FONT; ctx.font = f; tw = ctx.measureText(m.text).width; }
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      const w = Math.min(316, tw + 8);
      ctx.fillStyle = 'rgba(0,0,10,.62)'; ctx.fillRect(160 - w / 2, y - 1, w, bh);
      ctx.fillStyle = col; ctx.fillText(m.text, 160, y);
      ctx.globalAlpha = 1;
      y += lh;
    }
  }

  _drawHitFlash(game) {
    const p = game.player;
    if (p.hitFlash <= 0) return;
    const ctx = this.ctx;
    const a = Math.min(0.45, p.hitFlash * 0.45);
    ctx.fillStyle = `rgba(255,30,30,${a})`;
    ctx.fillRect(0, 0, 320, this.H);
  }

  // ============================================================ tall / portrait bottom instrument panel
  _drawTallPanel(game, ui) {
    const ctx = this.ctx, p = game.player, ac = game.ac, H = this.H;
    const ph = ui.panelH || 124, y0 = H - ph;
    ctx.fillStyle = '#02070d'; ctx.fillRect(0, y0, 320, ph);
    ctx.fillStyle = '#2a5d8a'; ctx.fillRect(0, y0, 320, 1);
    ctx.fillStyle = '#0c2a44'; ctx.fillRect(0, y0 + 1, 320, 1);
    const kn = Math.hypot(p.vx, p.vz) / KN;
    const hdg = (p.heading / DEG + 360) % 360;
    const agl = Math.round(Math.max(0, p.agl));
    const hp = p.health / p.maxHealth;
    this.text('SPD ' + pad(kn, 3) + 'KT  ALT ' + pad(p.y, 4) + '  AGL ' + pad(agl, 4) + '  THR ' + pad(p.throttle * 100, 3) + '%  HP ' + pad(Math.max(0, p.health), 3), 5, y0 + 4, G, 'left', FONTB8, false);
    const w = p.weapons[p.sel], def = WEAPON_DEFS[w.id];
    let extra = '';
    p.weapons.forEach((ww, k) => { if (k !== p.sel) extra += WEAPON_DEFS[ww.id].short + ' ' + ww.ammo + ' '; });
    const l2 = '>' + def.short + ' ' + pad(w.ammo, 4) + '  ' + extra + ' CH ' + pad(p.chaff, 2) + ' FL ' + pad(p.flares, 2) + '  HDG ' + pad(hdg, 3);
    this.text(cut(l2, 56), 5, y0 + 15, w.ammo > 0 ? AMBER : RED, 'left', FONT7, false);
    // MFDs: the same live pages as in the cockpit, drawn scaled up
    for (const r of this.mfdLayout(ac, ui)) {
      const s = r.w / 80;
      ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
      ctx.translate(r.x, r.y); ctx.scale(s, s);
      this._drawMfd(game, r.idx, [0, 0, 80, 57], ui);
      ctx.restore();
    }
    // hull bar along the bottom edge
    ctx.fillStyle = '#0b1a2a'; ctx.fillRect(0, H - 3, 320, 3);
    ctx.fillStyle = hp > .5 ? '#2bd85a' : hp > .25 ? '#ffcc33' : '#ff4b4b';
    ctx.fillRect(0, H - 3, 320 * Math.max(0, Math.min(1, hp)), 3);
  }

  // ============================================================ tactical map (F3)
  _drawTacticalMap(game, ui) {
    const ctx = this.ctx, p = game.player, th = game.theatre;
    ctx.fillStyle = '#02060c'; ctx.fillRect(0, 0, 320, this.H);
    if (this.tall) { ctx.save(); ctx.translate(0, (this.H - 200) / 2); }
    const mx = 40, my = 0, mw = 200, mh = 200;
    const img = this.mapImgs[th.id];
    if (img) { ctx.drawImage(img, mx, my, mw, mh); }
    ctx.fillStyle = 'rgba(0,8,20,.25)'; ctx.fillRect(mx, my, mw, mh);
    const toPx = (x, z) => ({ x: mx + (x - th.xmin) / th.spanX * mw, y: my + (th.zmax - z) / th.spanZ * mh });
    // grid
    ctx.strokeStyle = 'rgba(120,220,255,.18)'; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(mx + mw * i / 4 + .5, my); ctx.lineTo(mx + mw * i / 4 + .5, my + mh); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(mx, my + mh * i / 4 + .5); ctx.lineTo(mx + mw, my + mh * i / 4 + .5); ctx.stroke();
    }
    ctx.strokeStyle = '#3a6a8a'; ctx.strokeRect(mx + .5, my + .5, mw - 1, mh - 1);
    // units
    for (const u of game.units) {
      if (!u.alive || u.cat === 'deco') continue;
      const q = toPx(u.x, u.z);
      if (u.side === 'enemy') {
        ctx.fillStyle = u.id === game.targetId ? WHITE : '#ff4b4b';
        if (u.air) { ctx.beginPath(); ctx.moveTo(q.x, q.y - 3); ctx.lineTo(q.x + 3, q.y + 2); ctx.lineTo(q.x - 3, q.y + 2); ctx.closePath(); ctx.fill(); }
        else ctx.fillRect(q.x - 2, q.y - 2, 4, 4);
        if (u.id === game.targetId) { ctx.strokeStyle = WHITE; ctx.strokeRect(q.x - 5.5, q.y - 5.5, 11, 11); }
      } else if (u.side === 'friendly') {
        ctx.fillStyle = G; ctx.beginPath(); ctx.arc(q.x, q.y, 2, 0, Math.PI * 2); ctx.fill();
      }
    }
    // objectives
    for (const o of game.objectives) {
      if (o.done) continue;
      if (o.type === 'pickup' && game.pickupPoint) {
        const q = toPx(game.pickupPoint.x, game.pickupPoint.z);
        ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(Math.PI / 4); ctx.fillStyle = AMBER; ctx.fillRect(-4, -4, 8, 8); ctx.restore();
        this.textOut('PILOT', q.x, q.y + 7, AMBER, 'center');
      }
    }
    if (p.carry) {
      const q = toPx(game.basePoint.x, game.basePoint.z);
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(Math.PI / 4); ctx.fillStyle = G; ctx.fillRect(-4, -4, 8, 8); ctx.restore();
      this.textOut('BASE', q.x, q.y + 7, G, 'center');
    }
    // player
    const pq = toPx(p.x, p.z);
    ctx.save(); ctx.translate(pq.x, pq.y);
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.stroke();
    ctx.rotate(p.heading);
    ctx.fillStyle = WHITE; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(0, 2.6); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    this.textOut('N', mx + mw - 8, 3, CYAN, 'center');

    // left panel
    ctx.fillStyle = 'rgba(2,10,20,.9)'; ctx.fillRect(0, 0, 40, 200);
    this.text('TACMAP', 20, 4, AMBER, 'center', FONTB);
    this.text(cut(th.theatre, 13), 20, 13, CYAN, 'center');
    this.text('F3', 20, 22, DIM, 'center');
    let ly = 36;
    this.text('OBJECTIVES', 3, ly, G, 'left', FONTB); ly += 9;
    for (const o of game.objectives) {
      if (o.type === 'destroy') {
        this.text(o.done ? '[x] DONE' : (o.primary ? '[' + o.alive + '/' + o.total + '] LEFT' : '[' + o.alive + '] OPTIONAL'), 3, ly, o.done ? G : o.primary ? AMBER : G2, 'left', FONT);
        ly += 8;
      } else if (o.type === 'protect') {
        this.text('[ ] CONVOY ' + o.alive + '/' + o.total, 3, ly, o.alive >= o.min ? G : RED, 'left', FONT); ly += 8;
      } else if (o.type === 'pickup') {
        this.text(o.done ? '[x] PILOT ON BOARD' : '[ ] PICKUP PILOT', 3, ly, o.done ? G : AMBER, 'left', FONT); ly += 8;
      } else if (o.type === 'extract') {
        this.text(o.done ? '[x] PILOT EXTRACTED' : '[ ] RETURN TO BASE', 3, ly, o.done ? G : (p.carry ? AMBER : G2), 'left', FONT); ly += 8;
      }
    }
    // right panel
    ctx.fillStyle = 'rgba(2,10,20,.9)'; ctx.fillRect(240, 0, 80, 200);
    this.text('TELEMETRY', 280, 4, AMBER, 'center', FONTB);
    const kn = Math.hypot(p.vx, p.vz) / KN;
    const hdg = (p.heading / DEG + 360) % 360;
    this.text('HDG ' + pad(hdg, 3), 244, 16, G);
    this.text('SPD ' + pad(kn, 3) + ' KT', 244, 24, G);
    this.text('ALT ' + pad(p.y, 4) + ' FT', 244, 32, G);
    this.text('AGL ' + pad(Math.max(0, p.agl), 4) + ' FT', 244, 40, G);
    this.text('THR ' + pad(p.throttle * 100, 3) + '%', 244, 48, G);
    this.text('TIME ' + Math.floor(game.time / 60) + ':' + pad(game.time % 60, 2), 244, 56, G);
    this.text('SCORE ' + game.stats.score, 244, 64, AMBER);
    this.text('LEGEND', 244, 80, G, 'left', FONTB);
    ctx.fillStyle = RED; ctx.fillRect(245, 92, 4, 4); this.text(' HOSTILE', 251, 91, G2);
    ctx.fillStyle = WHITE; ctx.beginPath(); ctx.moveTo(249, 99); ctx.lineTo(252, 104); ctx.lineTo(246, 104); ctx.closePath(); ctx.fill(); this.text(' AIR', 255, 99, G2);
    ctx.fillStyle = G; ctx.beginPath(); ctx.arc(247, 112, 2, 0, 7); ctx.fill(); this.text(' FRIENDLY', 251, 109, G2);
    ctx.save(); ctx.translate(247, 122); ctx.rotate(Math.PI / 4); ctx.fillStyle = AMBER; ctx.fillRect(-2.5, -2.5, 5, 5); ctx.restore(); this.text(' OBJECTIVE', 251, 119, G2);
    ctx.fillStyle = WHITE; ctx.beginPath(); ctx.moveTo(247, 128); ctx.lineTo(250, 135); ctx.lineTo(247, 133); ctx.lineTo(244, 135); ctx.closePath(); ctx.fill(); this.text(' YOU', 251, 129, G2);
    this.text('KEYS', 244, 146, G, 'left', FONTB);
    this.text('F3  MAP', 244, 156, DIM); this.text('ENTER TGT', 244, 164, DIM); this.text('SPACE FIRE', 244, 172, DIM); this.text('P PAUSE', 244, 180, DIM);
    if (this.tall) ctx.restore();
  }
}

function ctxBg(ctx, x, y, w, h) { ctx.fillStyle = 'rgba(0,8,4,.5)'; ctx.fillRect(x, y, w, h); }
