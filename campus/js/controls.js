// Moving around.
//   walk  — first person. WASD / arrows, Shift to run, Space to jump, or to climb whatever is in
//           front of you (any wall, fence or roof); you wade, swim, and fall off the edge. Mouse to look (the
//           pointer locks on click; if it can't, drag to look). On a phone:
//           the left thumb steers, the right thumb looks.
//   fly   — an aerial camera orbiting a point on the ground: drag to turn,
//           right-drag or two fingers to slide, wheel or pinch to zoom.
//           Double-click / double-tap the ground to fly down and walk there.
// Switching between the two is a smooth camera flight, never a cut.

import * as THREE from 'three';
import { resolve, hits, heightAt, ceilingAt, lowTop, climbTop, waterAt, brushAt, indexFloors, STEP } from './collide.js';
import { onLand, channel, inTunnel } from './water.js';
import { ISLAND_C } from './layout.js';

const EYE = 1.62, RADIUS = 0.34;
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lessMotion = () => {
  let m = 'system'; try { m = localStorage.getItem('wilkipedia-motion') || m; } catch { /* storage off */ }
  return m === 'reduce' || m === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches;
};

export class Controls {
  constructor(camera, dom, ground) {
    this.cam = camera; this.dom = dom; this.ground = ground;   // ground: meshes to raycast for fly-mode picks
    this.mode = 'walk';
    this.pos = new THREE.Vector3(0, 0, 0);   // feet
    this.yaw = 0; this.pitch = 0;
    this.vy = 0; this.vel = { x: 0, z: 0 }; this.grounded = true; this.running = false;
    this.want = 0; this.coyote = 0; this.fast = 0; this.held = false;          // a jump asked for · just off an edge · falling speed · Space still down
    this.lag = 0; this.dip = 0; this.sink = 0; this.sway = 0; this.stride = 0; this.wide = 0;   // the eyes (_eye)
    this.calm = lessMotion();
    this.climb = null;             // { x, z, y }: on your way up onto something
    this.seat = null;              // sitting down (sitDown)
    this.push = 0;                 // how long you've been pushing against something
    this.depth = 0; this.swimming = false; this.moving = 0;
    this.safe = { x: 0, z: 0 };    // the last firm ground, where you come back to if you fall off
    this.onHint = () => {}; this.onFall = () => {};
    this.keys = new Set();
    this.orbit = { tx: 0, tz: 0, dist: 260, az: 0.6, el: 0.95 };
    // From the air the camera looks through a long lens from further back, so
    // the campus reads as a near-isometric miniature (like a diorama game);
    // on foot it's a normal eye. orbit.dist stays in "62° lens" units.
    this.fovWalk = 62; this.fovFly = 24;
    this.lensK = Math.tan(THREE.MathUtils.degToRad(31)) / Math.tan(THREE.MathUtils.degToRad(12));
    this.trans = null;
    this.locked = false;
    this.stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
    this.look = { id: null, x: 0, y: 0 };
    this.drag = null;
    this.onModeChange = () => {};
    this.onPick = null;            // (x, z) in fly mode
    this.enabled = true;
    this.autoRotate = false;       // the slow diorama turn, until you touch anything
    this.touch = matchMedia('(pointer: coarse)').matches;
    this._bind();
  }

  _bind() {
    const d = this.dom;
    addEventListener('keydown', (e) => {
      if (e.target.closest?.('input, textarea')) return;
      this.keys.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === d; });
    d.addEventListener('mousemove', (e) => {
      if (this.mode === 'walk' && this.locked) this._turn(e.movementX, e.movementY, 0.0022);
    });
    d.addEventListener('pointerdown', (e) => this._down(e));
    addEventListener('pointermove', (e) => this._move(e));
    addEventListener('pointerup', (e) => this._up(e));
    addEventListener('pointercancel', (e) => this._up(e));
    d.addEventListener('contextmenu', (e) => e.preventDefault());
    d.addEventListener('wheel', (e) => {
      if (this.mode !== 'fly' || this.hero) return;   // (in the home page's hero the wheel scrolls the page)
      e.preventDefault();
      this.autoRotate = false;
      this.orbit.dist = THREE.MathUtils.clamp(this.orbit.dist * Math.exp(e.deltaY * 0.0012), 25, 1100);
    }, { passive: false });
    d.addEventListener('dblclick', (e) => { if (this.mode === 'fly') this._pickLand(e.clientX, e.clientY); });
    this.pointers = new Map();
  }

  requestLock() {
    if (this.touch || this.mode !== 'walk') return;
    try { const p = this.dom.requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* not allowed here */ }
  }

  _turn(dx, dy, k) {
    this.yaw -= dx * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -1.35, 1.35);
  }

  _down(e) {
    this.autoRotate = false;
    if (!this.enabled) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
    if (this.mode === 'walk') {
      if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.45 && this.stick.id == null) {
        this.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
      } else if (!this.locked) {
        this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }
    } else if (this.mode === 'fly') {
      this.drag = { button: e.button, x: e.clientX, y: e.clientY };
      if (this.pointers.size === 2) this.pinch = this._pinchState();
    }
    this.dom.setPointerCapture?.(e.pointerId);
  }

  _pinchState() {
    const [a, b] = [...this.pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, dist: this.orbit.dist };
  }

  _move(e) {
    const p = this.pointers.get(e.pointerId);
    if (p) { p.x = e.clientX; p.y = e.clientY; }
    if (this.mode === 'walk') {
      if (e.pointerId === this.stick.id) {
        const dx = e.clientX - this.stick.ox, dy = e.clientY - this.stick.oy, l = Math.hypot(dx, dy), m = 60;
        const k = 1 / Math.max(l, m);           // full speed at 60 px from where the thumb landed
        this.stick.x = dx * k; this.stick.y = dy * k;
      } else if (e.pointerId === this.look.id) {
        this._turn(e.clientX - this.look.x, e.clientY - this.look.y, this.touch ? 0.006 : 0.004);
        this.look.x = e.clientX; this.look.y = e.clientY;
      }
    } else if (this.mode === 'fly' && this.drag && p) {
      if (this.hero) {   // the home page: a drag only turns it
        this.orbit.az -= (e.clientX - this.drag.x) * 0.005;
        this.orbit.el = THREE.MathUtils.clamp(this.orbit.el + (e.clientY - this.drag.y) * 0.003, 0.12, 0.75);
        this.drag.x = e.clientX; this.drag.y = e.clientY;
        return;
      }
      if (this.pointers.size >= 2 && this.pinch) {
        const s = this._pinchState();
        this.orbit.dist = THREE.MathUtils.clamp(this.pinch.dist * (this.pinch.d / Math.max(20, s.d)), 25, 1100);
        this._pan(s.cx - this.pinch.cx, s.cy - this.pinch.cy);
        this.pinch.cx = s.cx; this.pinch.cy = s.cy;
        return;
      }
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      if (this.drag.button === 2 || e.shiftKey) this._pan(dx, dy);
      else {
        this.orbit.az -= dx * 0.005;
        this.orbit.el = THREE.MathUtils.clamp(this.orbit.el + dy * 0.004, 0.18, 1.45);
      }
    }
  }

  _pan(dx, dy) {
    const k = this.orbit.dist * 0.0016, a = this.orbit.az;
    // screen right = (cos az, -sin az) … on the ground, move opposite to the drag
    this.orbit.tx -= (Math.cos(a) * dx + Math.sin(a) * dy) * k;
    this.orbit.tz -= (-Math.sin(a) * dx + Math.cos(a) * dy) * k;
  }

  _up(e) {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (e.pointerId === this.stick.id) this.stick = { x: 0, y: 0, id: null };
    if (e.pointerId === this.look.id) this.look = { id: null };
    if (this.pointers.size < 2) this.pinch = null;
    if (!this.pointers.size) this.drag = null;
    // a double-tap in fly mode lands you there
    if (this.mode === 'fly' && p && e.pointerType === 'touch' && Math.hypot(p.x - p.sx, p.y - p.sy) < 8) {
      const now = performance.now();
      if (this._lastTap && now - this._lastTap < 320) this._pickLand(e.clientX, e.clientY);
      this._lastTap = now;
    }
  }

  _pickLand(cx, cy) {
    if (this.hero) return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1), this.cam);
    const hit = ray.intersectObjects(this.ground, false)[0];
    if (hit) this.onPick ? this.onPick(hit.point.x, hit.point.z) : this.landAt(hit.point.x, hit.point.z);
  }

  // ── teleports and flights ──
  setWalk(x, z, yaw = this.yaw, pitch = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    this._place(x, z);
    this.yaw = yaw; this.pitch = pitch;
  }

  // stand at (x, z), on the island and clear of anything solid
  _place(x, z) {
    this.seat = null;
    for (let i = 0; i < 60 && !onLand(x, z); i++) { x += (ISLAND_C.x - x) * 0.04; z += (ISLAND_C.z - z) * 0.04; }
    const p = { x, z }; resolve(p, RADIUS);
    // pushed out of a building into a nook behind a pier: the nearest open spot instead
    for (let r = 0.5; r < 14 && hits(p.x, p.z, RADIUS - 0.02); r += 0.5) for (let a = 0; a < 16; a++) {
      const u = p.x + Math.cos(a * 0.3927) * r, w = p.z + Math.sin(a * 0.3927) * r;
      if (onLand(u, w) && !hits(u, w, RADIUS + 0.25) && heightAt(u, w) < 1.2) { p.x = u; p.z = w; break; }
    }
    this.pos.set(p.x, heightAt(p.x, p.z), p.z);
    this.vy = 0; this.vel.x = this.vel.z = 0; this.climb = null; this.grounded = true; this.want = this.fast = this.lag = this.dip = this.sink = 0; this.safe = { ...p };
    return this.pos;
  }

  // Space: over or onto what's in front of you, else off the ground. Pressed a moment before you land it still
  // counts (`want`), and so does a moment after walking off something (`coyote`).
  // On a bench: your eyes come down to it and round to face the way it does; any step or jump gets you up again, where you
  // stood before.
  sitDown(x, y, z, yaw) {
    const p = this.pos, turn = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.seat = { from: { x: p.x, y: p.y, z: p.z }, to: { x, y: y + 0.76 - EYE, z }, yaw: this.yaw, turn, pitch: this.pitch, t: 0, up: false };
    this.vel.x = this.vel.z = 0; this.vy = 0; this.climb = null; this.lag = 0;
  }
  standUp() { const s = this.seat; if (s && !s.up && s.t >= 1) { s.up = true; s.t = 0; } }
  _sitting(dt, len) {
    const s = this.seat, p = this.pos;
    if (s.t < 1) {
      s.t = Math.min(1, s.t + dt / (this.calm ? 0.01 : s.up ? 0.5 : 0.75));
      const k = s.t * s.t * (3 - 2 * s.t), e = s.up ? 1 - k : k, low = e * e * (3 - 2 * e);
      p.x = s.from.x + (s.to.x - s.from.x) * e; p.z = s.from.z + (s.to.z - s.from.z) * e; p.y = s.from.y + (s.to.y - s.from.y) * low;
      if (!s.up) { this.yaw = s.yaw + s.turn * k; this.pitch = s.pitch * (1 - k); }
    } else if (s.up) { this.seat = null; this.grounded = true; }
    else if (len > 0.3) this.standUp();
  }

  jump() {
    if (this.seat) { this.standUp(); return; }
    if (this.climb) return;
    const k = this.keys, f = +(k.has('KeyW') || k.has('ArrowUp')) - +(k.has('KeyS') || k.has('ArrowDown')), s = +(k.has('KeyD') || k.has('ArrowRight')) - +(k.has('KeyA') || k.has('ArrowLeft'));
    if (f || s) { const [dx, dz] = this._dir(f, s); if (this.tryClimb(dx, dz)) return; } else if (this.tryClimb()) return;
    if (inTunnel(this.pos.x, this.pos.z, this.pos.y)) return;       // (no headroom)
    this.want = 0.14;
  }
  _dir(f, s) {
    const l = Math.hypot(f, s) || 1, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    return [(-sy * f + cy * s) / l, (-cy * f - sy * s) / l];
  }

  // Something in front of you to climb? Start, and say so. (dx, dz: which way; else the way you face)
  _climbable(dx = -Math.sin(this.yaw), dz = -Math.cos(this.yaw)) {
    const { x, y, z } = this.pos;
    if (inTunnel(x, z, y)) return null;
    // (the faster you're going, the earlier you reach for it)
    const reach = 0.7 + Math.min(0.5, Math.max(0, this.vel.x * dx + this.vel.z * dz) * 0.06);
    for (let d = 0.45; d <= reach; d += 0.2) {
      const top = climbTop(x + dx * d, z + dz * d, y);
      if (top != null) return top < 500 && top > -500 ? { x: x + dx * (d + 0.35), z: z + dz * (d + 0.35), y: top, dx, dz } : null;
    }
    return null;
  }
  tryClimb(dx, dz) {
    const c = this._climbable(dx, dz);
    if (!c) return false;
    this.climb = { ...c, tall: c.y - this.pos.y > 1.7, v: 0 }; this.vy = 0; this.push = 0; this.want = 0; this.grounded = false;
    return true;
  }

  flyUp() {
    if (this.mode !== 'walk') return;
    if (this.seat) { Object.assign(this.pos, this.seat.from); this.seat = null; }
    document.exitPointerLock?.();
    this.orbit.tx = this.pos.x; this.orbit.tz = this.pos.z;
    this.orbit.az = this.yaw; this.orbit.el = 0.92; this.orbit.dist = 230;
    this._flight('fly');
  }

  landAt(x, z, yaw) {
    const from = this.cam.clone();
    const p = this._place(x, z);
    if (yaw == null) {
      const dx = p.x - this.cam.position.x, dz = p.z - this.cam.position.z;
      yaw = Math.atan2(-dx, -dz);
    }
    this.yaw = yaw; this.pitch = 0;
    this.trans = { t: 0, dur: 2, from, to: 'walk', air: this.air };
    this.mode = 'transition';
    this.onModeChange('transition');
  }

  _flight(to) {
    this.trans = { t: 0, dur: 2.2, from: this.cam.clone(), to, air: this.air };
    this.mode = 'transition';
    this.onModeChange('transition');
  }

  // how much of the way up you are: 0 on foot, 1 flying. The haze and the lens follow it (main.js).
  get air() {
    const T = this.trans;
    if (this.mode === 'transition' && T) { const a = T.air ?? (T.to === 'walk' ? 1 : 0); return a + ((T.to === 'walk' ? 0 : 1) - a) * ease(Math.min(1, T.t)); }
    return this.mode === 'fly' ? 1 : 0;
  }

  _walkPose(cam) {
    cam.fov = this.fovWalk + this.wide * 5;
    const b = this.sway * (this.running ? 0.045 : 0.026), side = Math.sin(this.stride / 2) * b * 0.7;
    cam.position.set(this.pos.x + Math.cos(this.yaw) * side, this.pos.y + EYE + this.lag + this.sink + Math.sin(this.stride) * b, this.pos.z - Math.sin(this.yaw) * side);
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  _flyPose(cam) {
    const o = this.orbit;
    cam.fov = this.fovFly;
    const d = o.dist * this.lensK;
    const h = d * Math.sin(o.el), r = d * Math.cos(o.el);
    cam.position.set(o.tx + Math.sin(o.az) * r, h, o.tz + Math.cos(o.az) * r);
    cam.lookAt(o.tx, 0, o.tz);
  }

  update(dt) {
    const cam = this.cam;
    if (this.mode === 'transition') {
      const T = this.trans;
      T.t += dt / T.dur;
      const k = ease(Math.min(1, T.t));
      const target = cam.clone();
      if (T.to === 'walk') this._walkPose(target); else this._flyPose(target);
      // arc up a little on the way so the camera never skims through roofs
      const lift = Math.sin(k * Math.PI) * Math.min(80, T.from.position.distanceTo(target.position) * 0.25);
      cam.position.lerpVectors(T.from.position, target.position, k);
      cam.position.y += lift;
      cam.quaternion.slerpQuaternions(T.from.quaternion, target.quaternion, k);
      // swap lenses along the way (in angle-of-view terms, so the zoom feels even)
      const fa = Math.tan(THREE.MathUtils.degToRad(T.from.fov / 2)), fb = Math.tan(THREE.MathUtils.degToRad(target.fov / 2));
      cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(fa + (fb - fa) * k));
      cam.updateProjectionMatrix();
      if (T.t >= 1) {
        this.mode = T.to; this.trans = null;
        this.onModeChange(this.mode);
      }
      return;
    }
    if (this.mode === 'fly') {
      const k = this.keys, sp = this.orbit.dist * 0.9 * dt;
      const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      const s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      const a = this.orbit.az;
      this.orbit.tx += (-Math.sin(a) * f + Math.cos(a) * s) * sp;
      this.orbit.tz += (-Math.cos(a) * f - Math.sin(a) * s) * sp;
      if (k.size) this.autoRotate = false;
      if (this.autoRotate) this.orbit.az += dt * 0.06;
      if (k.has('KeyQ')) this.orbit.az += dt * 1.2;
      if (k.has('KeyE')) this.orbit.az -= dt * 1.2;
      this.orbit.tx = THREE.MathUtils.clamp(this.orbit.tx, -215, 365);
      this.orbit.tz = THREE.MathUtils.clamp(this.orbit.tz, -150, 305);
      this._flyPose(cam);
      cam.updateProjectionMatrix();
      return;
    }
    this._walk(dt);
    this._walkPose(cam);
    cam.updateProjectionMatrix();
  }

  _walk(dt) {
    indexFloors();                                             // (whatever's left; nothing after the first time)
    // short, even steps, so a slow frame moves you exactly like a fast one
    const n = Math.max(1, Math.min(4, Math.ceil(dt * 60 - 0.05)));
    for (let i = 0; i < n && this.mode === 'walk'; i++) this._tick(dt / n);
  }

  // up a wall hand over hand, then over its top; a low thing is one swing, up and across together
  _climbing(dt, len) {
    const c = this.climb, pos = this.pos;
    if (c.tall) {
      if (len < 0.01 && !this.keys.has('Space')) { this.climb = null; return; }              // let go
      const left = c.y - 0.9 - pos.y;
      if (left > 0) {
        c.v += (4.6 - c.v) * Math.min(1, dt * 7);
        c.reach = (c.reach || 0) + dt * 9;
        pos.y += Math.min(left, c.v * (0.72 + 0.42 * Math.sin(c.reach)) * dt);
        return;
      }
    }
    c.from ??= { x: pos.x, y: pos.y, z: pos.z };
    const up = c.y + 0.02 - c.from.y, dur = 0.26 + 0.16 * Math.max(0, up);
    c.t = Math.min(1, (c.t || 0) + dt / dur);
    // the feet clear the edge before the body goes over it
    const rise = Math.min(1, c.t / 0.72), ky = 1 - (1 - rise) * (1 - rise), over = Math.max(0, (c.t - 0.35) / 0.65), kx = over * over * (3 - 2 * over);
    pos.y = c.from.y + up * ky + Math.sin(c.t * Math.PI) * 0.06;
    pos.x = c.from.x + (c.x - c.from.x) * kx; pos.z = c.from.z + (c.z - c.from.z) * kx;
    if (c.t >= 1) {
      this.climb = null; this.vy = 0; this.grounded = true;
      const sp = len > 0.01 ? 3 : 0; this.vel.x = c.dx * sp; this.vel.z = c.dz * sp;             // and you carry on
    }
  }

  _tick(dt) {
    const k = this.keys, pos = this.pos, vel = this.vel;
    let f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    let s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    if (this.stick.id != null) { f = -this.stick.y; s = this.stick.x; }
    if (!this.enabled) f = s = 0;
    const len = Math.hypot(f, s);
    this.moving = len > 0.01 ? 1 : 0;
    this._eye(dt);
    if (this.seat) { this._sitting(dt, len); return; }
    if (this.climb) { this._climbing(dt, len); return; }

    // the water: up to your shins you're slower; out of your depth you swim
    const surf = waterAt(pos.x, pos.z, pos.y), g0 = heightAt(pos.x, pos.z, pos.y);
    this.depth = surf == null ? 0 : Math.max(0, surf - pos.y);
    this.swimming = surf != null && surf - g0 > 1.2 && pos.y < surf - 0.9;
    this.running = len > 0.01 && (k.has('ShiftLeft') || k.has('ShiftRight') || len > 0.95 && this.stick.id != null);
    const top = (this.running ? 8 : 4.2) * (this.swimming ? 0.5 : this.depth > 0.1 ? 0.65 : 1) * (this.grounded ? 1 - 0.38 * brushAt(pos.x, pos.z, pos.y) : 1);

    // You have weight: you gather speed over a few steps and slow over a couple, and in the air you keep
    // the speed you left with and can only lean.
    const [ux, uz] = this._dir(f, s), go = Math.min(1, len) * top;
    const grip = this.swimming ? 3 : !this.grounded ? 1.8 : len > 0.01 ? 11 : 13;
    if (len > 0.01 || this.grounded || this.swimming) { const e = 1 - Math.exp(-grip * dt); vel.x += (ux * go * (len > 0.01) - vel.x) * e; vel.z += (uz * go * (len > 0.01) - vel.z) * e; }
    const v = Math.hypot(vel.x, vel.z);
    if (v > 0.02) {
      const bx = pos.x, bz = pos.z;
      this._step(vel.x * dt, vel.z * dt);
      // what you ran into takes the speed that went into it; along it you keep going
      const wx = (pos.x - bx) / dt, wz = (pos.z - bz) / dt, w = Math.hypot(wx, wz), kk = w > v ? v / w : 1;
      vel.x = wx * kk; vel.z = wz * kk;
      // stopped by something? Space climbs it; on a phone (no Space) and out of the water, pushing is enough
      const want = len > 0.01 ? go : 0;
      this.push = want && wx * ux + wz * uz < want * 0.3 ? this.push + dt : 0;
      if (this.push > 0.12 && (k.has('Space') || this.swimming || this.touch && this.push > 0.4)) { if (this.tryClimb(ux, uz)) return; }
      else if (this.push > 0.6 && !this.hinted && this._climbable(ux, uz)) { this.hinted = true; this.onHint(); }
    } else { vel.x = vel.z = 0; this.push = 0; }

    if (this.swimming) {                                       // afloat, bobbing
      this.bob = (this.bob || 0) + dt;
      if (this.want > 0) { this.vy = 2.2; this.want = 0; }
      const want = surf - 1.38 + Math.sin(this.bob * 1.7) * 0.04;
      this.vy += ((want - pos.y) * 9 - this.vy * 4) * dt;
      pos.y = Math.max(g0, pos.y + this.vy * dt); this.grounded = false; this.fast = 0;
      return;
    }

    const g = heightAt(pos.x, pos.z, pos.y);
    this.coyote = this.grounded ? 0.1 : Math.max(0, this.coyote - dt);
    if (this.want > 0 && this.coyote > 0) { this.vy = 5.9; this.want = 0; this.coyote = 0; this.grounded = false; this.held = true; }
    this.want = Math.max(0, this.want - dt);
    if (this.vy <= 0 && (g > pos.y || this.grounded && pos.y - g < 0.5)) {
      // on the ground: your feet are on the step at once and your eyes follow (`lag`)
      if (this.fast > 3) this.dip = Math.max(this.dip - this.fast * 0.32, -3.4);                   // knees bend as you land
      this.lag = THREE.MathUtils.clamp(this.lag + pos.y - g, -0.6, 0.6);
      pos.y = g; this.vy = 0; this.fast = 0; this.grounded = true;
    } else {
      // up on a push, down heavier; let go of Space early for a small hop
      if (!k.has('Space')) this.held = false;
      this.vy = Math.max(-45, this.vy - (this.vy > 0 ? (this.held || this.touch ? 16 : 30) : 24) * dt);
      this.fast = Math.max(0, -this.vy);
      pos.y = Math.max(g, pos.y + this.vy * dt);
      if (this.vy > 0) { const c = ceilingAt(pos.x, pos.z, pos.y - 0.2) - EYE - 0.12; if (pos.y > c) { pos.y = Math.max(g, c); this.vy = 0; } }   // mind your head
      this.grounded = pos.y === g && this.vy <= 0;
      if (this.grounded) { if (this.fast > 3) this.dip = Math.max(this.dip - this.fast * 0.32, -3.4); this.vy = 0; this.fast = 0; }
    }
    if (g < -500) {                                            // over the edge: clear of the rock, and down
      const dx = pos.x - ISLAND_C.x, dz = pos.z - ISLAND_C.z, l = Math.hypot(dx, dz) || 1;
      if (pos.y < 0) { pos.x += (dx / l) * dt * 5; pos.z += (dz / l) * dt * 5; }
      if (pos.y < -150) { const { x, z } = this.safe; this.onFall(); this._place(x, z); this.yaw = Math.atan2(x - ISLAND_C.x, z - ISLAND_C.z); this.pitch = 0; }
    } else if (this.grounded && pos.y > -0.5 && !channel(pos.x, pos.z) && [[4, 0], [-4, 0], [0, 4], [0, -4]].every(([a, b]) => onLand(pos.x + a, pos.z + b))) this.safe = { x: pos.x, z: pos.z };
  }

  // Your eyes: they catch up with a step, sink a little on landing, sway with your stride and widen as you run.
  _eye(dt) {
    this.lag *= Math.exp(-dt * 13);
    this.dip += (-this.sink * 210 - this.dip * 22) * dt; this.sink += this.dip * dt;               // (a damped spring)
    const v = Math.hypot(this.vel.x, this.vel.z), on = this.grounded && !this.climb && !this.calm ? Math.min(1, v / 3) : 0;
    this.sway += (on - this.sway) * Math.min(1, dt * 8);
    this.stride += v * dt * (this.running ? 1.75 : 2.25);
    this.wide += ((this.running && v > 5 && !this.calm ? 1 : 0) - this.wide) * Math.min(1, dt * 5);
  }

  _step(mx, mz) {
    const { x, y, z } = this.pos;
    const try1 = (dx, dz) => {
      const p = { x: x + dx, z: z + dz }, l = Math.hypot(dx, dz);
      if (l < 1e-6) return false;
      resolve(p, RADIUS, y);
      if (heightAt(p.x, p.z, y) - y > STEP) return false;
      // (a table, a wall or a roof unit with no collider of its own; not when you're already in one)
      if (lowTop(p.x + (dx / l) * RADIUS, p.z + (dz / l) * RADIUS, y) != null && lowTop(x, z, y) == null) return false;
      this.pos.x = p.x; this.pos.z = p.z;
      return true;
    };
    if (!try1(mx, mz)) { if (!try1(mx, 0)) try1(0, mz); }
  }
}
