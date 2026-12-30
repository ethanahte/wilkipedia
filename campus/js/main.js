// Wilcox campus in 3D, drawn like an illustration (三渲二).
//
// Boot: renderer → textures and materials → ground → buildings → landmarks →
// quad → props → life → room plates → merge everything into a few hundred
// meshes → first frame. Each step updates the loading bar.
//
// For the wiki:
//   ?room=B107              lands you in front of room B107
//   ?view=aerial            starts in the air
//   window.WilcoxCampus.onRoomSelect = (id) => {…}   replaces the default room card
//   window.WilcoxCampus.goToRoom('R204')

import * as THREE from 'three';
import { Pace } from './pace.js';
import { makeInteract } from './interact.js';
import { shuffleSprays } from './nature.js';
import { World, distToLine, inPoly } from './geo.js';
import { makeTextures, makeMaterials, setAniso, setHardLight, SUN_VIEW, DAY as DAYLIGHT, PIXEL, REAL, PHOTO, loadPhotos, GI, loadLight } from './toon.js';
import { buildGround } from './ground.js';
import { buildBuildings } from './buildings.js';
import { buildLandmarks } from './landmarks.js';
import { buildScience } from './science.js';
import { buildPortables } from './portables.js';
import { buildQuad } from './quad.js';
import { buildProps } from './props.js';
import { makeSky, makeClouds, makeBirds, makeFlags, makeLeaves, makeRain, makeRipples, makeLightCones, SUN, HORIZON } from './life.js';
import { makeSound } from './sound.js';
import { LIGHTS } from './lights.js';
import { NIGHT as NIGHT_K, MOON, LAMPS } from './night.js';
import { Controls } from './controls.js';
import { queueFloors, indexFloors, waterAt } from './collide.js';
import { buildWater, waterNear } from './water.js';
import { buildLawn } from './lawn.js';
import { loadRooms, rooms, byId, makeHighlight, placeHighlight, standFor } from './rooms.js';
import { Post } from './post.js';
import { Hud } from './hud.js';
import { clipToIsland, buildIsland, buildSolidIsland, heroPoints, PT, WAKE } from './island.js';
// on the home page the island is two: its particles for the hero's camera (layer 1) and a solid island for flying
// and walking (layer 0), so once you're in there are no particles at all (Ethan)
const both = (a, b) => ({ mats: a.mats, under: b.under, update(dt) { a.update(dt); b.update(dt); } });
import { makeFlow } from './flow.js';
import { SEASON, LOOK, WINTER, SNOW_K, setSeason, showSeason, drawSeason } from './season.js';
import { BUILDINGS, QUAD, TRACK, FIELDS, CREEK, ROADS, CAMPUS, ISLAND, ISLAND_C, WORLD } from './layout.js';

const ROOT = document.body.dataset.root || '../';
const QKEY = 'wilcox-campus-quality';
const ISLAND_MIST = [-70, -230, 0.6], SLAB_MIST = [-0.5, -13, 0.92];   // where the underside fades into the mist (post.js)
const params = new URLSearchParams(location.search);
const hud = new Hud(document.body);
// ?hero: the home page's background (Ethan 2026-12-12). No buttons, no keys, no zoom; a drag turns
// the island, a click asks the page to fly in (the page answers with postMessage 'enter' / 'exit').
const HERO = params.has('hero');
if (HERO) document.body.classList.add('hero');
clipToIsland();

function autoQuality() {
  try { const q = localStorage.getItem(QKEY); if (q) return q; } catch { /* storage off */ }
  const phone = matchMedia('(pointer: coarse)').matches;
  if (phone) return (navigator.hardwareConcurrency || 4) >= 8 ? 'medium' : 'low';
  return 'high';
}
const DPR = { high: 1.75, medium: 1.5, low: 1 };
const SHADOW = { high: 4096, medium: 1024, low: 0 };

// Let the loading bar paint between steps (with a timer fallback: background tabs don't run rAF).
const tick = () => new Promise((r) => { let done = false; const go = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(go); setTimeout(go, 60); });

async function boot() {
  const canvas = document.getElementById('view');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  } catch (e) { hud.fail(e); return; }
  renderer.setClearColor(HORIZON);
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  let quality = autoQuality();
  if (HERO && quality === 'high') quality = 'medium';   // behind a page: lighter until you go in

  const scene = new THREE.Scene();
  // haze: distance melts into the pale horizon, as in a painted background
  scene.fog = new THREE.FogExp2(HORIZON, 0.0021);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.15, 7000);   // far: the aerial long lens sits ~2 km out

  // light: sky + ground bounce, and one warm afternoon sun that follows you with its shadows
  // warm sun; the sky light is a lavender blue, which is the colour every shadow takes on
  const hemi = new THREE.HemisphereLight('#a9bdf0', '#d8c7a6', 1.85);
  const sun = new THREE.DirectionalLight('#fff0d4', 2.3);
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.06;
  const sc = sun.shadow.camera; sc.left = -75; sc.right = 75; sc.top = 75; sc.bottom = -75; sc.near = 1; sc.far = 400;
  scene.add(hemi, sun, sun.target);

  // Nearest first, the ground last of all, so what's hidden is never painted (every merged mesh sits at the origin, so three.js
  // can't tell them apart by itself). It makes no difference on a Mac's own chip; most others do paint what gets covered.
  let sortAt = 0; const _s = new THREE.Vector3();
  const farOf = (o) => {
    const u = o.userData; if (u.sortAt === sortAt) return u.sortD; u.sortAt = sortAt;
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (u.ground === undefined) u.ground = groundMeshes.includes(o);
    return u.sortD = (u.ground ? 1e5 : 0) + Math.max(0, _s.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld).distanceTo(camera.position) - g.boundingSphere.radius);
  };
  renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || farOf(a.object) - farOf(b.object) || a.id - b.id);

  const post = new Post(renderer);
  const LEAVES = { high: 1, medium: 0.75, low: 0.5 };          // how much of every plant's foliage is drawn
  // The photographed materials (campus/tex, 2.4 MB) come once the campus is up; on the home page only when someone flies in.
  // Low quality never fetches them.
  let photos = 0, photosNow = false, light = 0;
  const wantPhotos = () => { photosNow = true; if (quality !== 'low' && !photos) { photos = 1; Promise.all([loadPhotos(), loadLight().then(() => { light = 1; }, () => {})]).then(() => { photos = 2; }, () => { photos = 0; }); } };
  const pace = new Pace();
  const setScale = (k) => { const d = Math.min(DPR[quality], devicePixelRatio || 1) * k; renderer.setPixelRatio(d); post.setSize(Math.max(1, innerWidth), Math.max(1, innerHeight), d); };
  const applyQuality = (q, { save = true } = {}) => {
    quality = q; pace.reset();
    if (save) { try { localStorage.setItem(QKEY, q); } catch { /* ok */ } }
    const dpr = Math.min(DPR[q], devicePixelRatio || 1);
    renderer.setPixelRatio(dpr);
    renderer.shadowMap.enabled = SHADOW[q] > 0;
    sun.castShadow = SHADOW[q] > 0;
    if (SHADOW[q]) { sun.shadow.mapSize.set(SHADOW[q], SHADOW[q]); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    post.quality = q;
    lawn?.count(q);
    thin(q);
    post.setSize(Math.max(1, innerWidth), Math.max(1, innerHeight), dpr);
    scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    hud.setQuality(q);
    if (photosNow) wantPhotos();
  };

  // ── build the world, step by step ──
  const steps = [];
  const airLeaves = () => { if (leaves) { scene.remove(leaves); leaves.geometry.dispose(); leaves.material.dispose(); leaves.dispose(); } leaves = makeLeaves((quality === 'low' ? 50 : 110) * (WINTER ? 6 : SEASON === 'summer' ? 1 : 2)); scene.add(leaves); };
  // what isn't the same all year (season.js): crowns, litter, paint under snow, roses; drawn again for another season
  let plants = null;
  const growPlants = async (rest) => { const V = new World(), g = new THREE.Group(); await drawSeason(V, rest); for (const m of V.meshes(M, g)) { if (m.name.startsWith('foliage')) shuffleSprays(m.geometry); if (rest) await rest(); } return g; };
  const thin = (q) => scene.traverse((o) => { const n = o.geometry?.userData.sprays; if (n) o.geometry.setDrawRange(0, Math.round((n / 12) * LEAVES[q]) * 12); });
  const W = new World();
  let T, M;
  const fontFamily = 'Newsreader';
  steps.push(['Mixing the paint', async () => {
    try { await document.fonts.load('600 64px Newsreader'); } catch { /* fall back to Georgia */ }
    T = makeTextures(); M = makeMaterials(T);
  }]);
  let groundMeshes = [], ground = null;
  steps.push(['Pouring the concrete', () => {
    const before = scene.children.length;
    ground = buildGround(scene, quality === 'low' ? 0.6 : quality === 'high' ? 1.5 : 1);
    groundMeshes = scene.children.slice(before);
  }]);
  steps.push(['Raising the buildings', () => buildBuildings(W)]);
  const decals = new THREE.Group(); scene.add(decals);
  steps.push(['Hanging the signs', () => buildLandmarks(W, decals, fontFamily)]);
  steps.push(['Opening the labs', () => buildScience(W, decals)]);
  steps.push(['Setting down the portables', () => buildPortables(W, decals)]);
  steps.push(['Planting the cedar', () => buildQuad(W, decals)]);
  steps.push([HERO ? 'Raising the island' : 'Filling in the neighbourhood', () => { buildProps(W, scene, quality, M); water = buildWater(scene); lawn = buildLawn(scene); island = HERO ? both(buildIsland(scene), buildSolidIsland(scene, M)) : null; }]);
  let island = null, water = null, lawn = null;
  let sky, clouds, birds, flags, leaves, rain, ripples, cones;
  steps.push(['Letting the clouds in', () => {
    sky = makeSky(); scene.add(sky);
    clouds = makeClouds(quality === 'low' ? 9 : 16); scene.add(clouds);
    birds = makeBirds(); scene.add(birds);
    flags = makeFlags(); scene.add(flags);
    airLeaves();
    rain = makeRain(quality === 'low' ? 4000 : 9000); scene.add(rain);
    ripples = makeRipples(); scene.add(ripples);
    LAMPS.build(LIGHTS, WORLD);
    cones = makeLightCones(LIGHTS); scene.add(cones);
  }]);
  const roomsGroup = new THREE.Group(); scene.add(roomsGroup);
  steps.push(['Numbering the rooms', async () => { try { await loadRooms(`${ROOT}data/map.json`, roomsGroup); } catch (e) { console.warn('rooms', e); } }]);
  let merged = null;
  steps.push(['Merging it all', async () => { scene.add(plants = await growPlants()); const g = merged = new THREE.Group(); W.build(M, g); g.children.forEach((m) => { if (m.name.startsWith('foliage')) shuffleSprays(m.geometry); }); scene.add(g); queueFloors(g.children); }]);

  try {
    for (let i = 0; i < steps.length; i++) {
      hud.progress(i / steps.length, steps[i][0] + '…');
      await tick();
      await steps[i][1]();
    }
  } catch (e) { console.error(e); hud.fail(e); return; }

  applyQuality(quality);
  const controls = new Controls(camera, canvas, groundMeshes);
  const highlight = makeHighlight(); scene.add(highlight);
  hud.drawMap();

  // ── time of day and weather ──
  // A golden after-school afternoon is the showcase (the anime slice-of-life
  // look, with sunbeams); night and rain are one key away. Only a choice the
  // viewer makes is saved (key v2: the old key saved every boot's default).
  const TKEY = 'wilcox-campus-sky2';
  let env = { night: false, rain: false };
  if (HERO) env.night = params.get('hero') === 'night';
  else try { Object.assign(env, JSON.parse(localStorage.getItem(TKEY)) || {}); } catch { /* defaults */ }
  // soft pastel daylight: a peachy-pink sky fill (every shadow goes warm mauve) and a gentle sun
  const DAY = { hemi: ['#f0cfc4', '#e3cdb0', 2.35], sun: ['#fff0dc', 2.05], fog: '#f6dccb', density: 0.0022 };
  const DAYS = [{ ...DAY }, { hemi: ['#dfe0f2', '#dfe1ea', 2.45], sun: ['#fff6ea', 2.0] }];   // cooler, so the snow reads white
  // just after sunset: a blue sky that still lights everything, and the moon's shadows (night.js)
  const NIGHT = { hemi: ['#7f97cf', '#6d6170', 0.85], sun: ['#b9c8ff', 1.0], fog: '#59607f', density: 0.0024 };
  // the natural look (REAL in toon.js): one low, strong, warm sun and a much dimmer blue sky, so shadows are really dark
  const REAL_DAY = { hemi: ['#b3c0d2', '#97897a', 1.35], sun: ['#ffcb8c', 6.2], fog: '#dccfba', density: 0.0019 };
  const REAL_DAYS = [{ ...REAL_DAY }, { hemi: ['#b4c6e0', '#a7a9b0', 1.25], sun: ['#ffdcb0', 4.6], fog: '#d9d5cd' }];
  const seasonLight = () => { Object.assign(DAY, DAYS[+WINTER]); Object.assign(REAL_DAY, REAL_DAYS[+WINTER]); };
  seasonLight();
  // the pixel style's daylight: a clear blue summer day, bright sun, hard shadows
  const PIXEL_DAY = { hemi: ['#d4ddef', '#dccfae', 1.75], sun: ['#fff4dc', 2.7], fog: '#86b1ea', density: 0.0015 };
  // Two looks: 'diorama' (the soft peach miniature) and 'pixel' (pixel art, like
  // Summerhouse). Remembered once the viewer picks one.
  const SKEY = 'wilcox-campus-style';
  let style = 'diorama';
  try { if (localStorage.getItem(SKEY) === 'pixel') style = 'pixel'; } catch { /* default */ }
  const CLOUD_TONES = {
    diorama: ['#fff4ec', '#f0d0c8', '#dcb0b0'],
    pixel: ['#ffffff', '#d9e5f8', '#a8bde4'],
  };
  const applyStyle = () => {
    const px = style === 'pixel';
    post.setPixel(px);
    PIXEL.value = px ? 1 : 0; REAL.value = px ? 0 : realK; sky.material.uniforms.real.value = REAL.value;
    setHardLight(px);
    sky.material.uniforms.pixel.value = px ? 1 : 0;
    const [l, m, d] = CLOUD_TONES[style];
    const cu = clouds.children[0]?.material.uniforms;
    if (cu) { cu.lit.value.set(l); cu.mid.value.set(m); cu.deep.value.set(d); }
    document.body.dataset.style = style;
    hud.setStyle(style);
  };
  // the light between the painted look (0: the home page's island from the air) and the natural one (1)
  let realK = HERO ? 0 : 1;
  const mix2 = (a, b, k) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString(), num = (a, b, k) => a + (b - a) * k;
  const natural = (k) => ({ hemi: [mix2(DAY.hemi[0], REAL_DAY.hemi[0], k), mix2(DAY.hemi[1], REAL_DAY.hemi[1], k), num(DAY.hemi[2], REAL_DAY.hemi[2], k)],
    sun: [mix2(DAY.sun[0], REAL_DAY.sun[0], k), num(DAY.sun[1], REAL_DAY.sun[1], k)], fog: mix2(DAY.fog, REAL_DAY.fog, k), density: num(DAY.density, REAL_DAY.density, k) });
  const setReal = (k) => { realK = k; REAL.value = style === 'pixel' ? 0 : k; sky.material.uniforms.real.value = REAL.value; applyEnv(); };
  // nk: 0 day … 1 night. It glides, so evening falls instead of being switched on; half way, the light passes from the
  // setting sun to the rising moon (at nothing, so no shadow jumps).
  let nk = env.night ? 1 : 0;
  const lightDir = new THREE.Vector3();
  const applyLight = () => {
    const D = style === 'pixel' ? PIXEL_DAY : natural(realK), N = NIGHT, k = nk, wet = env.rain;
    hemi.color.set(D.hemi[0]).lerp(_c.set(N.hemi[0]), k); hemi.groundColor.set(D.hemi[1]).lerp(_c.set(N.hemi[1]), k); hemi.intensity = lerp(D.hemi[2] * (wet ? 0.8 : 1), N.hemi[2], k);
    const moon = k > 0.5, S = moon ? N : D; sun.color.set(S.sun[0]); sun.intensity = S.sun[1] * (wet ? 0.55 : 1) * Math.abs(1 - 2 * k); lightDir.copy(moon ? MOON : SUN);
    const day = _c.set(D.hemi[0]).multiplyScalar(D.hemi[2]), r0 = day.r, g0 = day.g, b0 = day.b, nt = _c.set(N.hemi[0]).multiplyScalar(N.hemi[2]);
    GI.k.value.set(lerp(1, nt.r / r0, k), lerp(1, nt.g / g0, k), lerp(1, nt.b / b0, k));      // the light worked out beforehand, turned to evening
    scene.fog.color.set(wet ? '#c3ccd6' : D.fog).lerp(_c.set(wet ? '#474c60' : N.fog), k);
    renderer.setClearColor(scene.fog.color);
    sky.material.uniforms.night.value = NIGHT_K.value = k; sky.material.uniforms.aloft.value = HERO ? 1 - realK : 0;
    M.glow.color.setScalar(1 + 2.2 * k);
    cones.userData.set(k * (wet ? 0.2 : 0.07));
    DAYLIGHT.value = lerp(wet ? 0.25 : 1, 0, k);
  };
  const _c = new THREE.Color();
  const applyEnv = () => {
    if (!booted) nk = env.night ? 1 : 0;
    applyLight();
    sky.material.uniforms.overcast.value = env.rain ? 1 : 0;
    clouds.visible = !env.rain;
    for (const g of groundMeshes) if (g.material.color) g.material.color.setScalar(env.rain ? 0.82 : 1);
    document.body.dataset.night = env.night ? '1' : '0';
    document.body.dataset.rain = env.rain ? '1' : '0';
    hud.setEnv(env);
  };
  const saveEnv = () => { if (HERO && !entered) return; try { localStorage.setItem(TKEY, JSON.stringify(env)); } catch { /* ok */ } };
  let entered = false;
  const toggleNight = () => { env.night = !env.night; applyEnv(); saveEnv(); };
  const toggleRain = () => { env.rain = !env.rain; applyEnv(); saveEnv(); };
  // rain sound and music (sound.js): made in code, off until the viewer turns them on
  const sound = makeSound();
  hud.setSound(sound.prefs);
  const toggleStyle = () => {
    style = style === 'pixel' ? 'diorama' : 'pixel';
    try { localStorage.setItem(SKEY, style); } catch { /* ok */ }
    applyStyle(); applyEnv();
  };

  // start: the campus as a diorama, turning slowly; ?room= or Walk takes you in
  controls.setWalk(-9.5, -67, Math.atan2(17, -13), 0.02);   // on the drive, looking at the flag and the front office (clear of the flag's flower bed)
  controls.mode = 'fly';
  const HERO_ORBIT = { tx: 70, tz: 105, dist: 780, el: 0.3, az: 0.75 };
  Object.assign(controls.orbit, HERO ? HERO_ORBIT : { tx: 75, tz: 78, dist: 440, el: 0.6, az: 0.75 });
  controls.hero = HERO;
  controls.autoRotate = true;
  controls.onModeChange = (m) => {
    hud.setMode(m); if (m !== 'walk') hud.tip(null);
    if (entered && m === 'walk') document.body.classList.remove('hero', 'entering');   // landed: the controls come back
  };
  controls.onHint = () => hud.toast('Press Space to climb.', 2600);
  controls.onFall = () => {
    canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-out' });
    hud.toast(HERO ? 'You fell off the island.' : 'You fell off the edge.', 2600);
  };
  hud.setMode('fly');

  // ── rooms: hover, click, ?room= ──
  const roomHref = (id) => `${ROOT}map/#${encodeURIComponent(id)}`;
  const api = window.WilcoxCampus = window.WilcoxCampus || {};
  let booted = false;
  const selectRoom = (r) => {
    if (typeof api.onRoomSelect === 'function') { api.onRoomSelect(r.id, r); return; }
    hud.roomCard(r, roomHref(r.id));
  };
  const goToRoom = (id) => {
    const r = byId.get(String(id).toUpperCase());
    if (!r) { hud.toast(`Couldn’t find room ${id} on the campus map.`); return false; }
    const s = standFor(r);
    controls.setWalk(s.x, s.z, s.yaw, s.pitch);
    if (controls.mode === 'fly' && !booted) { controls.mode = 'walk'; controls.autoRotate = false; }
    else if (controls.mode !== 'walk') controls.landAt(controls.pos.x, controls.pos.z, s.yaw);
    placeHighlight(highlight, r);
    selectRoom(r);
    return true;
  };
  api.goToRoom = goToRoom;
  api.setTime = (t) => { env.night = t === 'night'; applyEnv(); saveEnv(); };
  api.setRain = (on) => { env.rain = !!on; applyEnv(); saveEnv(); };
  api.setStyle = (s) => { if ((s === 'pixel') !== (style === 'pixel')) toggleStyle(); };
  // Another season, where you stand (Ethan 2026-12-27: it used to load the whole page again). The new season is drawn a few
  // milliseconds at a time behind the one you're looking at, then shown all at once, and the snow settles or melts.
  let wanted = SEASON, turning = false;
  api.setSeason = async (s) => {
    wanted = s; hud.setSeason(s);
    if (turning) return;                                 // (picked again meanwhile: that one comes next)
    turning = true;
    try {
      while (wanted !== SEASON) {
        const was = WINTER; setSeason(wanted);
        const rest = () => new Promise((r) => setTimeout(r, 0));
        await ground.repaint(rest);
        const g = await growPlants(rest);
        scene.remove(plants); for (const m of plants.children) m.geometry.dispose();
        scene.add(plants = g); showSeason(); ground.show(); airLeaves(); thin(quality);
        seasonLight(); applyEnv();
        LAMPS.build(LIGHTS, WORLD);                      // the lamps' shadows: bare trees throw others
        if (was !== WINTER && light) loadLight().catch(() => {});
        shadowDirty = true; pace.reset(); stir();
      }
    } finally { turning = false; }
  };
  hud.setSeason(SEASON);
  api.setQuality = applyQuality;
  api.rooms = () => rooms.map((r) => r.id);

  const ray = new THREE.Raycaster(); ray.far = 60;
  const plates = () => roomsGroup.children[0];
  let hover = null, mouse = new THREE.Vector2(0, 0), mouseSeen = false;
  addEventListener('pointermove', (e) => { mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); mouseSeen = true; });
  const pick = () => {
    if (controls.mode !== 'walk' || !plates()) return null;
    ray.setFromCamera(controls.locked || !mouseSeen ? new THREE.Vector2(0, 0) : mouse, camera);
    const hit = ray.intersectObject(plates(), false)[0];
    return hit ? rooms[Math.floor(hit.faceIndex / 2)] : null;
  };
  canvas.addEventListener('click', () => {
    if (controls.mode !== 'walk' || hud.busy) return;   // (a click beside the menu only closes it)
    const r = pick();
    if (r) { selectRoom(r); document.exitPointerLock?.(); return; }
    if (!controls.locked && !controls.touch && !hud.big) controls.requestLock();
  });
  addEventListener('keydown', (e) => {
    if (controls.hero) return;
    if (e.target.closest?.('input, textarea')) { if (e.key === 'Escape') hud.closeBig(); return; }
    if (e.code === 'KeyF') toggleFly();
    else if (e.code === 'KeyH') document.body.classList.toggle('hide-ui');
    else if (e.code === 'KeyN') toggleNight();
    else if (e.code === 'KeyR') toggleRain();
    else if (e.code === 'KeyP') toggleStyle();
    else if (e.code === 'Space' && !e.repeat && controls.mode === 'walk') controls.jump();
    else if (/^Digit[1-6]$/.test(e.code)) goToSpot(+e.code.slice(5) - 1);
    else if (e.code === 'KeyM') toggleMap();
    else if ((e.code === 'KeyE' || e.code === 'Enter') && !e.repeat && !hud.busy && !e.target.closest?.('button, a')) { if (hover) selectRoom(hover); else useIt(); }
    else if (e.code === 'Escape') hud.close();
  });
  // doors, gates, benches, fountains (interact.js): E, or a tap on the line that says so
  const things = makeInteract({ scene, mats: M, meshes: merged.children, decals, controls, sound, dirty: () => { shadowDirty = true; } });
  const useIt = () => { if (controls.mode === 'walk' && things.use()) hud.act(things.now); };
  hud.onAct = useIt;
  let strideN = 0;
  const toggleFly = () => {
    if (controls.mode === 'walk') controls.flyUp();
    else if (controls.mode === 'fly') {
      const far = controls.orbit.dist > 450;
      far ? controls.landAt(-24, -12, Math.atan2(24, 14)) : controls.landAt(controls.orbit.tx, controls.orbit.tz);
    }
  };
  const toggleMap = () => {
    if (hud.big) { hud.closeBig(); return; }
    document.exitPointerLock?.();
    const p = controls.mode === 'fly' ? { x: controls.orbit.tx, z: controls.orbit.tz } : controls.pos;
    hud.openBig(p.x, p.z, controls.yaw);
  };
  hud.onJump = (x, z) => {
    if (controls.mode === 'fly') { controls.orbit.tx = x; controls.orbit.tz = z; }
    else controls.landAt(x, z);
  };
  hud.onRoomSearch = (id) => { if (goToRoom(id)) hud.closeBig(); };

  // Size everything from the window; a tab that opened in the background can
  // report 0×0 at first, so never divide by zero.
  const onResize = () => {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    post.setSize(w, h, renderer.getPixelRatio());
  };
  addEventListener('resize', onResize);
  onResize();

  // ── numbered viewpoints (keys 1–6), and the name of where you are ──
  const SPOTS = [
    ['The quad', -24, -12, 0, 2],
    ['Front of school', -30, -92, -40, -74],
    ['Building B', -40, 20, -56, 8],
    ['Main gym', 146, -60, 122, -30],
    ['Stadium', 204, 88, 240, 88],
    ['Calabazas Creek', CREEK.x, -55.6, CREEK.x, 20],
  ];
  const goToSpot = (i) => {
    const s = SPOTS[i]; if (!s) return;
    if (controls.mode === 'walk') { controls.setWalk(s[1], s[2], Math.atan2(-(s[3] - s[1]), -(s[4] - s[2])), 0.04); }
    else controls.landAt(s[1], s[2], Math.atan2(-(s[3] - s[1]), -(s[4] - s[2])));
  };
  hud.bind({
    onFly: toggleFly, onMap: toggleMap, onQuality: (q) => applyQuality(q),
    onStyle: (s) => api.setStyle(s), onTime: (t) => api.setTime(t), onRain: (on) => api.setRain(on), onSeason: (s) => api.setSeason(s),
    onSfx: (on) => { sound.setSfx(on); hud.setSound(sound.prefs); }, onMusic: (on) => { sound.setMusic(on); hud.setSound(sound.prefs); },
    spots: SPOTS.map((s) => s[0]), onGo: (i) => goToSpot(i),
    onHelp: () => { hud.help(true); document.exitPointerLock?.(); },
  });

  const where = (x, z) => {
    if (x > QUAD.x0 && x < QUAD.x1 && z > QUAD.z0 && z < QUAD.z1) return 'The quad';
    let best = null, bd = 8;   // the nearest building within 8 m
    for (const bb of BUILDINGS) {
      if (!bb.name) continue;
      const xs = bb.poly.map((q) => q[0]), zs = bb.poly.map((q) => q[1]);
      const d = Math.hypot(Math.max(Math.min(...xs) - x, 0, x - Math.max(...xs)), Math.max(Math.min(...zs) - z, 0, z - Math.max(...zs)));
      if (d < bd) { bd = d; best = bb; }
    }
    if (best) return best.name;
    if (distToLine(x, z, CREEK.pts) < 14 && !(z > CREEK.culvert[0] && z < CREEK.culvert[1])) return 'Calabazas Creek';
    if (Math.abs(x - TRACK.x) < 50 && Math.abs(z - TRACK.z) < 92) return 'Stadium';
    for (const r of ROADS) if (r.name && distToLine(x, z, r.pts) < r.w / 2 + 3) return r.name;
    if (!inPoly(x, z, CAMPUS)) return 'Santa Clara';
    if (z > 84 && x > -12) return 'The fields';
    return 'Wilcox High School';
  };
  let placeName = '';

  // ── the loop ──
  const clock = new THREE.Clock();
  let burst = null, hp = null, warm = null;
  // the cursor, for the particles (a particle portrait: they part round it)
  const cur = { at: new THREE.Vector2(9, 9), last: new THREE.Vector2(9, 9), on: false, moved: false, wakeT: 0, wakeAt: new THREE.Vector3() };
  const flow = makeFlow(); PT.uFlow.value = flow.tex;
  canvas.addEventListener('pointermove', (e) => {
    const b = canvas.getBoundingClientRect();
    cur.at.set(((e.clientX - b.left) / b.width) * 2 - 1, -(((e.clientY - b.top) / b.height) * 2 - 1));
    if (!cur.on) cur.last.copy(cur.at);
    cur.on = true;
  });
  canvas.addEventListener('pointerleave', () => { cur.on = false; });
  let t = 0, pickT = 0, mapT = 0, running = 0, tilt = 0, shadowKey = '', shadowAge = 0, shadowDirty = false, paused = false, heroShift = HERO ? 1 : 0, idle = 0;
  const HERO_DPR = [1.25, 1, 0.85, 0.75];
  let heroDt = 0.016, heroT = 0;
  const _focus = new THREE.Vector3();
  const lightRight = new THREE.Vector3(), lightUp = new THREE.Vector3();
  const smooth = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;
  function frame(dt) {
    t += dt;
    if (SNOW_K.value !== +WINTER) SNOW_K.value += Math.sign(+WINTER - SNOW_K.value) * Math.min(Math.abs(+WINTER - SNOW_K.value), dt / 1.6);
    controls.update(dt);
    island?.update(dt);
    if (camera.layers.isEnabled(0)) {
      if (controls.mode !== 'fly') indexFloors(4);          // what you can stand on, a little each frame on the way in
      const q = controls.pos, on = controls.mode === 'walk', sf = on ? waterAt(q.x, q.z, q.y) : null, wet = sf != null && q.y < sf + 0.05;
      water.update(dt, { sun: lightDir, fog: scene.fog, x: q.x, z: q.z, splash: wet ? (controls.moving ? 1 : 0.25) : 0, night: nk, rain: env.rain ? 1 : 0 });
    }
    PT.uScale.value = post.h * post.dpr / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    // the air the particles sit in: the cursor stirs it, then it settles
    if (cur.on && controls.mode !== 'walk' && cur.at.distanceToSquared(cur.last) > 1e-7) cur.moved = true;
    if (cur.moved && HERO) flow.stir(cur.last, cur.at, dt, camera.aspect);
    cur.moved = false;
    cur.last.copy(cur.at);
    if (HERO) flow.step(dt);   // (only the home page's island is particles)
    // and right round the cursor, the points thin out a little
    PT.uAspect.value = camera.aspect;
    const near = cur.on && controls.mode !== 'walk' && !controls.pointers.size;
    if (near && PT.uCurK.value < 0.01) PT.uCur.value.copy(cur.at);
    PT.uCur.value.lerp(cur.at, Math.min(1, dt * 22));
    PT.uCurK.value += ((near ? 1 : 0) - PT.uCurK.value) * Math.min(1, dt * 4);
    // its wake: a point every ~1/30 s while it moves, each closing over ~0.45 s
    const Wk = PT.uWake.value;
    for (const w of Wk) w.z = Math.max(0, w.z - dt / 0.45);
    cur.wakeT += dt;
    if (near && cur.wakeT > 0.033 && Wk[0].distanceTo(cur.wakeAt.set(PT.uCur.value.x, PT.uCur.value.y, Wk[0].z)) > 0.004) {
      cur.wakeT = 0;
      for (let i = WAKE - 1; i > 0; i--) Wk[i].copy(Wk[i - 1]);
      Wk[0].set(PT.uCur.value.x, PT.uCur.value.y, 1);
    }
    PT.uWakeOn.value = Wk.some((w) => w.z >= 0.01) ? 1 : 0;
    PT.uFlowOn.value = flow.on ? 1 : 0;
    if (burst) {   // the home page's particles flying apart (in) or coming back together (out)
      burst.t += burst.smooth ? Math.min(dt, 1 / 40) : dt;
      const k = Math.min(1, Math.max(0, burst.t / burst.dur));
      // ('in': like a magnet pulling them in, slow at first, faster and faster, then together)
      const e = burst.ease === 'out' ? 1 - Math.pow(1 - k, 3) : burst.ease === 'in' ? Math.pow(k, 2.2) : k * k * (3 - 2 * k);
      const v = burst.from + (burst.to - burst.from) * e;
      if (burst.boom) PT.uBoom.value = v; else hp.mat.uniforms.uSpread.value = v;
      if (k >= 1) { const done = burst.done; burst = null; done(); }
    }
    sky.position.copy(camera.position);                   // the sky dome travels with you
    sky.userData.update(dt); clouds.userData.update(dt); birds.userData.update(dt, t); flags.userData.update(dt, t);
    const walking = controls.mode === 'walk', nw = env.night ? 1 : 0;
    if (nk !== nw) { nk += Math.sign(nw - nk) * Math.min(Math.abs(nw - nk), dt / 2.4); applyLight(); }
    leaves.userData.update(dt, t, camera.position, walking && !env.rain);
    rain.userData.update(dt, camera.position, env.rain, !walking);
    sound.update(dt, { rain: env.rain, walking, height: camera.position.y, night: env.night, water: walking ? waterNear(controls.pos.x, controls.pos.z, controls.pos.y) : null });
    ripples.userData.update(dt, walking ? controls.pos : camera.position, env.rain && walking);
    const dens = lerp(DAY.density, NIGHT.density, nk) * (env.rain ? 1.3 : 1);
    // from the air the land stays clear however far you zoom out (Ethan): thinner fog the
    // further the camera is, and no clouds once you're up above them
    const camFar = camera.position.length();
    // (`air`: 0 on foot, 1 in the air, and everything in between on the way. The haze, the lens blur, the outlines'
    // reach and the shadows all follow it, so nothing switches at either end of the flight: Ethan 2026-12-24)
    const air = controls.air, rk = HERO ? 1 - smooth(air, 0.15, 0.9) : 1;
    const pk = photos === 2 && quality !== 'low' && style !== 'pixel' ? 1 : 0; PHOTO.value += Math.sign(pk - PHOTO.value) * Math.min(Math.abs(pk - PHOTO.value), dt * 1.5);   // the photographs fade in
    const gk = light && pk && !env.rain ? REAL.value : 0; GI.on.value += Math.sign(gk - GI.on.value) * Math.min(Math.abs(gk - GI.on.value), dt * 1.5);   // the light worked out beforehand (toon.js)
    if (rk !== realK && (Math.abs(rk - realK) > 0.01 || rk === 0 || rk === 1)) setReal(rk);
    scene.fog.density = dens * Math.pow(0.11 * THREE.MathUtils.clamp(420 / Math.max(camFar, 1), 0.08, 1), air) * (post.capture ? 0.3 : 1);
    const cl = (1 - smooth(camera.position.y, 150, 250) * smooth(air, 0, 0.3)) * (1 - REAL.value);   // (the natural sky draws its own)
    clouds.userData.fade.value = cl; clouds.visible = !env.rain && cl > 0.01;
    lawn.update(dt, camera.layers.isEnabled(0) && controls.mode !== 'fly' && camera.position.y < 14, camera.position, controls.pos, controls.yaw);
    island?.under?.(controls.mode !== 'walk' || !controls.grounded || camera.position.y < -0.5);   // the rock can't be seen from on top of it
    // the sun's shadow box follows what you're looking at, snapped to its texels so edges don't crawl
    const focus = controls.pos.clone().addScaledVector(new THREE.Vector3(-Math.sin(controls.yaw), 0, -Math.cos(controls.yaw)), 30)
      .lerp(new THREE.Vector3(controls.orbit.tx, 0, controls.orbit.tz), air);
    const span = lerp(REAL.value > 0.5 ? 62 : 75, Math.min(260, controls.orbit.dist * 0.9), air);
    if (sc.right !== span) { sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.updateProjectionMatrix(); }
    lightRight.crossVectors(lightDir, new THREE.Vector3(0, 1, 0)).normalize(); lightUp.crossVectors(lightRight, lightDir).normalize();
    // (the campus stands still, so its shadows are drawn again only when their box moves on, a couple of metres at a time:
    // that was half of every frame)
    const texel = (span * 2) / (sun.shadow.mapSize.x || 1024) * (air > 0 ? 1 : 64);
    const a = Math.round(focus.dot(lightRight) / texel) * texel, b = Math.round(focus.dot(lightUp) / texel) * texel, c = focus.dot(lightDir);
    focus.copy(lightRight).multiplyScalar(a).addScaledVector(lightUp, b).addScaledVector(lightDir, c);
    sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(lightDir, 200);
    sun.target.updateMatrixWorld();
    const key = `${focus.x.toFixed(2)}|${focus.y.toFixed(2)}|${focus.z.toFixed(2)}|${span.toFixed(1)}|${sun.shadow.map ? 1 : 0}|${scene.children.length}|${camera.layers.mask}|${nk > 0.5 ? 1 : 0}`;
    renderer.shadowMap.autoUpdate = false;
    if (key !== shadowKey || ++shadowAge > 900 || shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowKey = key; shadowAge = 0; shadowDirty = false; }

    things.update(dt);
    if (walking) { const n = Math.floor(controls.stride / 6.283 + 0.25); if (n !== strideN) { strideN = n; if (controls.grounded && controls.moving) sound.step(controls.running, controls.depth > 0.1); } }
    pickT -= dt;
    if (pickT <= 0) {
      pickT = 0.07;
      const r = pick();
      hud.act(walking && !r && !hud.busy ? things.look() : null);
      if (r !== hover) { hover = r; hud.tip(r); placeHighlight(highlight, r); canvas.style.cursor = r ? 'pointer' : ''; }
    }
    mapT -= dt;
    if (mapT <= 0) {
      mapT = 0.1;
      const p = controls.mode === 'fly' ? { x: controls.orbit.tx, z: controls.orbit.tz } : controls.mode === 'walk' ? controls.pos : camera.position;
      hud.minimap(p.x, p.z, controls.mode === 'walk' ? controls.yaw : controls.orbit.az);
      const nm = controls.mode === 'walk' ? where(p.x, p.z) : 'Wilcox from above';
      if (nm !== placeName) { placeName = nm; hud.place(nm); }
    }
    // Depth precision: push the near plane out as the camera climbs. With it
    // stuck at 0.15 m, the aerial view (~640 m away) can only tell surfaces
    // ~16 cm apart, so the field's detail layer (2 cm up) and window panes
    // flicker against what's under them. Nothing stands taller than ~35 m, so
    // everything is at least (height - 35) away.
    const nearWant = Math.min(40, Math.max(0.15, (camera.position.y - 35) * 0.5));
    if (Math.abs(camera.near - nearWant) > 0.05) { camera.near = nearWant; camera.updateProjectionMatrix(); }
    const fade = lerp(420, Math.max(420, controls.orbit.dist * controls.lensK * 1.5), air);
    // tilt-shift (the miniature look) only from the air
    // (and it fades out as you zoom out, so the whole campus stays sharp: Ethan)
    // it comes in slowly, over the last part of the climb and a moment after, never all at once
    const tiltWant = smooth(air, 0.5, 1) * (1 - smooth(controls.orbit.dist, 200, 480));
    tilt += (tiltWant - tilt) * Math.min(1, dt * (tiltWant > tilt ? 1.6 : 5));
    // on the home page the island sits low, under the title; the shift eases away as you fly in
    heroShift += ((controls.hero ? 1 : 0) - heroShift) * Math.min(1, dt * 2.5);
    if (heroShift > 0.002) camera.setViewOffset(innerWidth, innerHeight, 0, -innerHeight * 0.17 * heroShift, innerWidth, innerHeight);
    else if (camera.view?.enabled) camera.clearViewOffset();
    if (controls.hero) {   // turning again a moment after a drag
      idle = controls.pointers.size ? 0 : idle + dt;
      if (idle > 2.5) controls.autoRotate = true;
    }
    sortAt++;
    camera.updateMatrixWorld();                            // (this frame's view, not last frame's)
    SUN_VIEW.value.copy(lightDir).transformDirection(camera.matrixWorldInverse);
    const focusZ = camera.position.distanceTo(_focus.set(controls.orbit.tx, 0, controls.orbit.tz));   // where the lens is sharp
    if (nk > 0 && quality !== 'low' && camera.layers.mask !== 2) LAMPS.cast(renderer, scene);     // the lamps' shadows, a couple a frame until they're done
    post.render(scene, camera, fade, { night: nk, wet: env.rain ? 1 : 0, real: REAL.value, sun: SUN, day: DAYLIGHT.value,
      fog: scene.fog.color, tilt, focus: focusZ, hazeFrom: focusZ * 0.9 * air,
      mist: HERO ? ISLAND_MIST : SLAB_MIST, lean: camera.layers.mask === 2 });   // (only layer 1: the particles)
  }
  // How often to draw (Ethan 2026-12-27: it made his computer hot). Never more than about 60 times a second, whatever the
  // screen can do; half that once you've left it alone for a few seconds (water, leaves and the slow turn go on), and a
  // quarter after two minutes. Any key, touch or move of the mouse brings it straight back.
  let stirred = performance.now(), last = 0, full = 0;
  const stir = () => { stirred = performance.now(); };
  for (const e of ['pointermove', 'pointerdown', 'pointerup', 'wheel', 'keydown', 'keyup', 'touchstart', 'touchmove', 'resize', 'message']) addEventListener(e, stir, { passive: true, capture: true });
  const rate = (now) => {
    if (burst || warm || controls.mode === 'transition' || controls.moving || controls.pointers.size || !controls.grounded && controls.mode === 'walk' || nk !== (env.night ? 1 : 0) || SNOW_K.value !== +WINTER) stirred = now;
    const alone = now - stirred;
    return alone < 3000 ? 60 : alone < 120000 ? 30 : 15;
  };
  api.rate = () => rate(performance.now());
  function loop(now) {
    if (paused) { clock.getDelta(); requestAnimationFrame(loop); return; }   // the home page scrolled past it, or the tab is hidden
    const fps = rate(performance.now());
    if (now - last < 1000 / fps - 6) { requestAnimationFrame(loop); return; }
    last = now; full = fps === 60 ? full + 1 : 0;        // (only frames drawn at full speed say whether the computer keeps up)
    const raw = clock.getDelta(), dt = Math.min(fps < 60 ? 0.1 : 0.05, raw);
    if (post.w !== Math.max(1, innerWidth) || post.h !== Math.max(1, innerHeight)) onResize();
    frame(dt);
    warm?.(raw);
    // if frames come late, draw at fewer pixels, a step at a time (pace.js); only if that isn't enough, step the quality
    // down (only after the first few seconds, while shaders finish compiling, and never saved as your choice)
    running += dt;
    if (full > 3 && !turning && running > 5 && !controls.hero && controls.mode !== 'transition' && document.visibilityState === 'visible') {
      const say = pace.tick(raw);
      if (typeof say === 'number') setScale(say);
      else if (say === 'lower' && quality !== 'low') { const next = quality === 'high' ? 'medium' : 'low'; applyQuality(next, { save: false }); hud.toast(`Switched to ${next} quality to keep things smooth. You can change it in the menu.`); }
    }
    // the home page's island on a slow computer (a Chromebook): nothing is taken away, it's drawn at fewer pixels
    // instead, a step at a time, until it keeps up (the points keep their size on screen: uScale follows the
    // pixel ratio). Only while it's showing, and never saved; flying in sets the quality afresh.
    if (full > 3 && controls.hero && running > 6 && !burst && document.visibilityState === 'visible') {
      heroDt += (Math.min(raw, 0.1) - heroDt) * 0.05;   // (a long pause is not a slow frame)
      heroT += raw;
      if (heroT > 2.5 && heroDt > 0.027) {
        const now = renderer.getPixelRatio(), next = HERO_DPR.find((d) => d < now - 0.01);
        if (next) { renderer.setPixelRatio(next); post.setSize(Math.max(1, innerWidth), Math.max(1, innerHeight), next); }
        heroT = 0; heroDt = 0.02;
      }
    } else heroT = 0;
    requestAnimationFrame(loop);
  }

  // flat colour on the creek, only for the particles to sample: the real water is water.js
  const dropSwatch = () => scene.getObjectByName('creek-swatch')?.removeFromParent();
  if (!HERO) dropSwatch();

  // ── the home page's hero ──
  function hero() {
    // the whole island as particles: only the hero's camera (layer 1) sees them; the sky, clouds and birds are on
    // both layers, and so are the island's own particles
    hp = heroPoints(scene);
    dropSwatch();
    for (const o of [sky, clouds, birds]) o.traverse((c) => c.layers.enable(1));
    camera.layers.set(1);
    const tell = (wk) => { if (parent !== window) parent.postMessage({ wk }, location.origin); };
    let down = null;
    canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; if (controls.hero) tell('down'); });
    // only a click on the island itself flies in (Ethan 2026-12-13: a click on the sky was a misclick): its outline
    // on screen is the hull of its rim and the tip of the mountain under it
    const outline = [...ISLAND.map(([x, z]) => new THREE.Vector3(x, 2, z)), new THREE.Vector3(ISLAND_C.x, -175, ISLAND_C.z)];
    const onIsland = (cx, cy) => {
      const r = canvas.getBoundingClientRect(), v = new THREE.Vector3();
      const P = outline.map((p) => { v.copy(p).project(camera); return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height]; })
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lo = [], hi = [];
      for (const p of P) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
      for (const p of [...P].reverse()) { while (hi.length > 1 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
      const H = lo.slice(0, -1).concat(hi.slice(0, -1)), x = cx - r.left, y = cy - r.top;
      for (let i = 0; i < H.length; i++) if (cross(H[i], H[(i + 1) % H.length], [x, y]) < 0) return false;
      return true;
    };
    canvas.addEventListener('pointerup', (e) => {
      if (controls.hero && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 500
        && onIsland(e.clientX, e.clientY)) tell('enter');
      down = null;
    });
    canvas.addEventListener('pointermove', (e) => {   // a hand over the island, the usual grab elsewhere
      if (controls.hero && !e.buttons) canvas.style.cursor = onIsland(e.clientX, e.clientY) ? 'pointer' : '';
      else if (!controls.hero) canvas.style.cursor = '';
    });
    addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data) return;
      const m = e.data;
      if (m.cmd === 'run') paused = !m.on;
      else if (m.cmd === 'night') { env.night = !!m.on; applyEnv(); }
      else if (m.cmd === 'enter' && controls.hero) {
        entered = true; wantPhotos(); controls.hero = false; controls.autoRotate = false;
        applyQuality(autoQuality(), { save: false });
        document.body.classList.add('entering');
        controls.landAt(-24, -12, Math.atan2(24, 14));     // down into the quad, by the cedar
        camera.layers.enable(0);                           // the real campus is there under the particles, which fly apart
        PT.uBoom.value = 0;
        burst = { t: 0, dur: 1.6, from: hp.mat.uniforms.uSpread.value, to: 1, done: () => camera.layers.disable(1) };
        controls.trans.dur = 2.6;
        canvas.focus();
      } else if (m.cmd === 'exit' && !controls.hero) {
        entered = false; controls.hero = true;
        document.exitPointerLock?.(); hud.close();
        document.body.classList.add('hero');
        if (quality === 'high') applyQuality('medium', { save: false });
        const air = controls.air, from = camera.clone();
        Object.assign(controls.orbit, HERO_ORBIT, { az: controls.yaw });
        controls.trans = { t: 0, dur: 2.2, from, to: 'fly', air }; controls.mode = 'transition';
        // the way out (Ethan 2026-12-12): the solid campus zooms out with nothing changed; up there it suddenly
        // explodes into its particles, every one of them (the island's own too), flung far past the edges of the
        // screen, and then they slowly come back together into the particle island (PT.uBoom, no fading)
        hp.mat.uniforms.uSpread.value = 0;
        const settle = () => { burst = { t: 0, dur: 3.8, from: 2.2, to: 0, ease: 'in', boom: true, done: () => {} }; };
        const shatter = () => {
          if (!controls.hero) return;
          camera.layers.set(1);                            // the solid campus is gone; its particles stand in its place
          burst = { t: 0, dur: 0.55, from: 0, to: 2.2, ease: 'out', boom: true, done: settle };
        };
        burst = { t: 0, dur: 2.5, from: 0, to: 0, boom: true, done: shatter };   // (the zoom out takes 2.2 s; it rests a moment, then explodes)
        idle = 0;
      }
    });
    // in the page, "← Wilkipedia" flies back out instead of loading the home page again
    document.querySelector('.bar .back')?.addEventListener('click', (e) => { if (entered) { e.preventDefault(); tell('exit'); } });
    // it arrives the way it comes back after the explosion: every point from far off, pulled together like a magnet
    // (Ethan 2026-12-13: the line drawing first, then a fade, was an awkward hand-over)
    // Smooth from the first frame (Ethan 2026-12-13: it hitched at the start): the points wait far off, out of sight,
    // while the first frames compile and upload everything; only once frames come steadily (8 in a row under 25 ms, or
    // after 4 s at most) is the frame shown and the gathering started, and a slow frame then slows it, never skips it.
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && !/[?&]still\b/.test(location.search)) {
      PT.uBoom.value = 2.2;
      let calm = 0, go = false;
      const start = () => {
        if (go) return; go = true; warm = null; tell('ready');
        burst = { t: 0, dur: 3.6, from: 2.2, to: 0, ease: 'in', boom: true, smooth: true, done: () => {} };
      };
      warm = (raw) => { calm = raw < 0.025 ? calm + 1 : 0; if (calm >= 8) start(); };
      setTimeout(start, 4000);
    } else tell('ready');
  }

  // for testing in a hidden browser tab, where requestAnimationFrame may not run
  window.__campus = { LAMPS, NIGHT, applyLight, GI, sun, season: SEASON, look: LOOK, THREE, renderer, scene, camera, controls, post, frame, rooms, applyQuality, things, pace };

  if (params.get('room')) goToRoom(params.get('room'));
  if (params.get('view') === 'walk' && !params.get('room')) { controls.mode = 'walk'; controls.autoRotate = false; hud.setMode('walk'); }
  if (params.get('room')) { controls.autoRotate = false; hud.setMode('walk'); }
  applyStyle();
  applyEnv();
  frame(0.016);
  booted = true;
  hud.progress(1, 'Ready');
  if (!HERO) wantPhotos();
  hud.loaded();
  if (HERO) hero();
  document.addEventListener('pointerlockchange', () => { document.body.dataset.locked = document.pointerLockElement === canvas ? '1' : '0'; });
  if (controls.touch && !params.get('room')) hud.toast('Left thumb walks, right thumb looks. Tap to bring the buttons back.', 6000);
  requestAnimationFrame(loop);
}

boot();
