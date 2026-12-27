// WebGL world renderer (three.js): terrain, sky, units, player aircraft, effects, cameras.
import * as THREE from '../vendor/three.module.min.js';
import { createModel, mat } from './models.js';
import { AIRCRAFT } from './config.js';

const SKY = {
  guadalajara: { top: 0x2d6fd0, horizon: 0xd9d1bd, ground: 0x7a6a48 },
  gulf:   { top: 0x2a63c8, horizon: 0xd6c9ab, ground: 0x8a7a5a },
  asia:   { top: 0x2f6bc4, horizon: 0xc2cfd8, ground: 0x465a36 },
  europe: { top: 0x3a74c8, horizon: 0xc8d0d8, ground: 0x56633e },
};
// per-theatre camera/fog range: Guadalajara is real-world scale (72 km box) and its mountains are
// ~40 km from the city, so it uses a longer view range and haze instead of the default close fog.
const VIEWCFG = {
  default: { near: 2, far: 60000, fogNear: 4200, fogFar: 32000 },
  guadalajara: { near: 6, far: 190000, fogNear: 9000, fogFar: 200000 },
};
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _fwd = new THREE.Vector3(0, 0, -1);

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    // Detect software rasterizers (SwiftShader, llvmpipe...) with a throw-away context first so we
    // can pick cheap options (no MSAA, lighter terrain mesh) while still rendering at device resolution.
    let soft = false;
    try {
      const pc = document.createElement('canvas');
      const pgl = pc.getContext('webgl') || pc.getContext('experimental-webgl');
      if (pgl) {
        const ext = pgl.getExtension('WEBGL_debug_renderer_info');
        const name = ext ? String(pgl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(pgl.getParameter(pgl.RENDERER));
        soft = /swiftshader|llvmpipe|software|basic render/i.test(name);
        const lose = pgl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      }
    } catch (e) { /* ignore */ }
    this.soft = soft; this.software = soft;
    this.dprCap = 2;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !soft, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.dprCap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(66, 4 / 3, 2, 60000);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    // zoomed "sensor" camera that frames the selected target (picture-in-picture inset)
    this.targetCam = new THREE.PerspectiveCamera(8, 1.5, 2, 60000);
    this.targetActive = false;
    this.targetScissor = null;
    this.cssW = 1; this.cssH = 1;

    this.hemi = new THREE.HemisphereLight(0xd6e4ff, 0x6b5a40, 1.05);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d2, 2.3);
    this.scene.add(this.sun);
    this.sun.target.position.set(0, 0, 0);
    this.scene.add(this.sun.target);
    this.sunDir = new THREE.Vector3(-0.62, 0.58, 0.45).normalize();
    this.sun.position.copy(this.sunDir).multiplyScalar(1500);
    // soft blob shadow under the player aircraft (cheap and robust on every GPU)
    this.blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .28, depthWrite: false });
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(1, 20), this.blobMat);
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.renderOrder = 1;
    this.scene.add(this.blob);

    // sky dome
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x2a63c8) },
        uHorizon: { value: new THREE.Color(0xd6c9ab) },
        uSun: { value: this.sunDir.clone() },
        uSunCol: { value: new THREE.Color(0xfff2d0) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vDir; uniform vec3 uTop, uHorizon, uSun, uSunCol;
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          float t = pow(clamp(h / 0.30, 0.0, 1.0), 0.62);
          vec3 col = mix(uHorizon, uTop, t);
          // a lighter band right above the horizon
          col = mix(col, uHorizon, exp(-h * 26.0) * 0.55);
          float s = max(dot(d, normalize(uSun)), 0.0);
          col += uSunCol * (pow(s, 380.0) * 1.6 + pow(s, 14.0) * 0.28);
          if (d.y < 0.0) col = mix(uHorizon, uHorizon * 0.82, clamp(-d.y * 5.0, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), this.skyMat);
    this.sky.scale.setScalar(42000);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);

    this.scene.fog = new THREE.Fog(0xd6c9ab, 4200, 32000);

    this.terrain = null;
    this.terrainTex = null;
    this.theatreId = null;

    this.unitObjs = new Map();
    this.playerObj = null;
    this.playerKind = null;
    this.projObjs = new Map();
    this.decoyObjs = new Map();
    this.tracers = [];
    this.effects = [];
    this.effectsGroup = new THREE.Group();
    this.scene.add(this.effectsGroup);
    this.projGroup = new THREE.Group();
    this.scene.add(this.projGroup);
    this.time = 0;
    this.shadowT = 0;

    // shared geometries for effects
    this.geoSphere = new THREE.SphereGeometry(1, 10, 8);
    this.geoSphereLow = new THREE.SphereGeometry(1, 6, 5);
    this.geoRocket = new THREE.CylinderGeometry(.55, .55, 6, 6);
    this.geoMissile = new THREE.CylinderGeometry(.7, .7, 9, 6);
    this.geoTrail = new THREE.SphereGeometry(1, 6, 5);
    this.projMats = {
      rocket: new THREE.MeshBasicMaterial({ color: 0xd8d8c8 }),
      missile: new THREE.MeshBasicMaterial({ color: 0xbfc4cc }),
      erocket: new THREE.MeshBasicMaterial({ color: 0x6a5a44 }),
      exhaust: new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: .9, depthWrite: false }),
      samExhaust: new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: .9, depthWrite: false }),
    };
    this.decoyMats = {
      chaff: new THREE.MeshBasicMaterial({ color: 0xd8d8d8, transparent: true, opacity: .75, depthWrite: false }),
      flare: new THREE.MeshBasicMaterial({ color: 0xffe070, transparent: true, opacity: 1, depthWrite: false }),
    };
  }

  setTheatre(theatre, texImage) {
    if (this.theatreId === theatre.id && this.terrain) return;
    this.theatreId = theatre.id;
    if (this.terrain) {
      this.scene.remove(this.terrain);
      this.terrain.geometry.dispose();
      this.terrain.material.dispose();
    }
    if (this.terrainTex) this.terrainTex.dispose();
    const G = theatre.G;
    // The enhanced height grid is 512x512 cells; render it with 320x320 cells (176 in software mode).
    const SEG = this.soft ? 176 : 320;
    const geo = new THREE.PlaneGeometry(theatre.spanX, theatre.spanZ, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const sample = (fr, fc) => {
      const r0 = Math.min(Math.floor(fr), G - 1), c0 = Math.min(Math.floor(fc), G - 1);
      const tr = fr - r0, tc = fc - c0;
      const h00 = theatre.rawH(r0, c0), h01 = theatre.rawH(r0, c0 + 1), h10 = theatre.rawH(r0 + 1, c0), h11 = theatre.rawH(r0 + 1, c0 + 1);
      return (h00 * (1 - tc) + h01 * tc) * (1 - tr) + (h10 * (1 - tc) + h11 * tc) * tr;
    };
    const N = SEG + 1;
    for (let iy = 0; iy < N; iy++) {
      for (let ix = 0; ix < N; ix++) {
        pos.setY(iy * N + ix, sample(iy * G / SEG, ix * G / SEG));
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const tex = new THREE.Texture(texImage);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    tex.needsUpdate = true;
    this.terrainTex = tex;
    const matl = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 });
    // Procedural ground detail: the satellite texture is ~16 m per texel, so close to the ground it
    // looks like huge blurry pixels. We add world-space fbm detail (mottling + fine grain) that fades
    // in as the terrain gets closer to the camera; it is static in world coordinates, so it also
    // makes speed over the ground much easier to read.
    if (this.soft) matl.defines = { LHX_LOWQ: '' };
    matl.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n\tvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vWPos;
          float lhxHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
          float lhxNoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = lhxHash(i), b = lhxHash(i + vec2(1.0, 0.0)), c = lhxHash(i + vec2(0.0, 1.0)), d = lhxHash(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }
        `)
        .replace('#include <map_fragment>', `#include <map_fragment>
          {
            vec2 wp = vWPos.xz;
            float dist = length(vWPos - cameraPosition);
            float nearW = 1.0 - smoothstep(90.0, 1500.0, dist);
            float veryNear = 1.0 - smoothstep(40.0, 700.0, dist);
            #ifdef LHX_LOWQ
              float mid = 0.5 * lhxNoise(wp * 0.028) + 0.5 * lhxNoise(wp * 0.061 + 9.7);
              float fine = lhxNoise(wp * 0.17 + 3.0);
              float grain = lhxNoise(wp * 0.62);
            #else
              float mid = 0.54 * lhxNoise(wp * 0.028) + 0.30 * lhxNoise(wp * 0.058 + 7.1) + 0.16 * lhxNoise(wp * 0.121 + 13.7);
              float fine = 0.64 * lhxNoise(wp * 0.17 + 3.0) + 0.36 * lhxNoise(wp * 0.345 + 17.3);
              float grain = 0.6 * lhxNoise(wp * 0.62 + 5.0) + 0.4 * lhxNoise(wp * 1.37 + 3.1);
            #endif
            float detail = (mid - 0.5) * 0.55 + (fine - 0.5) * (0.28 + 0.55 * nearW) + (grain - 0.5) * 0.62 * veryNear;
            detail = clamp(detail, -0.45, 0.45);
            vec3 col = diffuseColor.rgb;
            float lum = dot(col, vec3(0.299, 0.587, 0.114));
            col = mix(vec3(lum), col, 1.0 + detail * 0.95);   // richer / duller patches
            col *= 1.0 + detail * 0.9;                         // brightness mottling
            col = mix(col, col * vec3(1.08, 1.03, 0.86), clamp((fine - 0.5) * 1.5 * nearW, -0.35, 0.7));
            diffuseColor.rgb = col;
          }
        `);
    };
    this.terrain = new THREE.Mesh(geo, matl);
    this.terrain.position.set(theatre.centre.x, 0, -theatre.centre.z);
    this.terrain.matrixAutoUpdate = false;
    this.terrain.updateMatrix();
    this.scene.add(this.terrain);

    const sk = SKY[theatre.id] || SKY.gulf;
    this.skyMat.uniforms.uTop.value.setHex(sk.top);
    this.skyMat.uniforms.uHorizon.value.setHex(sk.horizon);
    this.scene.fog.color.setHex(sk.horizon);
    this.hemi.groundColor.setHex(sk.ground);
    const vc = VIEWCFG[theatre.id] || VIEWCFG.default;
    this.camNear = vc.near; this.camFar = vc.far;
    this.scene.fog.near = vc.fogNear; this.scene.fog.far = vc.fogFar;
  }

  resize(w, h) {
    this.cssW = w; this.cssH = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.dprCap || 2));
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ per-frame sync
  sync(game, dt) {
    this.time += dt;
    // player model (for exterior views)
    const p = game.player, ac = game.ac;
    if (this.playerKind !== ac.id) {
      if (this.playerObj) this.scene.remove(this.playerObj);
      this.playerObj = createModel(ac.id);
      this.scene.add(this.playerObj);
      this.playerKind = ac.id;
    }
    const po = this.playerObj;
    po.position.set(p.x, p.y - ac.gearHeight, -p.z);
    po.rotation.order = 'YXZ';
    po.rotation.set(-p.pitch, -p.heading, -p.roll);
    const alt = p.y - game.theatre.height(p.x, p.z);
    po.visible = this.showPlayer !== false && alt > -50;
    this._animateAircraft(po, dt, p.mode === 'plane' ? 1 : 0, ac, p.throttle, p.onGround);
    // blob shadow on the terrain under the aircraft
    const ghP = game.theatre.height(p.x, p.z);
    const op = 0.30 * Math.max(0, 1 - alt / 900);
    this.blob.visible = op > 0.01;
    if (this.blob.visible) {
      this.blob.position.set(p.x, ghP + 0.8, -p.z);
      this.blob.scale.setScalar(ac.rotorR * (0.62 + Math.min(1, alt / 500) * 0.25));
      this.blobMat.opacity = op;
    }

    // units
    const seen = new Set();
    for (const u of game.units) {
      if (!u.alive) continue;
      seen.add(u.id);
      let obj = this.unitObjs.get(u.id);
      if (!obj) {
        const g = createModel(u.kind);
        g.scale.setScalar(u.scale || 1);
        this.scene.add(g);
        obj = { g, kind: u.kind, anim: g.userData.anim };
        this.unitObjs.set(u.id, obj);
      }
      obj.g.position.set(u.x, u.y, -u.z);
      obj.g.rotation.order = 'YXZ';
      if (u.air) {
        obj.g.rotation.set(0, -u.heading, 0);
        this._animateAircraft(obj.g, dt, 0, null, .7, false);
      } else {
        obj.g.rotation.set(0, -u.heading, 0);
      }
    }
    for (const [id, obj] of this.unitObjs) {
      if (!seen.has(id)) { this.scene.remove(obj.g); this.unitObjs.delete(id); }
    }

    // projectiles
    const pseen = new Set();
    for (const pr of game.projectiles) {
      pseen.add(pr.id);
      let po2 = this.projObjs.get(pr.id);
      if (!po2) { po2 = this._makeProjectile(pr); this.projObjs.set(pr.id, po2); }
      if (pr.kind === 'bullet') {
        // tracer line: skip mesh; handled below
      } else {
        po2.g.position.set(pr.x, pr.y, -pr.z);
        _v.set(pr.vx, pr.vy, -pr.vz).normalize();
        _q.setFromUnitVectors(_fwd, _v);
        po2.g.quaternion.copy(_q);
        if (po2.exhaust) {
          po2.exhaust.position.set(0, 0, 4.2);
          const s = .7 + Math.random() * .5;
          po2.exhaust.scale.set(s, s, s * 2.2);
        }
      }
    }
    for (const [id, po2] of this.projObjs) {
      if (!pseen.has(id)) { this.projGroup.remove(po2.g); this.projObjs.delete(id); }
    }
    // player bullets as line segments (update a pool)
    this._syncBulletLines(game);

    // decoys
    const dseen = new Set();
    for (const d of game.decoys) {
      if (d.id == null) d.id = Math.random();
      dseen.add(d.id);
      let dobj = this.decoyObjs.get(d.id);
      if (!dobj) {
        dobj = this._makeDecoy(d); this.decoyObjs.set(d.id, dobj);
      }
      dobj.group.position.set(d.x, d.y, -d.z);
      const k = d.age / (d.type === 'chaff' ? 3.2 : 4.0);
      dobj.group.scale.setScalar(d.type === 'chaff' ? .6 + k * 2.4 : .8 + k * .8);
      if (d.type === 'flare') dobj.group.children[0].material.opacity = Math.max(0.15, 1 - k * .75);
    }
    for (const [id, dobj] of this.decoyObjs) {
      if (!dseen.has(id)) { this.effectsGroup.remove(dobj.group); this.decoyObjs.delete(id); }
    }

    // effects
    this._updateEffects(dt);
    this._updateTracers(dt);

    // keep the directional light rig centred on the player (uniform direction everywhere)
    const L = this.sunDir;
    this.sun.position.set(p.x + L.x * 1500, p.y + L.y * 1500, -p.z + L.z * 1500);
    this.sun.target.position.set(p.x, p.y, -p.z);
    this.sun.target.updateMatrixWorld();
  }

  _animateAircraft(g, dt, planeT, ac, throttle, onGround) {
    const anim = g.userData.anim;
    if (!anim) return;
    const rotorSpeed = ac ? (6 + throttle * 24) : 22;
    const bladeSpeed = rotorSpeed * (onGround ? 1.6 : 1);
    for (const r of anim.rotors) r.rotation.y += bladeSpeed * dt;
    for (const r of anim.tailrotors) r.rotation.x += bladeSpeed * 2.2 * dt;
    for (const r of anim.rotorsL) r.rotation.y += bladeSpeed * dt;
    for (const r of anim.rotorsR) r.rotation.y -= bladeSpeed * dt;
    for (const n of anim.nacelles) {
      const target = planeT ? -Math.PI / 2 : 0;
      n.o.rotation.x += (target - n.o.rotation.x) * Math.min(1, 4 * dt);
    }
  }

  _makeProjectile(pr) {
    const g = new THREE.Group();
    if (pr.kind === 'bullet') { return { g }; }
    const geo = pr.kind === 'missile' ? this.geoMissile : this.geoRocket;
    const m = new THREE.Mesh(geo, this.projMats[pr.kind] || this.projMats.rocket);
    m.rotation.x = Math.PI / 2; // align cylinder axis with -Z
    g.add(m);
    // nose cone
    const nose = new THREE.Mesh(new THREE.ConeGeometry(pr.kind === 'missile' ? .7 : .55, pr.kind === 'missile' ? 2.6 : 1.8, 6), this.projMats.missile);
    nose.rotation.x = -Math.PI / 2; nose.position.z = pr.kind === 'missile' ? -5.8 : -3.9;
    g.add(nose);
    const ex = new THREE.Mesh(this.geoTrail, pr.side === 'enemy' ? this.projMats.samExhaust : this.projMats.exhaust);
    ex.position.set(0, 0, 4.2);
    g.add(ex);
    g.position.set(pr.x, pr.y, -pr.z);
    this.projGroup.add(g);
    return { g, exhaust: ex };
  }

  _makeDecoy(d) {
    const g = new THREE.Group();
    if (d.type === 'chaff') {
      for (let i = 0; i < 5; i++) {
        const m = new THREE.Mesh(this.geoTrail, this.decoyMats.chaff);
        m.position.set(Math.random() * 6 - 3, Math.random() * 5 - 2.5, Math.random() * 6 - 3);
        m.scale.setScalar(2.2 + Math.random() * 2.5);
        g.add(m);
      }
    } else {
      const m = new THREE.Mesh(this.geoTrail, this.decoyMats.flare.clone());
      m.scale.setScalar(4.2);
      g.add(m);
    }
    g.position.set(d.x, d.y, -d.z);
    this.effectsGroup.add(g);
    return { group: g };
  }

  // player tracers: pooled line segments
  _syncBulletLines(game) {
    const bullets = [];
    for (const pr of game.projectiles) {
      if (pr.kind === 'bullet' && pr.side === 'player') bullets.push(pr);
    }
    if (!this.bulletPool) { this.bulletPool = []; this.bulletGeo = new THREE.BufferGeometry(); this.bulletGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(800 * 6), 3)); this.bulletLine = new THREE.LineSegments(this.bulletGeo, new THREE.LineBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: .95 })); this.bulletLine.frustumCulled = false; this.effectsGroup.add(this.bulletLine); }
    const arr = this.bulletGeo.attributes.position.array;
    const n = Math.min(bullets.length, 800);
    for (let i = 0; i < n; i++) {
      const pr = bullets[i];
      const sp = Math.hypot(pr.vx, pr.vy, pr.vz) || 1;
      const len = 46 + (pr.heavy ? 26 : 0);
      const k = i * 6;
      arr[k] = pr.x; arr[k + 1] = pr.y; arr[k + 2] = -pr.z;
      arr[k + 3] = pr.x - (pr.vx / sp) * len; arr[k + 4] = pr.y - (pr.vy / sp) * len; arr[k + 5] = -(pr.z - (pr.vz / sp) * len);
    }
    // collapse unused
    for (let i = n; i < 800; i++) { const k = i * 6; for (let j = 0; j < 6; j++) arr[k + j] = 0; }
    this.bulletGeo.attributes.position.needsUpdate = true;
    this.bulletGeo.setDrawRange(0, n * 2);
  }

  _updateTracers(dt) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.age += dt; t.x += t.dx * t.speed * dt; t.y += t.dy * t.speed * dt; t.z += t.dz * t.speed * dt;
      if (t.age >= t.life) {
        this.effectsGroup.remove(t.line); t.line.geometry.dispose(); t.line.material.dispose();
        this.tracers.splice(i, 1); continue;
      }
      t.line.position.set(t.x, t.y, -t.z);
    }
  }

  addTracer(from, to, color = 0xffd040, speed = 2800, life = .4) {
    const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const segLen = Math.max(30, Math.min(len * .7, speed * life * .85));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, 0, segLen]), 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: .95 }));
    line.frustumCulled = false;
    line.quaternion.copy(_q.setFromUnitVectors(_fwd, _v.set(dx / len, dy / len, -dz / len)));
    line.position.set(from[0], from[1], -from[2]);
    this.effectsGroup.add(line);
    this.tracers.push({ line, x: from[0], y: from[1], z: from[2], dx: dx / len, dy: dy / len, dz: dz / len, speed, age: 0, life });
  }

  spawnExplosion(x, y, z, size = 'med') {
    const sc = size === 'big' ? 2.0 : size === 'med' ? 1.3 : .7;
    // fireball
    const fbMat = new THREE.MeshBasicMaterial({ color: 0xff7a18, transparent: true, opacity: .95, depthWrite: false, blending: THREE.AdditiveBlending });
    const fb = new THREE.Mesh(this.geoSphereLow, fbMat);
    fb.position.set(x, y, -z); fb.scale.setScalar(4 * sc);
    this.effectsGroup.add(fb);
    this.effects.push({ obj: fb, age: 0, life: .55, mode: 'fireball', sc });
    // inner bright core
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
    const core = new THREE.Mesh(this.geoSphereLow, coreMat);
    core.position.set(x, y, -z); core.scale.setScalar(2 * sc);
    this.effectsGroup.add(core);
    this.effects.push({ obj: core, age: 0, life: .28, mode: 'fireball', sc: sc * .7 });
    // smoke puffs
    const puffs = size === 'big' ? 6 : 3;
    for (let i = 0; i < puffs; i++) {
      this._smokePuff(x + (Math.random() - .5) * 14 * sc, y + Math.random() * 6, z + (Math.random() - .5) * 14 * sc,
        { size: (5 + Math.random() * 5) * sc, life: 1.6 + Math.random() * .8, vy: 10 + Math.random() * 14, delay: i * .05, dark: 0.22 + Math.random() * .12, rise: 22 });
    }
  }

  _smokePuff(x, y, z, o = {}) {
    const col = o.flare ? 0xffe070 : o.dark != null ? new THREE.Color(o.dark, o.dark, o.dark).getHex() : 0x555555;
    const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: o.flare ? 1 : .62, depthWrite: false, blending: o.flare ? THREE.AdditiveBlending : THREE.NormalBlending });
    const mesh = new THREE.Mesh(this.geoSphereLow, m);
    mesh.position.set(x, y, -z);
    mesh.visible = !(o.delay > 0);
    this.effectsGroup.add(mesh);
    this.effects.push({ obj: mesh, age: 0, life: o.life || 1.6, mode: 'smoke', size: o.size || 5, vy: o.vy || 10, vx: o.vx || (Math.random() - .5) * 6, vz: o.vz || (Math.random() - .5) * 6, delay: o.delay || 0, dark: o.dark });
  }

  smokeColumn(x, y, z, n = 5) {
    for (let i = 0; i < n; i++) {
      this._smokePuff(x + (Math.random() - .5) * 10, y + Math.random() * 8, z + (Math.random() - .5) * 10, { size: 7 + Math.random() * 5, life: 3.2 + Math.random() * 1.5, vy: 26 + Math.random() * 14, delay: i * .55, dark: .16 + Math.random() * .1 });
    }
  }

  spark(x, y, z) {
    this._smokePuff(x, y, z, { size: 1.6, life: .25, vy: 4, delay: 0, dark: .3 });
  }

  _updateEffects(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      if (e.delay > 0) { e.delay -= dt; if (e.delay <= 0) e.obj.visible = true; continue; }
      e.age += dt;
      const k = e.age / e.life;
      if (k >= 1) {
        this.effectsGroup.remove(e.obj); e.obj.material.dispose(); this.effects.splice(i, 1); continue;
      }
      if (e.mode === 'fireball') {
        const s = (e.sc || 1) * (4 + k * 26);
        e.obj.scale.setScalar(s);
        e.obj.material.opacity = Math.max(0, .95 * (1 - k) * (1 - k * .4));
      } else if (e.mode === 'smoke') {
        // position is three coords already: obj.position.z = -z, so add vz negated
        e.obj.position.x += e.vx * dt; e.obj.position.y += e.vy * dt; e.obj.position.z -= e.vz * dt;
        const s = e.size * (0.6 + k * 1.7);
        e.obj.scale.setScalar(s);
        e.obj.material.opacity = .62 * (1 - k) * (k < .15 ? k / .15 : 1);
      }
    }
  }

  handleEvents(events, game, audio) {
    const p = game.player;
    const dvol = (e) => { const d = Math.hypot((e.x ?? 0) - p.x, (e.y ?? 0) - p.y, (e.z ?? 0) - p.z); return Math.max(0.08, 1 - d / 9000); };
    for (const e of events) {
      switch (e.type) {
        case 'explosion':
          this.spawnExplosion(e.x, e.y, e.z, e.size || 'med');
          audio.play(e.snd === 'explosion_far' || e.size === 'sm' ? 'explosion_far' : 'explosion', e.size === 'big' ? .95 : .7, );
          break;
        case 'kill': {
          const big = e.big || e.unit.cat === 'air';
          this.spawnExplosion(e.x, e.y, e.z, big ? 'big' : e.unit.cat === 'deco' ? 'sm' : 'med');
          if (big) this.spawnExplosion(e.x + 4, e.y + 3, e.z - 3, 'med');
          if (e.unit.cat !== 'deco' || e.unit.kind === 'crate') this.smokeColumn(e.x, e.y + 4, e.z, big ? 5 : 3);
          audio.play('explosion', big ? 1.0 : .6);
          break;
        }
        case 'tracer':
          this.addTracer(e.from, e.to, e.color, e.speed || 2800, e.life || .4);
          break;
        case 'spark': this.spark(e.x, e.y, e.z); break;
        case 'puff': this._smokePuff(e.x, e.y, e.z, { size: 1.4, life: .4, vy: 6, delay: 0, dark: .42 }); break;
        case 'fire': audio.play(e.snd, e.snd === 'cannon' ? .85 : .9); break;
        case 'shot': audio.play(e.snd === 'rocket_far' ? 'rocket' : e.snd === 'aaa' ? 'minigun' : 'minigun', dvol(e) * (e.snd === 'rocket_far' ? .5 : .45)); break;
        case 'launch': audio.play('launch', dvol(e) * .9); break;
        case 'hit': audio.play('hit', .9); break;
        case 'radio': audio.play('radio', .7); break;
        case 'click': audio.play('click', .8); break;
        case 'alarm':
          if (e.kind === 'lock') audio.play('alarm', .9);
          else if (e.kind === 'pullup') audio.play('pullup', .9);
          else if (e.kind === 'done') audio.play('done', .9);
          else if (e.kind === 'fratricide' || e.kind === 'base') audio.play('alarm', 1);
          break;
        case 'decoy': audio.play(e.decoy.type, .9); break;
      }
    }
  }

  // ------------------------------------------------------------ cameras
  updateCamera(game, mode, cockpitView, dt, layout) {
    const p = game.player, ac = game.ac, cam = this.camera;
    cam.rotation.order = 'YXZ';
    cam.up.set(0, 1, 0);
    cam.near = this.camNear || 2; cam.far = this.camFar || 60000;
    const sh = game.camShake;
    const jx = (Math.random() - .5) * sh * .02, jy = (Math.random() - .5) * sh * .02;
    let fov = 66, px = 0.5, py = 0.5;
    if (mode === 'cockpit' || mode === 'mast') {
      const upY = mode === 'cockpit' ? ac.eyeUp : ac.eyeUp + 6;
      const fwd = mode === 'cockpit' ? ac.eyeFwd : ac.eyeFwd + 1;
      const h = p.heading;
      cam.position.set(p.x + Math.sin(h) * fwd, p.y + upY, -(p.z + Math.cos(h) * fwd));
      cam.rotation.set(-p.pitch + jx, -h + jy, -p.roll);
      fov = 68;
      if (mode === 'cockpit' && cockpitView && cockpitView.view) {
        px = cockpitView.view[0] / 320; py = cockpitView.view[1] / 200;
      } else { px = .5; py = .42; }
    } else if (mode === 'chase') {
      const h = p.heading;
      const dist = 68 + Math.min(60, p.speed * .12);
      cam.position.set(p.x - Math.sin(h) * dist, p.y + 22 - ac.gearHeight * .4, -p.z + Math.cos(h) * dist);
      cam.up.set(0, 1, 0);
      cam.lookAt(p.x + Math.sin(h) * 50, p.y + 2, -(p.z + Math.cos(h) * 50));
      cam.rotateZ(-p.roll * .35 + jx * 2);
      fov = 64; px = .5; py = .46;
    } else if (mode === 'satellite') {
      const alt = 2600 + p.agl * .4;
      cam.position.set(p.x, p.y + alt, -p.z);
      cam.up.set(0, 0, -1);
      cam.lookAt(p.x, p.y, -p.z);
      fov = 50; px = .5; py = .5;
    } else {
      // map view / other: keep cockpit camera
      const upY = ac.eyeUp, h = p.heading;
      cam.position.set(p.x, p.y + upY, -p.z);
      cam.rotation.set(-p.pitch, -h, -p.roll);
      px = .5; py = .42;
    }
    // view zoom (+ / -): narrow the field of view around the reticle (1x .. 6x)
    if (layout && layout.zoom && layout.zoom > 1.001) {
      fov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) / layout.zoom) * 180 / Math.PI;
    }
    cam.fov = fov;
    let aspect = 4 / 3, hLog = 200;
    if (layout) {
      // layout: {aspect, px, py, hLog} (principal point in normalised canvas coordinates and logical HUD height)
      aspect = layout.aspect || aspect; px = layout.px; py = layout.py; hLog = layout.hLog || 200;
    }
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    // principal point offset (cockpit view looks at the centre of the cockpit's sky window)
    // In clip space y_clip = ... + m[9]*z_c, and z_c is negative in front, so the offset is negated.
    const nx = px * 2 - 1, ny = 1 - py * 2;
    this.projH = hLog;
    if (Math.abs(nx) > 1e-4 || Math.abs(ny) > 1e-4) {
      cam.projectionMatrix.elements[8] = -nx;
      cam.projectionMatrix.elements[9] = -ny;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    }
    cam.updateMatrixWorld(true);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    this.sky.position.copy(cam.position);
    this.sky.updateMatrixWorld(true);

    // ---- zoomed target camera (inset) ----
    this.targetActive = false; this.targetScissor = null;
    if (layout && layout.inset && game.targetId != null) {
      const t = this.getGameUnit(game, game.targetId);
      if (t && t.alive) {
        const c = game.unitCentre(t);
        const tc = this.targetCam;
        const dist = Math.hypot(c.x - p.x, c.y - (p.y + 3), c.z - p.z);
        // frame the selected unit so it fills a good part of the little window, 1 to 14 degrees of zoom
        const size = Math.max(t.radius * 0.95, (t.height || 12) * 1.4);
        const fit = 2 * Math.atan((size * 1.5) / Math.max(60, dist)) * 180 / Math.PI;
        tc.fov = Math.max(1.0, Math.min(14, fit));
        const ins = layout.inset, hl = layout.hLog || 200, W = this.cssW, H = this.cssH;
        const sw = ins.w / 320 * W, sh = ins.h / hl * H;
        tc.aspect = sw / Math.max(1, sh);
        tc.near = this.camNear || 2; tc.far = this.camFar || 60000;
        tc.up.set(0, 1, 0);
        tc.position.set(p.x, p.y + 4, -p.z);
        tc.lookAt(c.x, c.y, -c.z);
        tc.updateProjectionMatrix();
        tc.updateMatrixWorld(true);
        tc.matrixWorldInverse.copy(tc.matrixWorld).invert();
        this.targetActive = true;
        this.targetScissor = { x: ins.x / 320 * W, y: H - (ins.y + ins.h) / hl * H, w: sw, h: sh };
      }
    }
  }

  getGameUnit(game, id) {
    for (const u of game.units) if (u.id === id) return u;
    return null;
  }

  // project world (game coords) to HUD logical coordinates (320 x projH); returns {x,y,front}
  project(gx, gy, gz, out = {}) {
    _v.set(gx, gy, -gz).applyMatrix4(this.camera.matrixWorldInverse);
    const front = _v.z < -1;
    _v.applyMatrix4(this.camera.projectionMatrix);
    out.x = (_v.x + 1) * 160; out.y = (1 - _v.y) * (this.projH || 200) * 0.5; out.front = front && _v.z < 1;
    return out;
  }

  render() {
    const r = this.renderer;
    r.render(this.scene, this.camera);
    if (this.targetActive && this.targetScissor) {
      // draw the zoomed target camera into the inset rectangle (scissor keeps the main view intact)
      const sc = this.targetScissor;
      r.setScissorTest(true);
      r.setViewport(sc.x, sc.y, sc.w, sc.h);
      r.setScissor(sc.x, sc.y, sc.w, sc.h);
      r.render(this.scene, this.targetCam);
      r.setScissorTest(false);
      r.setViewport(0, 0, this.cssW, this.cssH);
    }
  }
}
