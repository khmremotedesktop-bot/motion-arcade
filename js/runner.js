// 🏃 우주 달리기 — 제자리 달리기로 달리는 3D 러너
// 구불구불한 길, 계단 높은 길(떨어지면 아래 길로), 점프대(공중 별 터치 묘기), 갈림길(손으로 선택, 갈수록 어려워짐)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { Track } from './track.js';

const BASE_SPEED = 0.5; // 최고 속도의 50%는 기본으로 간다

export const STAGES = [
  { name: '달 기지', len: 480, maxSpeed: 8.5, types: { jump: 3, duck: 3, lane: 3 }, sky: [0x050a24, 0x1b2a6e], fog: 0x0c1440,
    hue: 205, planet: 'earth', song: 'run1', glow: '#4fa8ff', pillar: 0x2a3a7a },
  { name: '화성', len: 560, maxSpeed: 9.5, types: { jump: 3, duck: 3, lane: 3, meteor: 2 }, sky: [0x12030c, 0x5e1a24], fog: 0x2a0b18,
    hue: 14, planet: 'mars', song: 'run2', glow: '#ff5a2a', pillar: 0x6a2418 },
  { name: '우주정거장', len: 640, maxSpeed: 10.5, types: { jump: 3, duck: 3, lane: 3, meteor: 3 }, sky: [0x0b0221, 0x46187a], fog: 0x1a0a3a,
    hue: 290, planet: 'ringed', song: 'run3', glow: '#b04fff', pillar: 0x4a1a7a },
];

export const ITEMS = {
  shield: { icon: '🛡️', name: '방패', dur: 8, say: '방패!' },
  magnet: { icon: '🧲', name: '자석', dur: 10, say: '자석!' },
  rocket: { icon: '🚀', name: '로켓', dur: 5, say: '로켓 발사!' },
  laser:  { icon: '💥', name: '레이저', dur: 0, say: '레이저!' },
  heart:  { icon: '❤️', name: '하트', dur: 0, say: '하트 회복!' },
};

export const TUT = [
  { id: 'run', icon: '🏃', word: '제자리 달리기', say: '가만히 있어도 앞으로 가. 제자리에서 달리면 슝 빨라져! 무릎을 높이 들고 달려 봐!', need: 3, signal: 'run' },
  { id: 'jump', icon: '⬆️', word: '점프', say: '화면 위가 노랗게 빛나면 점프! 두 번 뛰어 봐!', need: 2, signal: 'jump' },
  { id: 'duck', icon: '⬇️', word: '숙이기', say: '화면 아래가 분홍색으로 빛나면 쭈그려 앉아! 두 번 해 봐!', need: 2, signal: 'duck' },
  { id: 'left', icon: '⬅️', word: '왼쪽', say: '초록 불빛 쪽으로 한 걸음! 왼쪽으로 가 봐!', need: 1, signal: 'left' },
  { id: 'right', icon: '➡️', word: '오른쪽', say: '이번엔 오른쪽으로!', need: 1, signal: 'right' },
  { id: 'center', icon: '⏺️', word: '가운데', say: '가운데로 돌아와!', need: 1, signal: 'stay' },
  { id: 'grab', icon: '✋', word: '아이템 잡기', say: '노란 공에 아이템이 들어 있어. 손으로 터치해서 잡아!', need: 1 },
  { id: 'use', icon: '🦶', word: '아이템 사용', say: '파란 버튼을 손이나 발로 터치하면 아이템을 써! 버튼은 자리를 바꾸니까 잘 봐!', need: 1 },
  { id: 'choose', icon: '🔀', word: '길 고르기', say: '곧 길이 세 갈래로 나뉘어. 시간이 느려지면 가고 싶은 길과 같은 색 버튼을 손으로 터치해!', need: 1 },
];

const LW = 1.8;              // 줄 간격
const GRAV = 19, JUMP_V = 7.8;
const BUBBLE_POS = { up: [0.5, 0.1], left: [0.12, 0.4], right: [0.88, 0.4] };
const BTN_POS = { L: [0.12, 0.42], R: [0.88, 0.42], TL: [0.2, 0.13], TR: [0.8, 0.13], FL: [0.3, 0.86], FR: [0.7, 0.86] };
const CHOICE_POS = { '-1': [0.14, 0.4], 0: [0.5, 0.16], 1: [0.86, 0.4] };
const CHOICE_ICON = { '-1': '🪜', 0: '🚀', 1: '🪙' };
const CHOICE_COL = { '-1': ['#e8fcff', '#4fe3ff', '#1e8fd6'], 0: ['#fffbe0', '#ffd84a', '#ff9f1a'], 1: ['#ffe8f4', '#ff7ab8', '#d01e6e'] }; // 길마다 색: 왼쪽 파랑, 앞 노랑, 오른쪽 분홍   // 왼쪽: 계단 많음, 앞: 점프대 많음, 오른쪽: 곡선+코인 많음
const STAR_SLOTS = [[0.2, 0.24], [0.36, 0.12], [0.5, 0.26], [0.64, 0.12], [0.8, 0.24], [0.14, 0.5], [0.86, 0.5]];

const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const pickW = w => { const e = Object.entries(w).filter(x => x[1] > 0); let r = Math.random() * e.reduce((s, x) => s + x[1], 0); for (const [k, v] of e) if ((r -= v) < 0) return k; return e[0][0]; };
const damp = (a, b, tau, dt) => a + (b - a) * (1 - Math.exp(-dt / tau));
const V = new THREE.Vector3();

// ---------- 공용 자원 불러오기 ----------
const loader = new GLTFLoader();
const MODELS = {
  platform: 'assets/platformer/models/platform-large.glb', platSmall: 'assets/platformer/models/platform.glb',
  platMed: 'assets/platformer/models/platform-medium.glb', round: 'assets/platformer/models/platform-grass-large-round.glb',
  coin: 'assets/platformer/models/coin.glb', block: 'assets/platformer/models/block-coin.glb', brick: 'assets/platformer/models/brick.glb',
  brickPart: 'assets/platformer/models/brick-particle.glb', flag: 'assets/platformer/models/flag.glb', cloud: 'assets/platformer/models/cloud.glb',
  grass: 'assets/platformer/models/grass-small.glb',
  drone: 'assets/fps/models/enemy-flying.glb', wallLow: 'assets/fps/models/wall-low.glb', blaster: 'assets/fps/models/blaster.glb',
};
let ASSETS = null;

// 고를 수 있는 주인공들 (모두 CC0: KayKit 모험가 팩, Quaternius 로봇)
export const CHARS = [
  { id: 'knight', name: '꼬마 기사', file: 'assets/chars/knight.glb', color: '#9fb4ff',
    anim: { idle: 'Idle', run: 'Running_A', jump: 'Jump_Idle', cheer: 'Cheer', hit: 'Hit_A', over: 'Death_A' }, runRate: 0.11 },
  { id: 'robot', name: '우주 로봇', file: 'assets/chars/robot.glb', color: '#ffcf33',
    anim: { idle: 'Idle', run: 'Running', jump: 'Jump', cheer: 'Dance', hit: 'No', over: 'Death' }, runRate: 0.12 },
  { id: 'mage', name: '마법사', file: 'assets/chars/mage.glb', color: '#b98cff',
    anim: { idle: 'Idle', run: 'Running_A', jump: 'Jump_Idle', cheer: 'Cheer', hit: 'Hit_A', over: 'Death_A' }, runRate: 0.11 },
  { id: 'barbarian', name: '곰돌이 전사', file: 'assets/chars/barbarian.glb', color: '#ffa86b',
    anim: { idle: 'Idle', run: 'Running_A', jump: 'Jump_Idle', cheer: 'Cheer', hit: 'Hit_A', over: 'Death_A' }, runRate: 0.11 },
  { id: 'rogue', name: '숲속 궁수', file: 'assets/chars/rogue.glb', color: '#7dff7a',
    anim: { idle: 'Idle', run: 'Running_A', jump: 'Jump_Idle', cheer: 'Cheer', hit: 'Hit_A', over: 'Death_A' }, runRate: 0.11 },
];
const CHAR_CACHE = {}, CHAR_CACHE_SYNC = {};
const HERO_H = 1.75; // 주인공 키(미터)
// 캐릭터 모델 불러오기(한 번만). 키를 HERO_H로 맞추는 배율도 계산
export function loadChar(id) {
  const c = CHARS.find(x => x.id === id) || CHARS[0];
  return CHAR_CACHE[c.id] ||= loader.loadAsync(c.file).then(g => {
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const box = new THREE.Box3().setFromObject(g.scene);
    g.fit = HERO_H / Math.max(0.1, box.max.y - box.min.y);
    g.def = c;
    CHAR_CACHE_SYNC[c.id] = g;
    return g;
  });
}
// 주인공 하나 만들기(게임과 캐릭터 고르기 화면에서 같이 씀)
export function makeHero(g) {
  const model = SkeletonUtils.clone(g.scene);
  model.scale.setScalar(g.fit);
  const mixer = new THREE.AnimationMixer(model);
  const acts = {};
  for (const [k, n] of Object.entries(g.def.anim)) {
    const clip = g.animations.find(a => a.name === n); if (!clip) continue;
    const a = mixer.clipAction(clip);
    if (k === 'over' || k === 'hit') { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
    acts[k] = a;
  }
  return { model, mixer, acts };
}
// Kenney Space Kit (CC0, OBJ)
const SPACE = ['astronaut', 'alien', 'spaceCraft1', 'spaceCraft2', 'spaceCraft3', 'spaceCraft4', 'spaceCraft5', 'spaceCraft6',
  'satelliteDish', 'satelliteDishLarge', 'station', 'stationLarge', 'portal', 'meteorFull', 'rocksTall', 'rocksOre', 'crater'];
// 가장 긴 변이 size가 되게, 바닥 가운데가 원점이 되게
function spaceObj(name, size) {
  const S = ASSETS.space[name], g = new THREE.Group();
  if (!S) return g;
  const o = S.obj.clone(), k = size / Math.max(S.size.x, S.size.y, S.size.z);
  o.scale.setScalar(k); o.position.set(-S.center.x * k, -S.min.y * k, -S.center.z * k);
  g.add(o);
  return g;
}
export async function loadAssets(onP) {
  if (ASSETS) return ASSETS;
  const out = { gltf: {}, tex: {}, space: {} };
  const keys = Object.keys(MODELS); let n = 0;
  const total = keys.length + 4 + SPACE.length;
  await Promise.all(keys.map(async k => { out.gltf[k] = await loader.loadAsync(MODELS[k]); onP?.(++n / total); }));
  await Promise.all(SPACE.map(async k => {
    try {
      const m = await new MTLLoader().setPath('assets/space/').loadAsync(k + '.mtl'); m.preload();
      for (const mat of Object.values(m.materials)) { if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace; }
      const o = await new OBJLoader().setMaterials(m).setPath('assets/space/').loadAsync(k + '.obj');
      const box = new THREE.Box3().setFromObject(o);
      out.space[k] = { obj: o, size: box.getSize(new THREE.Vector3()), min: box.min.clone(), center: box.getCenter(new THREE.Vector3()) };
    } catch (e) { console.warn('우주 모델 실패', k, e); }
    onP?.(++n / total);
  }));
  const tl = new THREE.TextureLoader();
  const tex = async (k, url) => { out.tex[k] = await tl.loadAsync(url); out.tex[k].colorSpace = THREE.SRGBColorSpace; onP?.(++n / (keys.length + 4)); };
  await Promise.all([tex('moon', 'assets/planets/moon_1024.jpg'), tex('earth', 'assets/planets/earth_atmos_2048.jpg'),
    tex('particle', 'assets/platformer/sprites/particle.png'), tex('shadow', 'assets/platformer/sprites/blob_shadow.png')]);
  ASSETS = out;
  return out;
}

function findMap(obj) { let m = null; obj.traverse(o => { if (!m && o.isMesh && o.material?.map) m = o.material.map; }); return m; }

// 팔레트 텍스처 색을 단계 색으로 바꾸기
function hueTexture(src, hue) {
  const img = src.image, c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    let r = p[i] / 255, gg = p[i + 1] / 255, b = p[i + 2] / 255;
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), l = (mx + mn) / 2;
    let h = 0, s = 0;
    if (mx !== mn) {
      const dd = mx - mn; s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn);
      h = mx === r ? (gg - b) / dd + (gg < b ? 6 : 0) : mx === gg ? (b - r) / dd + 2 : (r - gg) / dd + 4; h *= 60;
    }
    if (s > 0.2) {
      h = (hue + (((h + 30) % 360) - 180) * 0.14 + 360) % 360;
      [r, gg, b] = hsl2rgb(h / 360, Math.min(1, s * 1.05), l);
    } else {
      const [tr, tg, tb] = hsl2rgb(hue / 360, 0.35, l);
      r = r * 0.8 + tr * 0.2; gg = gg * 0.8 + tg * 0.2; b = b * 0.8 + tb * 0.2;
    }
    p[i] = r * 255; p[i + 1] = gg * 255; p[i + 2] = b * 255;
  }
  g.putImageData(d, 0, 0);
  const t = src.clone(); t.source = new THREE.Source(c); t.needsUpdate = true;
  return t;
}
function hsl2rgb(h, s, l) {
  if (!s) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
const glowCache = {};
function glowTexture(color) {
  if (glowCache[color]) return glowCache[color];
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, color); gr.addColorStop(0.35, color + '88'); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (glowCache[color] = t);
}
function chevronGeo() {
  const s = new THREE.Shape();
  s.moveTo(-0.7, -0.3); s.lineTo(0, 0.35); s.lineTo(0.7, -0.3); s.lineTo(0.7, 0.05); s.lineTo(0, 0.7); s.lineTo(-0.7, 0.05);
  return new THREE.ShapeGeometry(s);
}

// ---------- 게임 ----------
export class RunnerGame {
  constructor({ canvas, audio, hud, targets, getInput }) {
    this.canvas = canvas; this.audio = audio; this.hud = hud; this.targets = targets; this.getInput = getInput;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
    this.baseFov = 62;
    this.scene = null;
    this.state = 'idle';
    this.onEnd = null;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.baseFov = w / h < 1.2 ? 75 : 62;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  // ----- 무대(하늘, 행성, 주인공) -----
  build(stageIdx) {
    const A = ASSETS, S = STAGES[stageIdx];
    this.stageIdx = stageIdx; this.S = S;
    this.goalSwirl = null; this.fans = null;
    const scene = new THREE.Scene();
    this.scene = scene;
    scene.fog = new THREE.Fog(S.fog, 50, 160);
    scene.background = new THREE.Color(S.sky[0]);

    scene.add(new THREE.HemisphereLight(0xffffff, new THREE.Color(S.sky[1]), 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(4, 10, 6); scene.add(sun);
    this.sun = sun; scene.add(sun.target);

    // 하늘
    this.sky = new THREE.Group(); scene.add(this.sky);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(S.sky[0]) }, bot: { value: new THREE.Color(S.sky[1]) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ float h = normalize(vP).y; gl_FragColor = vec4(mix(bot, top, smoothstep(-0.25, 0.55, h)), 1.); }',
    });
    this.sky.add(new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), skyMat));
    const sp = [], sc = [];
    for (let i = 0; i < 2200; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(560);
      if (v.y < -120) v.y *= -1;
      sp.push(v.x, v.y, v.z);
      const c = new THREE.Color().setHSL(Math.random() < 0.3 ? 0.6 : 0.12, 0.6, 0.75 + Math.random() * 0.25); sc.push(c.r, c.g, c.b);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, depthWrite: false }));
    this.sky.add(this.stars);
    const neb = [S.glow, '#ff4fa3', '#4fe3ff'];
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(neb[i % 3]), transparent: true, opacity: 0.32, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
      const a = rand(0, Math.PI * 2); s.position.set(Math.cos(a) * 480, rand(40, 220), Math.sin(a) * 480); s.scale.setScalar(rand(220, 380));
      this.sky.add(s);
    }
    const pMat = new THREE.MeshStandardMaterial({ map: S.planet === 'earth' ? A.tex.earth : A.tex.moon, roughness: 1, fog: false, emissive: S.planet === 'mars' ? 0x3a0800 : 0x000000 });
    if (S.planet === 'mars') pMat.color.set(0xff7a4a);
    if (S.planet === 'ringed') pMat.color.set(0xd7a6ff);
    this.planet = new THREE.Mesh(new THREE.SphereGeometry(S.planet === 'earth' ? 70 : 85, 48, 32), pMat);
    this.planet.position.set(-150, 70, -420);
    this.sky.add(this.planet);
    if (S.planet === 'ringed') {
      const ring = new THREE.Mesh(new THREE.RingGeometry(110, 170, 96), new THREE.MeshBasicMaterial({ color: 0xffc6f0, side: THREE.DoubleSide, transparent: true, opacity: 0.55, fog: false }));
      ring.rotation.x = Math.PI / 2.4; ring.rotation.y = 0.3; this.planet.add(ring);
    }
    if (S.planet === 'earth') {
      const moon = new THREE.Mesh(new THREE.SphereGeometry(14, 32, 16), new THREE.MeshStandardMaterial({ map: A.tex.moon, fog: false }));
      moon.position.set(140, 20, 40); this.planet.add(moon);
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(S.glow), transparent: true, opacity: 0.7, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(260); this.planet.add(halo); halo.position.z = -30;

    // 재질(단계 색) — 같은 재질을 함께 써서 가볍게
    this.stageMap = hueTexture(findMap(A.gltf.platform.scene), S.hue);
    this.matCache = new Map();
    this.laneMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 });
    this.laneGeo = new THREE.PlaneGeometry(0.08, 2.4);
    this.pillarMat = new THREE.MeshStandardMaterial({ color: S.pillar, roughness: 0.8 });
    this.chevGeo = chevronGeo();
    this.glowMats = {
      yellow: new THREE.MeshBasicMaterial({ color: 0xffcf33, transparent: true, side: THREE.DoubleSide }),
      green: new THREE.MeshBasicMaterial({ color: 0x7dff7a, transparent: true, side: THREE.DoubleSide }),
    };

    // 주변 장식
    this.decor = [];
    const decoSrc = [A.gltf.platSmall, A.gltf.platMed, A.gltf.round, A.gltf.cloud];
    const props = [['satelliteDish', 2.6], ['satelliteDishLarge', 3.2], ['station', 3.4], ['stationLarge', 3.2], ['rocksTall', 2.6], ['rocksOre', 2.4], ['astronaut', 1.6], ['alien', 1.6], ['crater', 2.8]];
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x9aa0b8, flatShading: true, roughness: 1 });
    for (let i = 0; i < 26; i++) {
      const k = i % decoSrc.length;
      const o = this._stageClone(decoSrc[k].scene);
      if (k === 3) { o.traverse(m => { if (m.isMesh) m.material = rockMat; }); o.scale.setScalar(rand(1.5, 4)); }
      else {
        o.scale.setScalar(rand(0.9, 1.5));
        if (Math.random() < 0.75) { const [nm, sz] = pick(props); const pr = spaceObj(nm, sz / o.scale.x); pr.position.y = 0.5; pr.rotation.y = rand(0, 6); o.add(pr); }
      }
      o.userData.spin = k === 3 ? rand(-0.4, 0.4) : rand(-0.12, 0.12);
      scene.add(o); this.decor.push(o);
    }
    this.ships = [];
    for (let i = 0; i < 5; i++) {
      const sh = new THREE.Group(), body = spaceObj('spaceCraft' + (1 + (i % 6)), rand(3, 5));
      body.rotation.y = Math.PI; sh.add(body);
      const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#4fe3ff'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      fl.scale.setScalar(2.2); fl.position.set(0, 0.8, 2.2); sh.add(fl);
      scene.add(sh); this.ships.push(sh);
    }

    // 주인공
    this.hero = new THREE.Group();
    const H = makeHero(CHAR_CACHE_SYNC[this.charId] || CHAR_CACHE_SYNC.knight);
    const model = H.model;
    model.rotation.y = Math.PI;
    this.heroFit = model.scale.x; this.heroDef = (CHAR_CACHE_SYNC[this.charId] || CHAR_CACHE_SYNC.knight).def;
    this.heroModel = model; this.hero.add(model);
    this.mixer = H.mixer; this.acts = H.acts;
    this.curAct = null; this._anim('idle');
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: A.tex.shadow, transparent: true, depthWrite: false, opacity: 0.7 }));
    sh.rotation.x = -Math.PI / 2; this.shadow = sh; scene.add(sh);
    this.shieldBall = new THREE.Mesh(new THREE.SphereGeometry(1.25, 32, 16), new THREE.MeshBasicMaterial({ color: 0x4fe3ff, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.shieldBall.position.y = 0.9; this.shieldBall.visible = false; this.hero.add(this.shieldBall);
    this.flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ff9f1a'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.flame.scale.set(1.4, 2.6, 1); this.flame.position.set(0, 0.2, 0.7); this.flame.visible = false; this.hero.add(this.flame);
    const magnetRing = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.06, 8, 40), new THREE.MeshBasicMaterial({ color: 0xff4fa3 }));
    magnetRing.rotation.x = Math.PI / 2; magnetRing.position.y = 0.15; magnetRing.visible = false; this.magnetRing = magnetRing; this.hero.add(magnetRing);
    scene.add(this.hero);

    this.parts = [];
    this.partMat = new THREE.SpriteMaterial({ map: A.tex.particle, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  }

  _stageClone(src) {
    const o = src.clone();
    o.traverse(m => {
      if (!m.isMesh) return;
      let mat = this.matCache.get(m.material);
      if (!mat) { mat = m.material.clone(); mat.map = this.stageMap; this.matCache.set(m.material, mat); }
      m.material = mat;
    });
    return o;
  }

  // 길 위 s 지점에 물체를 놓는다(길 방향으로 회전)
  _place(obj, s, lat = 0, up = 0, pitch = false) {
    const p = this.track.at(s);
    this.track.pos(s, lat, up, obj.position);
    obj.rotation.set(pitch ? this.track.slope(s) : 0, -p.yaw, 0, 'YXZ');
    return obj;
  }

  // ----- 길 만들기 -----
  _tiles(s0, s1) {
    const A = ASSETS, T = this.track;
    for (let s = s0; s < s1 - 0.01; s += 2.5) {
      const c = s + 1.25;
      if (!T.floor(c)) continue;
      const g = new THREE.Group();
      const p = this._stageClone(A.gltf.platform.scene);
      p.scale.set(1.12, 1, 0.56); p.position.y = -0.55; g.add(p);
      if (Math.round(s / 2.5) % 2 === 0) for (const x of [-LW / 2, LW / 2]) {
        const strip = new THREE.Mesh(this.laneGeo, this.laneMat);
        strip.rotation.x = -Math.PI / 2; strip.position.set(x, 0.03, 0); g.add(strip);
      }
      if (Math.random() < 0.12) { const gr = this._stageClone(A.gltf.grass.scene); gr.position.set(pick([-2.55, 2.55]), 0, rand(-1, 1)); g.add(gr); }
      this._place(g, c, 0, 0, true);
      this.scene.add(g);
      this.tiles.push({ s: c, obj: g });
    }
  }

  _signTex(dir) {
    this._signCache ||= {};
    if (this._signCache[dir]) return this._signCache[dir];
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const ctx = c.getContext('2d');
    ctx.translate(128, 128);
    this._circle(ctx, 110, ...CHOICE_COL[dir], CHOICE_COL[dir][1]);
    ctx.save(); ctx.rotate(dir * Math.PI / 2);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0008'; ctx.lineWidth = 7;
    const r = 110;
    ctx.beginPath(); ctx.moveTo(0, -r * 0.62); ctx.lineTo(r * 0.45, -r * 0.1); ctx.lineTo(r * 0.18, -r * 0.1); ctx.lineTo(r * 0.18, r * 0.45);
    ctx.lineTo(-r * 0.18, r * 0.45); ctx.lineTo(-r * 0.18, -r * 0.1); ctx.lineTo(-r * 0.45, -r * 0.1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.font = '64px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(CHOICE_ICON[dir], 62, 60);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return (this._signCache[dir] = t);
  }

  _junctionStubs() {
    const T = this.track, A = ASSETS, last = T.last, jx = this.jx;
    jx.stubs = [-1, 0, 1].map(dir => {
      const tmp = new Track(last.x, last.y, last.z, last.yaw);
      tmp.extend(16, dir * 0.6); tmp.extend(14);
      const g = new THREE.Group();
      for (let s = 0; s < tmp.end; s += 2.5) {
        const c = s + 1.25, p = tmp.at(c);
        const t = this._stageClone(A.gltf.platform.scene);
        t.scale.set(1.12, 1, 0.56);
        tmp.pos(c, 0, -0.55, t.position); t.rotation.set(0, -p.yaw, 0, 'YXZ');
        g.add(t);
      }
      // 길마다 색깔 화살표 불빛 + 큰 표지판(버튼과 같은 색, 같은 그림)
      const col = new THREE.Color(CHOICE_COL[dir][1]);
      const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, side: THREE.DoubleSide });
      for (const cs of [5, 10, 15]) {
        const ch = new THREE.Mesh(this.chevGeo, mat);
        tmp.pos(cs, 0, 0.08, ch.position); ch.rotation.set(-Math.PI / 2, -tmp.at(cs).yaw, 0, 'YXZ'); ch.scale.setScalar(1.5);
        g.add(ch);
      }
      const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: this._signTex(dir), transparent: true, depthWrite: false }));
      tmp.pos(17, 0, 4.2, sign.position); sign.scale.setScalar(4.2);
      g.add(sign);
      this.scene.add(g);
      return { dir, group: g, fall: 0 };
    });
  }

  // 구간(갈림길과 갈림길 사이) 만들기
  _genSegment() {
    const T = this.track, S = this.S;
    if (this.tutorial) {
      const s0 = T.end; T.extend(60); this._tiles(s0, T.end);
      if (this.tutJunctionAt && !this.jx && T.end > this.tutJunctionAt) this._makeJunction();
      return;
    }
    const L = this.level;
    const w = { straight: 2, curve: 3, stairs: 3, pad: 3, hill: 2 };
    if (this.flavor === -1) w.stairs += 5;
    if (this.flavor === 0) w.pad += 5;
    if (this.flavor === 1) w.curve += 4;
    const n = 3 + Math.min(3, L);
    let last = null;
    for (let i = 0; i < n; i++) {
      if (T.end > S.len - 95) break;
      let t; do t = pickW(w); while (t === last);
      last = t;
      const s0 = T.end;
      this._piece(t);
      this._tiles(s0, T.end);
      if (++this.pieceCount % 3 === 0 && (t === 'straight' || t === 'curve' || t === 'hill')) this._itemBlock(s0 + rand(6, 12), pick(['left', 'right', 'up']));
    }
    if (T.end < S.len - 110) {
      const s0 = T.end; T.extend(28);
      this._coinLine(s0 + 4, 10, pick([-1, 0, 1]));
      this._tiles(s0, T.end);
      this._makeJunction();
    } else {
      const s0 = T.end; T.extend(Math.max(30, S.len + 40 - T.end));
      this._coinLine(s0 + 4, 8, 0);
      this._tiles(s0, T.end);
      this._goal(S.len);
      this.finished = true;
    }
  }

  _makeJunction() {
    this.jx = { s: this.track.end, chosen: null, shown: false, targets: [] };
    this._junctionStubs();
  }

  _piece(type) {
    const T = this.track, s0 = T.end, L = this.level, side = () => (Math.random() < 0.5 ? -1 : 1);
    if (type === 'straight') {
      const len = rand(24, 32); T.extend(len);
      this._fill(s0 + 7, s0 + len - 3, 1 + Math.min(2, Math.floor(L / 2)));
    } else if (type === 'curve') {
      const len = rand(26, 34); T.extend(len, side() * rand(0.4, 0.7));
      this._coinLine(s0 + 3, Math.floor((len - 6) / 1.6), pick([-1, 0, 1]));
      if (L >= 1) this._fill(s0 + len * 0.55, s0 + len - 3, 1, ['jump', 'duck']);
    } else if (type === 'hill') {
      const dy = side() * rand(2, 3.5);
      T.extend(22, side() * rand(0, 0.3), dy); T.extend(8);
      this._coinLine(s0 + 3, 14, pick([-1, 0, 1]), true);
      if (L >= 2) this._fill(s0 + 24, s0 + 29, 1, ['jump']);
    } else if (type === 'stairs') {
      const lane = L >= 2 ? pick([-1, 0, 1]) : 0;
      const h = rand(2.6, 3.4), up = 8, bridge = rand(18, 26), endJump = Math.random() < 0.6, down = endJump ? 0 : 8;
      const hs = { lanes: [lane], s0: s0 + 6, s1: s0 + 6 + up, s2: s0 + 6 + up + bridge, s3: s0 + 6 + up + bridge + down, h, steps: 6, endJump };
      T.extend(6 + up + bridge + down + (endJump ? 16 : 6));
      T.high.push(hs); this.highs.push(hs);
      this._highVisual(hs);
      for (let s = hs.s1 + 1; s < hs.s2 - 1; s += 1.6) this._coin(s, lane, h + 0.35);
      const others = [-1, 0, 1].filter(l => l !== lane);
      this._coinLine(hs.s1, 5, pick(others));
      if (L >= 1) this._hurdle(hs.s1 + bridge * 0.5, others);
    } else if (type === 'pad') {
      T.extend(10);
      const padS = T.end, gap = rand(10, 13), dy = -rand(0, 2.5);
      T.extend(gap, 0, dy);
      T.gaps.push({ s0: padS + 0.8, s1: padS + gap });
      T.extend(10);
      const pad = { s: padS, s1: padS + gap + 3, dur: 1.5, H: 3.6 };
      this.pads.push(pad);
      this._padVisual(padS);
      // 공중 코인(비행 궤적 위)
      const y0 = T.at(padS).y, y1 = T.at(pad.s1).y;
      for (let k = 0.15; k < 0.9; k += 0.1) this._coinAt(padS + (pad.s1 - padS) * k, 0, y0 + (y1 - y0) * k + pad.H * 4 * k * (1 - k) + 0.6);
    }
  }

  _fill(a, b, n, allowed) {
    const types = { ...this.S.types };
    if (allowed) for (const k of Object.keys(types)) if (!allowed.includes(k)) types[k] = 0;
    const step = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const s = a + step * (i + 0.5);
      const ob = this._obstacle(pickW(types), s);
      if (ob.kind === 'jump') this._coinArc(s, pick([-1, 0, 1]));
      else if (ob.free != null) this._coinLine(s + 3, 3, ob.free);
    }
  }

  _add(o) { if (o.mesh) this.scene.add(o.mesh); this.objs.push(o); return o; }

  _hurdle(s, lanes) {
    const g = new THREE.Group();
    for (const l of lanes) { const w = ASSETS.gltf.wallLow.scene.clone(); w.scale.set(0.82, 0.95, 1); w.position.x = l * LW; g.add(w); }
    this._place(g, s);
    return this._add({ kind: 'jump', s, mesh: g, depth: 0.7, lanes });
  }

  _obstacle(type, s) {
    const A = ASSETS;
    if (type === 'jump') {
      const o = this._hurdle(s, [-1, 0, 1]);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(LW * 3 + 0.4, 0.1, 0.1), new THREE.MeshBasicMaterial({ color: 0xffcf33, transparent: true }));
      bar.position.y = 0.82; o.mesh.add(bar);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ffcf33'), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.set(LW * 4, 1.6, 1); halo.position.y = 0.82; o.mesh.add(halo);
      o.bar = bar; o.halo = halo;
      return o;
    }
    if (type === 'duck') {
      const g = new THREE.Group(), drones = [];
      for (const l of [-1, 0, 1]) { const dr = SkeletonUtils.clone(A.gltf.drone.scene); dr.scale.setScalar(1.6); dr.position.set(l * LW, 1.55, 0); g.add(dr); drones.push(dr); }
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, LW * 3 + 0.8, 12), new THREE.MeshBasicMaterial({ color: 0xff3355 }));
      beam.rotation.z = Math.PI / 2; beam.position.y = 1.35; g.add(beam);
      const bg = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, LW * 3 + 0.8, 12), new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
      bg.rotation.z = Math.PI / 2; bg.position.y = 1.35; g.add(bg);
      this._place(g, s);
      return this._add({ kind: 'duck', s, mesh: g, depth: 0.6, bob: Math.random() * 6, lanes: [-1, 0, 1], drones, beamGlow: bg });
    }
    if (type === 'lane') {
      const free = pick([-1, 0, 1]);
      const g = new THREE.Group(), lanes = [-1, 0, 1].filter(l => l !== free);
      for (const l of lanes) for (let yy = 0; yy < 2; yy++) for (const xx of [-0.43, 0.43]) {
        const b = A.gltf.brick.scene.clone(); b.scale.setScalar(0.86); b.position.set(l * LW + xx, yy * 0.86, 0); g.add(b);
      }
      const arrow = new THREE.Mesh(this.chevGeo, this.glowMats.green);
      arrow.rotation.x = -Math.PI / 2; arrow.position.set(free * LW, 0.06, 4.5); arrow.scale.setScalar(0.9); g.add(arrow);
      this._place(g, s);
      return this._add({ kind: 'lane', s, mesh: g, depth: 0.9, lanes, free, arrow });
    }
    // 운석: 가까이 가면 내가 있는 줄로 떨어진다
    const g = new THREE.Group();
    const rock = new THREE.Group(), rm = spaceObj('meteorFull', 2.1); rm.position.y = -1.05; rock.add(rm);
    rock.position.y = 1.05; g.add(rock);
    const fire = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ff6a1a'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    fire.scale.setScalar(3.2); fire.position.y = 0.9; g.add(fire);
    const warn = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.95, 32), new THREE.MeshBasicMaterial({ color: 0xff2244, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    warn.visible = false; this.scene.add(warn);
    g.visible = false;
    return this._add({ kind: 'meteor', s, mesh: g, depth: 1.4, rock, fire, warn, phase: 'wait', lanes: [0] });
  }

  _highVisual(h) {
    const T = this.track, A = ASSETS, lane = h.lanes[0];
    const sEnd = h.endJump ? h.s2 : h.s3;
    for (let s = h.s0; s < sEnd - 0.01; s += 2) {
      const c = s + 1, hh = T.laneH(c, lane);
      if (hh <= 0) continue;
      const g = new THREE.Group();
      const top = this._stageClone(A.gltf.platSmall.scene); top.scale.set(0.88, 1, 1); top.position.y = hh - 0.55; g.add(top);
      if (hh > 0.6) { const pil = new THREE.Mesh(new THREE.BoxGeometry(1.3, hh - 0.5, 1.6), this.pillarMat); pil.position.y = (hh - 0.5) / 2; g.add(pil); }
      this._place(g, c, lane * LW);
      this.scene.add(g); this.tiles.push({ s: c, obj: g });
    }
    // 계단 앞 초록 화살표 + 끝의 점프 표시
    const ch = new THREE.Mesh(this.chevGeo, this.glowMats.green);
    this._place(ch, h.s0 - 2.5, lane * LW, 0.07); ch.rotation.x = -Math.PI / 2; ch.rotation.order = 'YXZ';
    this.scene.add(ch); this.tiles.push({ s: h.s0, obj: ch, blink: true });
    if (h.endJump) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 0.3), this.glowMats.yellow);
      this._place(bar, h.s2 - 0.3, lane * LW, h.h + 0.05);
      this.scene.add(bar); this.tiles.push({ s: h.s2, obj: bar, blink: true });
    }
  }

  _padVisual(s) {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(LW * 3 + 0.6, 0.15, 2.6), new THREE.MeshStandardMaterial({ color: 0xffcf33, emissive: 0xff9f1a, emissiveIntensity: 0.9 }));
    plate.position.set(0, 0.06, 0.3); g.add(plate);
    for (const x of [-LW, 0, LW]) {
      const ch = new THREE.Mesh(this.chevGeo, this.glowMats.green);
      ch.rotation.x = -Math.PI / 2; ch.position.set(x, 0.16, 0.3); ch.scale.setScalar(0.9); g.add(ch);
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ffcf33'), transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.set(9, 2.5, 1); halo.position.y = 0.6; g.add(halo);
    this._place(g, s - 0.5);
    this.scene.add(g); this.tiles.push({ s, obj: g, blink: true });
  }

  _coinAt(s, lat, y) {
    const c = ASSETS.gltf.coin.scene.clone(); c.scale.setScalar(2.1);
    this.track.pos(s, lat, 0, c.position); c.position.y = y;
    this.coinsTotal++;
    return this._add({ kind: 'coin', s, mesh: c });
  }
  _coin(s, lane, up) { return this._coinAt(s, lane * LW, this.track.ground(s, lane) - this.track.laneH(s, lane) + up); }
  _coinLine(s, n, lane) { for (let i = 0; i < n; i++) this._coin(s + i * 1.6, lane, this.track.laneH(s + i * 1.6, lane) + 0.35); }
  _coinArc(s, lane) { for (let i = -3; i <= 3; i++) this._coin(s + i * 1.1, lane, 0.35 + 1.55 * (1 - (i / 3.6) ** 2)); }

  _itemBlock(s, pos) {
    const b = ASSETS.gltf.block.scene.clone(); b.scale.setScalar(1.3);
    const lat = pos === 'left' ? -4.0 : pos === 'right' ? 4.0 : 0;
    const up = pos === 'up' ? 3.6 : 1.9;
    this.track.pos(s, lat, up, b.position);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ffcf33'), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(3.2); glow.position.y = 0.5; b.add(glow);
    return this._add({ kind: 'item', s, mesh: b, pos, baseY: b.position.y });
  }

  _goal(s) {
    const A = ASSETS, goal = new THREE.Group();
    const portal = spaceObj('portal', 9); goal.add(portal);
    const swirl = new THREE.Mesh(new THREE.CircleGeometry(3.1, 6), new THREE.MeshBasicMaterial({ color: 0xc77dff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    swirl.position.y = 4.1; swirl.rotation.z = Math.PI / 6; goal.add(swirl); this.goalSwirl = swirl;
    for (const x of [-4.6, 4.6]) { const f = A.gltf.flag.scene.clone(); f.scale.setScalar(2.4); f.position.set(x, 0, 0); goal.add(f); }
    const fans = [['astronaut', -6.2], ['alien', 6.2]];
    this.fans = fans.map(([nm, x]) => { const f = spaceObj(nm, 2.2); f.position.set(x, 0, 1); f.rotation.y = Math.PI; goal.add(f); return f; });
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ffcf33'), transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(12); glow.position.y = 2; goal.add(glow);
    this._place(goal, s);
    this.scene.add(goal);
  }

  _placeDecor(o, s) {
    const T = this.track;
    s = Math.min(s, T.end);
    T.pos(s, pick([-1, 1]) * rand(9, 28), rand(-7, 6), o.position);
    o.position.y += T.at(s).y * 0;
    o.rotation.y = rand(0, 6);
    o.userData.s = s;
  }

  // ----- 시작 -----
  start(stageIdx, tutorial = false) {
    if (this.scene) this.dispose();
    this.tutorial = tutorial; this.tut = null;
    this.build(stageIdx);
    this.track = new Track(0, 0, 6, 0);
    this.tiles = []; this.objs = []; this.pads = []; this.highs = [];
    this.coinsTotal = 0; this.level = stageIdx; this.flavor = null; this.jx = null; this.finished = false; this.pieceCount = 0;
    this.tutJunctionAt = null;
    this.track.extend(36);
    this._tiles(0, this.track.end);
    this._genSegment();
    for (const d of this.decor) this._placeDecor(d, rand(0, 170));

    this.p = { s: 2, lat: 0, y: 0, vy: 0, lane: 0, speed: 0, duck: 0, duckHold: 0, grounded: true, inv: 0, fly: null, spin: 0, spinT: 0 };
    this.hearts = 3; this.lost = 0; this.coins = 0; this.score = 0; this.dist = 0;
    this.inv = []; this.effects = {}; this.bubbles = []; this.btnSpot = 'R'; this.btnTimer = 0; this.trickStars = []; this.frameN = 0;
    this.shake = 0; this.time = 0; this.ts = 1; this.fovKick = 0; this.lastJumpCount = this.getInput().jumpCount;
    this.state = 'countdown'; this.count = 3.99; this.lastCount = 4; this.endTimer = 0; this.paused = false; this.absent = 0; this.ended = false;
    this.tutorialRun = false;
    this.audio.music(this.tutorial ? 'tutorial' : this.S.song);
    this.hud.reset(this);
    this._useBtn();
    if (tutorial) this._skipBtn();
    this.camera.position.set(0, 4, 13); this.camera.lookAt(0, 1, -6);
  }

  dispose() {
    this.targets.clear('game');
    this.scene = null;
  }

  // ----- 매 프레임 -----
  update(dt) {
    if (!this.scene) return;
    dt = Math.min(dt, 0.05);
    const inp = this.getInput();
    // 슬로우 모션: 갈림길 고르는 중, 점프대로 나는 중
    const tsT = this.jx?.shown && this.jx.chosen == null ? 0.3 : this.p?.fly ? 0.6 : 1;
    this.ts = damp(this.ts, tsT, 0.12, dt);
    const dg = dt * this.ts;
    if (this.state === 'countdown') this._countdown(dt);
    else if (this.state === 'play') this._step(dt, dg, inp);
    else if (this.state === 'clear' || this.state === 'over' || this.state === 'tutdone') this._ending(dt);
    this._animate(this.state === 'play' ? dg : dt, inp);
    this.renderer.render(this.scene, this.camera);
  }

  _countdown(dt) {
    this.count -= dt;
    const c = Math.ceil(this.count);
    if (c !== this.lastCount) {
      this.lastCount = c;
      if (c > 0) { this.hud.center(String(c)); this.audio.beep(false); }
      else { this.hud.center('출발!'); this.audio.beep(true); this.audio.say('출발!'); }
    }
    if (this.count <= -0.6) { this.hud.center(''); this.state = 'play'; }
  }

  _step(dt, dg, inp) {
    const P = this.p, S = this.S, T = this.track;
    this.time += dt;
    if (!inp.present && !inp.sim) {
      this.absent += dt;
      if (this.absent > 2.5) { if (!this.paused) { this.paused = true; this.hud.center('잠깐!', '화면 안으로 다시 들어와 주세요'); this.audio.say('화면 안으로 들어와 주세요'); } return; }
    } else if (this.paused) { this.paused = false; this.absent = 0; this.hud.center(''); }
    else this.absent = 0;

    // 길이 모자라면 더 만든다(갈림길에서는 고를 때까지 멈춤)
    if (!this.finished && !this.jx && T.end < P.s + 170) this._genSegment();

    // 속도: 달리는 만큼
    const rocket = this.effects.rocket > 0, boost = this.effects.boost > 0;
    // 기본으로 천천히 가고(BASE_SPEED), 제자리에서 달리면 최고 속도까지 빨라진다
    const base = S.maxSpeed * BASE_SPEED;
    let target = rocket ? 17 : base + inp.intensity * (S.maxSpeed - base);
    if (boost) target = Math.max(target, 13);
    P.speed = damp(P.speed, target, target > P.speed ? 0.25 : 0.45, dg);
    if (P.speed < 0.05) P.speed = 0;
    const prevS = P.s;

    if (this.tutorialRun) {
      if (P.s > 6) { this.tutorialRun = false; this.hud.cue(''); }
      else if (this.time > 0.5 && P.speed < 1) { this.hud.cue('🏃', '#7dff7a', true); if ((this.time % 2) < dt) this.hud.signal('run'); }
    }

    // 앞으로
    if (P.fly) {
      const f = P.fly; f.t += dg;
      const k = Math.min(1, f.t / f.dur);
      P.s = f.s0 + (f.s1 - f.s0) * k;
      P.y = f.y0 + (f.y1 - f.y0) * k + f.H * 4 * k * (1 - k);
      if (k >= 1) this._land();
    } else P.s += P.speed * dg;
    if (this.jx && this.jx.chosen == null) P.s = Math.min(P.s, this.jx.s - 0.5);
    this.dist = P.s;

    // 옆으로: 몸 위치 줄로. 높은 벽(계단 옆면)은 못 지나간다
    P.lane = inp.lane;
    const cur = Math.round(P.lat / LW);
    let tl = cur;
    const dir = Math.sign(P.lane - cur);
    for (let l = cur + dir; dir && l !== P.lane + dir; l += dir) {
      if (!P.fly && T.ground(P.s, l) > P.y + 0.75) break;
      tl = l;
    }
    P.lat = damp(P.lat, tl * LW, 0.1, dg);
    const laneNow = Math.round(P.lat / LW);

    // 점프대 / 높은 길 끝에서 날아가기
    if (!P.fly && !rocket) {
      for (const pad of this.pads) if (prevS < pad.s && P.s >= pad.s && P.y - T.at(pad.s).y < 2) this._launch(pad.s1, pad.H, pad.dur, true);
      for (const h of this.highs) if (h.endJump && prevS < h.s2 && P.s >= h.s2 && h.lanes.includes(laneNow) && P.y > T.at(h.s2).y + h.h - 0.6) this._launch(h.s2 + 13, 2.4, 1.3, true);
    }

    // 점프 입력
    if (inp.jumpCount !== this.lastJumpCount) {
      this.lastJumpCount = inp.jumpCount;
      if (P.grounded && !P.fly && !rocket) { P.vy = JUMP_V; P.grounded = false; this.audio.play('jump'); }
    }

    // 높이(중력, 계단 오르기, 떨어지기)
    const gnd = T.ground(P.s, laneNow);
    if (rocket) {
      P.y = damp(P.y, T.at(P.s).y + 3.2, 0.3, dg); P.vy = 0; P.grounded = true;
      if (P.fly) P.fly = null;
    } else if (!P.fly) {
      if (P.grounded && gnd < P.y - 0.3) P.grounded = false;                       // 발밑이 꺼지면 떨어진다
      if (P.grounded && gnd > P.y && gnd - P.y < 0.8) P.y = damp(P.y, gnd, 0.05, dg); // 계단 오르기
      if (!P.grounded) {
        P.vy -= GRAV * dg; P.y += P.vy * dg;
        if (P.y <= gnd) {
          const fall = P.vy < -9;
          P.y = gnd; P.vy = 0; P.grounded = true;
          this.audio.play('land', { vol: fall ? 1 : 0.6 });
          this._burst(P.lat, 0, 0, 0xffffff, fall ? 14 : 6, fall ? 4 : 2, true);
          if (fall) this.shake = 0.25;
        }
      } else if (gnd > -999) P.y = Math.max(P.y, gnd);
      // 우주로 떨어지면 다음 바닥으로 다시 올려 준다
      if (P.y < T.at(P.s).y - 12) {
        P.s = T.nextFloor(P.s); P.y = T.ground(P.s, laneNow) + 2; P.vy = 0; P.grounded = false; P.inv = 1.5;
        this.audio.play('whoosh');
      }
    }

    // 숙이기(최소 0.45초)
    if (inp.ducking) P.duckHold = 0.45; else P.duckHold -= dg;
    const ducking = P.duckHold > 0 && !rocket && !P.fly;
    P.duck = damp(P.duck, ducking ? 1 : 0, 0.07, dg);
    P.inv = Math.max(0, P.inv - dg);

    for (const k of Object.keys(this.effects)) {
      this.effects[k] -= dg;
      if (this.effects[k] <= 0) {
        if (k === 'rocket' && !T.floor(P.s)) { this.effects[k] = 0.2; continue; }
        delete this.effects[k];
        if (k === 'rocket') { P.grounded = false; this.audio.play('land'); }
      }
    }
    const shown = { ...this.effects }; delete shown.boost;
    this.hud.effects(shown);

    this._objects(dg, ducking);
    this._junction(dg, inp);
    this._hints();
    this._bubbles(dt);
    this.btnTimer -= dt;
    if (this.inv.length && this.btnTimer <= 0) this._useBtn(true);
    this._cleanup();
    this.hud.update(this);

    if (this.tutorial) this._tut(dt, inp);
    else if (this.finished && P.s >= S.len) this._clear();
  }

  _objects(dg, ducking) {
    const P = this.p, T = this.track;
    const heroPos = T.pos(P.s, P.lat, 0, this._hp ||= new THREE.Vector3()); heroPos.y = P.y + 0.7;
    const laneNow = Math.round(P.lat / LW);
    for (const o of this.objs) {
      if (o.dead) continue;
      const ds = o.s - P.s; // + 면 앞
      if (o.kind === 'coin') {
        const m = o.mesh.position;
        if (this.effects.magnet > 0 && ds < 14 && ds > -2) { m.x = damp(m.x, heroPos.x, 0.12, dg); m.y = damp(m.y, heroPos.y, 0.12, dg); m.z = damp(m.z, heroPos.z, 0.12, dg); }
        if (Math.abs(ds) < 4 || this.effects.magnet > 0) {
          if (m.distanceToSquared(heroPos) < 1.25) this._getCoin(o);
        }
        if (ds < -6) this._kill(o);
        continue;
      }
      if (o.kind === 'item') { if (!o.popped && ds < 8) this._popItem(o); continue; }
      if (o.kind === 'meteor') this._meteor(o, ds, dg);
      if (!o.hit && !o.passed && Math.abs(ds) < o.depth / 2 + 0.35) {
        if (this._collides(o, ducking, laneNow)) this._hitObstacle(o);
      }
      if (!o.passed && ds < -(o.depth / 2 + 0.4)) { o.passed = true; if (!o.hit) this._cleared(o); }
      if (ds < -10) this._kill(o);
    }
  }

  _collides(o, ducking, lane) {
    const P = this.p;
    if (!o.lanes.includes(lane)) return false;
    const rel = P.y - this.track.ground(o.s, lane);
    if (o.kind === 'jump') return rel < 0.7;
    if (o.kind === 'duck') return !ducking || rel > 0.4;
    if (o.kind === 'lane') return rel < 1.75;
    if (o.kind === 'meteor') return o.phase === 'landed' && rel < 1.5;
    return false;
  }

  _hints() {
    const P = this.p;
    const look = Math.max(13, P.speed * 1.7);
    if (this.effects.rocket > 0 || P.fly) return;
    for (const o of this.objs) {
      if (o.dead || o.hinted || !['jump', 'duck', 'lane'].includes(o.kind)) continue;
      const ds = o.s - P.s;
      if (ds > 0 && ds < look) {
        o.hinted = true;
        if (o.kind === 'jump') { this.hud.signal('jump'); this.audio.say('점프!'); }
        else if (o.kind === 'duck') { this.hud.signal('duck'); this.audio.say('숙여!'); }
        else { this.hud.signal(o.free < P.lane ? 'left' : o.free > P.lane ? 'right' : 'stay'); this.audio.say(o.free < P.lane ? '왼쪽으로!' : o.free > P.lane ? '오른쪽으로!' : '그대로!'); }
      }
    }
    for (const h of this.highs) {
      const ds = h.s0 - P.s;
      if (!h.hinted && ds > 0 && ds < 16) {
        h.hinted = true;
        const l = h.lanes[0];
        this.hud.signal(l < P.lane ? 'left' : l > P.lane ? 'right' : 'stay');
        this.audio.say('계단으로 올라가 봐!');
      }
    }
    for (const pad of this.pads) {
      const ds = pad.s - P.s;
      if (!pad.hinted && ds > 0 && ds < 14) { pad.hinted = true; this.hud.signal('jump'); this.audio.say('점프대다!'); }
    }
  }

  _meteor(o, ds, dg) {
    const T = this.track;
    if (o.phase === 'wait' && ds < 24) {
      o.phase = 'warn'; o.lanes = [this.p.lane]; o.t = 0;
      this._place(o.mesh, o.s, o.lanes[0] * LW);
      T.pos(o.s, o.lanes[0] * LW, 0.06, o.warn.position); o.warn.rotation.set(-Math.PI / 2, 0, 0); o.warn.visible = true;
      o.baseY = o.mesh.position.y;
      this.hud.signal('meteor'); this.audio.say('운석이야! 옆으로 피해!');
    }
    if (o.phase === 'warn') {
      o.t += dg;
      o.warn.material.opacity = 0.5 + 0.5 * Math.sin(o.t * 18);
      o.warn.scale.setScalar(1 + 0.15 * Math.sin(o.t * 9));
      if (o.t > 0.3) {
        o.mesh.visible = true;
        const k = Math.min(1, (o.t - 0.3) / 1.3);
        o.mesh.position.y = o.baseY + (1 - k * k) * 26;
        o.rock.rotation.x += dg * 5; o.rock.rotation.z += dg * 3;
        if (Math.random() < 0.6) this._burstAt(o.mesh.position.x, o.mesh.position.y + 1, o.mesh.position.z, 0xff8a2a, 1, 1);
        if (k >= 1) {
          o.phase = 'landed'; o.warn.visible = false; o.fire.scale.setScalar(2);
          this.shake = 0.35; this.audio.play('impact', { vol: 0.8 });
          this._burstAt(o.mesh.position.x, o.mesh.position.y + 0.5, o.mesh.position.z, 0xff9a3a, 18, 5);
        }
      }
    }
  }

  _hitObstacle(o) {
    o.hit = true;
    const P = this.p;
    if (this.effects.shield > 0 || this.effects.rocket > 0) { this._smash(o, true); return; }
    if (P.inv > 0) return;
    this.hearts--; this.lost++; this.hitT = 0.45;
    P.inv = 2.0; this.shake = 0.5;
    this.audio.play('impact'); this.audio.play('hurt', { vol: 0.6 });
    this.hud.hurt(this.hearts);
    this._smash(o, false);
    if (this.hearts <= 0) this._over();
  }

  _cleared() {
    this.score += 10;
    this._burst(this.p.lat, 1.4, -0.5, 0x7dff7a, 10, 3.5);
    this.audio.tone([1319, 1568], { dur: 0.08, gap: 0.06, vol: 0.08, type: 'triangle' });
  }

  _smash(o, bonus) {
    const m = o.mesh.position;
    this.audio.play('break');
    for (let i = 0; i < 10; i++) {
      const b = ASSETS.gltf.brickPart.scene.clone(); b.scale.setScalar(0.75);
      b.position.set(m.x + rand(-2, 2), m.y + rand(0.3, 1.5), m.z + rand(-0.5, 0.5));
      this.scene.add(b);
      const fwd = this._fwd(this.p.s);
      this.parts.push({ obj: b, v: new THREE.Vector3(rand(-4, 4) + fwd.x * 6, rand(4, 8), rand(-4, 4) + fwd.z * 6), life: 1.1, rot: rand(-8, 8), mesh: true });
    }
    o.mesh.visible = false; if (o.warn) o.warn.visible = false;
    o.dead = true;
    if (bonus) { this._burstAt(m.x, m.y + 1.5, m.z, 0xffcf33, 16, 5); this.coins += 2; this.score += 20; this.hud.coin(this.coins); }
  }

  _kill(o) { o.dead = true; if (o.mesh) this.scene.remove(o.mesh); if (o.warn) this.scene.remove(o.warn); }

  _getCoin(o) {
    this._kill(o);
    this.coins++; this.score += 10;
    this.audio.play('coin', { vol: 0.55, rate: 1 + (this.coins % 5) * 0.04 });
    this._burstAt(o.mesh.position.x, o.mesh.position.y + 0.4, o.mesh.position.z, 0xffd84a, 5, 2.5);
    this.hud.coin(this.coins);
  }

  _fwd(s) { const y = this.track.at(s).yaw; return { x: Math.sin(y), z: -Math.cos(y) }; }

  _cleanup() {
    const s = this.p.s - 25;
    if (++this.frameN % 20 === 0) {
      this.tiles = this.tiles.filter(t => { if (t.s < s) { this.scene.remove(t.obj); return false; } return true; });
    }
    if (this.objs.length > 400) this.objs = this.objs.filter(o => !o.dead);
  }

  // ----- 점프대 비행 + 공중 묘기 -----
  _launch(s1, H, dur, tricks) {
    const P = this.p, T = this.track;
    const lane = Math.round(P.lat / LW);
    P.fly = { t: 0, dur, s0: P.s, s1, y0: P.y, y1: T.ground(s1, lane), H };
    P.grounded = false; P.vy = 0;
    this.audio.play('whoosh'); this.audio.play('jump', { rate: 0.8 });
    this.fovKick = 10; this.combo = 0;
    this._burst(P.lat, 0.3, 0, 0xffcf33, 16, 4);
    if (tricks) this._spawnStars(3 + Math.min(2, this.level));
  }

  _land() {
    const P = this.p, T = this.track;
    P.fly = null;
    const g = T.ground(P.s, Math.round(P.lat / LW));
    if (P.y > g + 0.3) { P.grounded = false; P.vy = -2; }
    else { P.y = g; P.grounded = true; P.vy = 0; this.audio.play('land'); this._burst(P.lat, 0, 0, 0xffffff, 10, 3); }
    for (const st of this.trickStars) this.targets.remove(st);
    this.trickStars = [];
    if (this.combo > 0) { this.audio.fanfare(); this._burst(P.lat, 1.5, 0, 0xffcf33, 24, 5); this.audio.say(this.combo >= 3 ? '대단해! 묘기 성공!' : '묘기 성공!'); }
  }

  _spawnStars(n) {
    const slots = [...STAR_SLOTS].sort(() => Math.random() - 0.5).slice(0, n);
    this.trickStars = slots.map(([x, y], i) => {
      const st = this.targets.add('game', {
        x, y, r: 0.075, limbs: 'hands', dwell: 0.06, born: performance.now() + i * 120,
        draw: (ctx, tg, W, H) => this._drawStar(ctx, tg, W, H),
        onHit: () => this._trick(st),
      });
      return st;
    });
    this.audio.say('별을 터치해!');
  }

  _trick(st) {
    this.targets.remove(st);
    this.trickStars = this.trickStars.filter(x => x !== st);
    this.combo++;
    const pts = 100 * this.combo;
    this.score += pts;
    this.p.spinT += Math.PI * 2;
    this.audio.tone([784 + this.combo * 120, 1175 + this.combo * 120], { dur: 0.12, gap: 0.05, vol: 0.16 });
    this._burst(this.p.lat, 1.2, 0, 0xffcf33, 12, 4);
    // 점수 숫자가 떠오른다
    const pop = this.targets.add('game', {
      x: st.x, y: st.y, r: 0, limbs: 'none', dwell: 999, born: performance.now(),
      draw: (ctx, tg, W, H) => {
        const age = (performance.now() - tg.born) / 1000;
        if (age > 0.9) { this.targets.remove(tg); return; }
        ctx.save(); ctx.globalAlpha = 1 - age / 0.9;
        ctx.font = `${Math.min(W, H) * 0.07}px Lilita, Jua, sans-serif`; ctx.textAlign = 'center';
        ctx.fillStyle = '#ffcf33'; ctx.strokeStyle = '#000'; ctx.lineWidth = 6;
        ctx.strokeText('+' + pts, tg.x * W, tg.y * H - age * 80); ctx.fillText('+' + pts, tg.x * W, tg.y * H - age * 80);
        ctx.restore();
      },
      onHit() {},
    });
  }

  // ----- 갈림길 -----
  _junction(dg, inp) {
    const jx = this.jx; if (!jx) return;
    const P = this.p;
    if (jx.chosen == null) {
      if (!jx.shown && P.s > jx.s - 30) {
        jx.shown = true;
        this.audio.say('갈림길이다! 손으로 길을 골라!');
        this.audio.tone([523, 659, 784], { dur: 0.15, gap: 0.08, vol: 0.15 });
        jx.targets = [-1, 0, 1].map(dir => this.targets.add('game', {
          x: CHOICE_POS[dir][0], y: CHOICE_POS[dir][1], r: 0.1, limbs: 'hands', dwell: 0.12, dir, born: performance.now(),
          draw: (ctx, tg, W, H) => this._drawChoice(ctx, tg, W, H),
          onHit: () => this._choose(dir),
        }));
      }
      if (jx.shown) {
        const waited = this.time - (jx.shownAt ??= this.time);
        if (this.tutorial) { // 연습에서는 기다려 주고 다시 알려준다
          if (waited - (jx.lastSay ?? 0) > 6) { jx.lastSay = waited; this.audio.say('파랑, 노랑, 분홍 버튼 중에 하나를 손으로 터치해!'); }
        } else if (waited > 8) this._choose(0); // 8초 동안 안 고르면 앞으로
      }
    }
    for (const st of jx.stubs) {
      if (!st.fall) continue;
      st.fall += dg;
      st.group.position.y -= st.fall * 12 * dg;
      if (st.fall > 2.5) { this.scene.remove(st.group); st.fall = 0; st.gone = true; }
    }
    if (jx.chosen != null && jx.stubs.every(s => s.gone || s.dir === jx.chosen)) { if (P.s > jx.s + 30) this.jx = null; }
  }

  _choose(dir) {
    const jx = this.jx; if (!jx || jx.chosen != null) return;
    jx.chosen = dir;
    for (const t of jx.targets) this.targets.remove(t);
    const T = this.track, s0 = T.end;
    for (const st of jx.stubs) { if (st.dir === dir) { this.scene.remove(st.group); st.gone = true; } else st.fall = 0.01; }
    T.extend(16, dir * 0.6); T.extend(14);
    this._tiles(s0, T.end);
    this._coinLine(s0 + 4, 12, 0);
    this.level++; this.flavor = dir;
    // 슝!
    this.effects.boost = 1.6;
    this.p.speed = Math.max(this.p.speed, 13);
    this.fovKick = 14;
    this.audio.play('whoosh'); this.audio.powerup();
    this.audio.say(['왼쪽 길로 슝!', '앞으로 슝!', '오른쪽 길로 슝!'][dir + 1]);
    this._burst(this.p.lat, 1, 0, 0x4fe3ff, 20, 5);
    if (this.tutorial) this.tutChose = true;
  }

  // ----- 아이템 -----
  _popItem(o) {
    o.popped = true;
    this._burstAt(o.mesh.position.x, o.mesh.position.y + 0.5, o.mesh.position.z, 0xffcf33, 14, 4);
    this.scene.remove(o.mesh); o.dead = true;
    const pool = { shield: 3, magnet: 3, rocket: 2, laser: 3 };
    if (this.hearts < 3) pool.heart = 3;
    const kind = pickW(pool);
    const v = o.mesh.position.clone().project(this.camera);
    this._bubble(kind, o.pos, [(v.x + 1) / 2, (1 - v.y) / 2], 4.5);
    const where = o.pos === 'up' ? '위에' : o.pos === 'left' ? '왼쪽에' : '오른쪽에';
    this.hud.cue(`${where} 아이템! 손으로 잡아!`, '#ffcf33');
    this.audio.say(`${where} 아이템! 손으로 잡아!`);
  }

  _bubble(kind, pos, from, life) {
    const to = BUBBLE_POS[pos];
    const b = { kind, pos, x: from[0], y: from[1], tx: to[0], ty: to[1], life, max: life };
    this.bubbles.push(b);
    this.audio.play('select');
    b.target = this.targets.add('game', {
      x: to[0], y: to[1], r: 0.1, limbs: 'hands', dwell: 0.12,
      draw: (ctx, t, W, H) => this._drawBubble(ctx, b, W, H, t),
      onHit: () => this._collect(b),
    });
  }

  _bubbles(dt) {
    for (const b of this.bubbles) {
      b.life -= dt;
      b.x = damp(b.x, b.tx, 0.18, dt); b.y = damp(b.y, b.ty, 0.18, dt);
      if (b.target) { b.target.x = b.x; b.target.y = b.y; }
      if (b.life <= 0 && !b.done) { b.done = true; this.targets.remove(b.target); }
    }
    this.bubbles = this.bubbles.filter(b => !b.done);
  }

  _collect(b) {
    if (b.done) return;
    b.done = true; this.targets.remove(b.target);
    const it = ITEMS[b.kind];
    this.audio.powerup();
    this._burst(this.p.lat, 1.5, 0, 0xffcf33, 16, 4);
    if (b.kind === 'heart') {
      this.hearts = Math.min(3, this.hearts + 1); this.hud.heal(this.hearts);
      this.hud.cue('하트 +1 ❤️', '#ff4fa3'); this.audio.say('하트 회복!');
      return;
    }
    if (this.inv.length >= 3) this.inv.shift();
    this.inv.push(b.kind);
    this.hud.items(this.inv);
    this.hud.cue(`${it.icon} ${it.name} 얻었다!`, '#ffcf33');
    this.audio.say(`${it.name} 얻었다! 사용 버튼을 터치해!`);
    if (this.inv.length === 1) this._useBtn(true);
  }

  _useBtn(move) {
    if (this.useTarget) { this.targets.remove(this.useTarget); this.useTarget = null; }
    if (!this.inv?.length) return;
    if (move) this.btnSpot = pick(Object.keys(BTN_POS).filter(k => k !== this.btnSpot));
    this.btnTimer = rand(4, 6);
    const [x, y] = BTN_POS[this.btnSpot];
    const foot = this.btnSpot.startsWith('F');
    const t = this.targets.add('game', {
      x, y, r: 0.095, limbs: 'any', dwell: 0.15, born: performance.now(),
      draw: (ctx, tt, W, H) => this._drawUseBtn(ctx, t, W, H, foot),
      onHit: () => this._useItem(),
    });
    this.useTarget = t;
  }

  _useItem() {
    const kind = this.inv.shift();
    if (!kind) return;
    const it = ITEMS[kind];
    this.hud.items(this.inv);
    this.audio.say(it.say);
    if (kind === 'laser') this._laser();
    else { this.effects[kind] = it.dur; this.audio.powerup(); }
    if (kind === 'rocket') { this.audio.play('whoosh'); this.p.fly = null; }
    this.hud.cue(`${it.icon} ${it.name}!`, '#4fe3ff');
    this._useBtn(true);
  }

  _laser() {
    this.audio.play('blaster'); setTimeout(() => this.audio.play('blaster', { rate: 1.2 }), 120);
    const P = this.p;
    const gun = ASSETS.gltf.blaster.scene.clone(); gun.scale.setScalar(1.6); gun.rotation.y = Math.PI;
    gun.position.set(0.9, 1.0, 0); this.hero.add(gun);
    setTimeout(() => this.hero?.remove(gun), 900);
    const from = this.track.pos(P.s, P.lat, 0, new THREE.Vector3()); from.y = P.y + 1.2;
    for (const o of this.objs) {
      if (o.dead || !['jump', 'duck', 'lane', 'meteor'].includes(o.kind)) continue;
      const ds = o.s - P.s;
      if (ds > 0 && ds < 45 && (o.kind !== 'meteor' || o.phase !== 'wait')) {
        const to = o.mesh.position.clone(); to.y += 1;
        const len = from.distanceTo(to);
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 6), new THREE.MeshBasicMaterial({ color: 0x4fe3ff, transparent: true, blending: THREE.AdditiveBlending }));
        beam.position.copy(from).lerp(to, 0.5);
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
        this.scene.add(beam); this.parts.push({ obj: beam, v: new THREE.Vector3(), life: 0.35, beam: true });
        this._smash(o, false); this.coins += 2; this.score += 20;
      } else if (o.kind === 'meteor' && o.phase === 'wait' && ds < 45) this._kill(o);
    }
    this.hud.coin(this.coins);
    this.shake = 0.3;
  }

  // ----- 연습(튜토리얼) -----
  _skipBtn() {
    this.targets.add('game', {
      x: 0.1, y: 0.86, r: 0.075, limbs: 'hands', dwell: 1.0, skip: true,
      draw: (ctx, tg, W, H) => {
        const x = tg.x * W, y = tg.y * H, r = tg.r * Math.min(W, H);
        ctx.save(); ctx.translate(x, y);
        ctx.fillStyle = '#000a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = r * 0.08;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `${r * 0.8}px sans-serif`; ctx.fillText('⏭', 0, -r * 0.12);
        ctx.font = `${r * 0.3}px Jua, sans-serif`; ctx.fillText('건너뛰기', 0, r * 0.55);
        if (tg.prog > 0) { ctx.strokeStyle = '#7dff7a'; ctx.lineWidth = r * 0.16; ctx.beginPath(); ctx.arc(0, 0, r * 1.05, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * tg.prog); ctx.stroke(); }
        ctx.restore();
      },
      onHit: () => this.skipTutorial(),
    });
  }
  skipTutorial() {
    if (!this.tutorial || this.state === 'tutdone') return;
    this.hud.tut(null); this.hud.cue('');
    this.targets.clear('game'); this.bubbles = []; this.trickStars = [];
    this.state = 'tutdone'; this.endTimer = 2.2;
    this.audio.play('select'); this.audio.say('바로 시작!');
  }

  _tut(dt, inp) {
    const T = this.tut ||= { i: -1, wait: 0.3, prog: 0, sigT: 0, lastJump: inp.jumpCount, wasDuck: false };
    if (T.wait > 0) { T.wait -= dt; if (T.wait <= 0) this._tutNext(inp); return; }
    const st = TUT[T.i]; if (!st) return;
    T.sigT -= dt;
    if (st.signal && T.sigT <= 0) { this.hud.signal(st.signal); T.sigT = 1.7; }
    let add = 0;
    if (st.id === 'run') { if (inp.intensity > 0.25) add = dt; }
    else if (st.id === 'jump') { if (inp.jumpCount !== T.lastJump) { T.lastJump = inp.jumpCount; add = 1; } }
    else if (st.id === 'duck') { if (inp.ducking && !T.wasDuck) add = 1; T.wasDuck = inp.ducking; }
    else if (st.id === 'left') { if (inp.lane === -1) add = 1; }
    else if (st.id === 'right') { if (inp.lane === 1) add = 1; }
    else if (st.id === 'center') { if (inp.lane === 0) add = 1; }
    else if (st.id === 'grab') { if (this.inv.length) add = 1; }
    else if (st.id === 'use') { if (this.effects.shield > 0) add = 1; }
    else if (st.id === 'choose') { if (this.tutChose) add = 1; }
    T.prog = Math.min(st.need, T.prog + add);
    if (st.id === 'choose' && this.jx?.shown && this.jx.chosen == null) this.hud.tut(null); // 버튼을 가리지 않게 잠깐 숨김
    else this.hud.tut(st, T.prog / st.need, T.i, TUT.length);
    if (T.prog >= st.need) {
      this.audio.powerup();
      this._burst(this.p.lat, 1.5, -0.5, 0x7dff7a, 24, 5);
      this.hud.tut(st, 1, T.i, TUT.length, true);
      this.audio.say(['잘했어!', '최고야!', '멋져!'][T.i % 3]);
      T.wait = 1.6;
    }
  }
  _tutNext(inp) {
    const T = this.tut;
    T.i++; T.prog = 0; T.sigT = 0.6; T.lastJump = inp.jumpCount; T.wasDuck = inp.ducking;
    const st = TUT[T.i];
    if (!st) {
      this.hud.tut(null);
      this.state = 'tutdone'; this.endTimer = 0;
      this.targets.clear('game'); this.bubbles = [];
      this.audio.fanfare(); this.audio.say('연습 끝! 이제 진짜 게임 시작!');
      this.hud.center('🎉');
      return;
    }
    this.audio.say(st.say);
    this.hud.tut(st, 0, T.i, TUT.length);
    if (st.id === 'grab') this._bubble('shield', 'right', [0.6, 0.3], 9999);
    if (st.id === 'choose') { this.tutChose = false; this.tutJunctionAt = this.p.s + 20; if (this.track.end > this.tutJunctionAt && !this.jx) { this.track.pts.length = Math.round((this.p.s + 30) / 0.5) + 1; this.tiles.filter(t => t.s > this.p.s + 30).forEach(t => this.scene.remove(t.obj)); this.tiles = this.tiles.filter(t => t.s <= this.p.s + 30); this._makeJunction(); } }
  }

  // ----- 끝 -----
  _clear() {
    this.state = 'clear'; this.endTimer = 0;
    this.audio.music('clear'); this.audio.fanfare(); this.audio.say('골인! 스테이지 클리어!');
    this.hud.center('골인!', '스테이지 클리어');
    this.targets.clear('game'); this.bubbles = []; this.trickStars = [];
    for (let i = 0; i < 80; i++) this._burst(this.p.lat + rand(-4, 4), rand(1, 6), -rand(1, 5), new THREE.Color().setHSL(Math.random(), 0.9, 0.6).getHex(), 1, 6);
  }
  _over() {
    this.state = 'over'; this.endTimer = 0;
    this.audio.stopMusic(); this.audio.play('fall'); this.audio.say('게임 오버! 다시 해 보자!');
    this.hud.center('게임 오버', '괜찮아, 다시 해 보자!');
    this.targets.clear('game'); this.bubbles = []; this.trickStars = [];
  }
  _ending(dt) {
    this.endTimer += dt;
    const P = this.p;
    if (this.state === 'clear') { P.speed = damp(P.speed, 0, 0.5, dt); P.s += P.speed * dt; P.y = this.track.ground(P.s, 0) + Math.abs(Math.sin(this.endTimer * 5)) * 0.9; }
    else P.speed = damp(P.speed, 0, 0.2, dt);
    if (this.endTimer > 3 && !this.ended) {
      this.ended = true;
      this.hud.center('');
      if (this.state === 'tutdone') { this.onEnd?.({ tutorial: true, stage: this.stageIdx }); return; }
      const stars = this.state === 'clear' ? 1 + (this.coins >= this.coinsTotal * 0.5 ? 1 : 0) + (this.lost === 0 ? 1 : 0) : 0;
      this.onEnd?.({ cleared: this.state === 'clear', stars, coins: this.coins, total: this.coinsTotal, score: this.score, dist: Math.round(this.dist), len: this.S.len, stage: this.stageIdx });
    }
  }

  // ----- 그리기/애니메이션 -----
  _anim(name, fade = 0.15) {
    const a = this.acts[name]; if (!a || this.curAct === a) return;
    a.reset().fadeIn(fade).play(); this.curAct?.fadeOut(fade); this.curAct = a;
  }

  _animate(dt, inp) {
    const P = this.p; if (!P) return;
    const T = this.track, t = performance.now() / 1000;
    const pp = T.at(P.s);
    // 주인공
    T.pos(P.s, P.lat, 0, this.hero.position); this.hero.position.y = P.y;
    this.hero.rotation.y = -pp.yaw;
    P.spin = damp(P.spin, P.spinT, 0.12, dt);
    const sq = 1 - P.duck * 0.45, k = this.heroFit;
    this.heroModel.scale.set(k * (1 + P.duck * 0.15), k * sq, k);
    this.heroModel.rotation.x = -P.duck * 0.35 - P.spin;
    this.heroModel.rotation.z = damp(this.heroModel.rotation.z, (P.lane * LW - P.lat) * 0.25, 0.1, dt);
    this.hero.visible = !(P.inv > 0 && Math.floor(t * 12) % 2 === 0);
    this.hitT = Math.max(0, (this.hitT || 0) - dt);
    if (this.state === 'over') this._anim('over');
    else if (this.state === 'clear' && P.speed < 2) { this._anim('cheer'); this.heroModel.rotation.y = damp(this.heroModel.rotation.y, 0, 0.3, dt); }
    else if (!P.grounded || P.fly) this._anim('jump', 0.08);
    else if (this.hitT > 0) this._anim('hit', 0.05);
    else if (P.speed > 0.6) { this._anim('run'); this.curAct.timeScale = 0.55 + P.speed * this.heroDef.runRate; }
    else this._anim('idle');
    this.mixer.update(dt);
    const gnd = T.ground(P.s, Math.round(P.lat / LW));
    this.shadow.visible = gnd > -999;
    T.pos(P.s, P.lat, 0, this.shadow.position); this.shadow.position.y = gnd + 0.04;
    this.shadow.rotation.set(-Math.PI / 2, 0, 0);
    this.shadow.scale.setScalar(Math.max(0.3, 1 - (P.y - gnd) * 0.2));
    this.shieldBall.visible = this.effects?.shield > 0;
    if (this.shieldBall.visible) { this.shieldBall.material.opacity = 0.22 + 0.08 * Math.sin(t * 8); this.shieldBall.rotation.y += dt; }
    this.flame.visible = this.effects?.rocket > 0;
    if (this.flame.visible) { this.flame.scale.set(1.2 + Math.random() * 0.4, 2.2 + Math.random(), 1); if (Math.random() < 0.7) this._burst(P.lat, 0.2, 0.6, 0xff9f1a, 1, 1.5, false, P.y); }
    this.magnetRing.visible = this.effects?.magnet > 0;
    if (this.magnetRing.visible) this.magnetRing.scale.setScalar(1 + 0.15 * Math.sin(t * 10));
    if (P.speed > 3 && P.grounded && Math.random() < P.speed * 0.006) this._burst(P.lat + rand(-0.3, 0.3), 0.1, -0.6, 0xffffff, 1, 0.8, false, P.y);

    // 카메라: 길을 따라 뒤에서
    const cam = this.camera;
    const jxLook = this.jx?.shown && this.jx.chosen == null;
    // 주인공 바로 뒤 어깨 너머(주인공이 화면 아래쪽에 살짝 크게 보이게)
    const back = T.pos(Math.max(0, P.s - 3.6), P.lat * 0.8 + 1.0, 0, new THREE.Vector3()); // 오른쪽 어깨 너머: 다리가 달리는 게 보이게
    back.y = P.y + 2.1 + (jxLook ? 2.2 : 0) + (P.fly ? 0.8 : 0);
    cam.position.lerp(back, 1 - Math.exp(-dt / 0.12));
    this.shake = Math.max(0, this.shake - dt);
    if (this.shake > 0) cam.position.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), 0).multiplyScalar(this.shake * 0.5));
    const look = T.pos(Math.min(T.end, P.s + 14), P.lat * 0.6 + 0.3, 0, new THREE.Vector3());
    look.y = (P.y + T.at(Math.min(T.end, P.s + 14)).y) / 2 + 1.9;
    if (!this._look) this._look = look.clone();
    this._look.lerp(look, 1 - Math.exp(-dt / 0.1));
    cam.lookAt(this._look);
    this.fovKick = damp(this.fovKick, 0, 0.5, dt);
    const fov = this.baseFov + this.fovKick + (this.effects?.boost > 0 ? 6 : 0);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = damp(cam.fov, fov, 0.15, dt); cam.updateProjectionMatrix(); }
    this.sky.position.copy(cam.position);
    this.planet.rotation.y += dt * 0.02;
    this.stars.rotation.z += dt * 0.003;
    this.sun.position.set(this.hero.position.x + 4, this.hero.position.y + 10, this.hero.position.z + 6);
    this.sun.target.position.copy(this.hero.position);

    for (const d of this.decor) {
      d.rotation.y += d.userData.spin * dt;
      if (d.userData.s < P.s - 25) this._placeDecor(d, P.s + rand(120, 175));
    }
    for (const sh of this.ships) {
      const u = sh.userData;
      if (!u.v || u.life <= 0) {
        // 멀리 앞에서 나타나 옆/위로 스쳐 지나간다
        const s0 = Math.min(T.end, P.s + rand(90, 150)), side = pick([-1, 1]);
        T.pos(s0, side * rand(14, 30), rand(6, 18), sh.position);
        const toward = T.pos(Math.max(0, P.s - 40), side * rand(8, 20), rand(4, 14), new THREE.Vector3());
        u.v = toward.sub(sh.position).normalize().multiplyScalar(rand(18, 30));
        u.life = 7;
        sh.lookAt(sh.position.clone().add(u.v));
      }
      u.life -= dt;
      sh.position.addScaledVector(u.v, dt);
    }
    if (this.goalSwirl) { this.goalSwirl.rotation.z += dt * 1.5; this.goalSwirl.material.opacity = 0.4 + 0.2 * Math.sin(t * 4); }
    if (this.fans) this.fans.forEach((f, i) => { f.position.y = Math.abs(Math.sin(t * 5 + i)) * 0.6; });
    for (const tl of this.tiles) if (tl.blink) tl.obj.visible = Math.sin(t * 10) > -0.6;
    for (const o of this.objs) {
      if (o.dead) continue;
      if (o.kind === 'coin') o.mesh.rotation.y = t * 3 + o.s * 0.3;
      else if (o.kind === 'item') { o.mesh.rotation.y = t * 1.5; o.mesh.position.y = o.baseY + Math.sin(t * 2.5) * 0.25; }
      else if (o.kind === 'duck') { o.drones.forEach((d, i) => { d.position.y = 1.55 + Math.sin(t * 4 + i + o.bob) * 0.08; }); o.beamGlow.material.opacity = 0.2 + 0.15 * Math.sin(t * 20); }
      else if (o.kind === 'lane' && o.arrow) o.arrow.material.opacity = 0.5 + 0.5 * Math.sin(t * 8);
      else if (o.kind === 'jump' && o.bar) { const k = 0.5 + 0.5 * Math.sin(t * 10); o.bar.material.opacity = 0.5 + 0.5 * k; o.halo.material.opacity = 0.25 + 0.45 * k; }
      else if (o.kind === 'meteor' && o.phase === 'landed') o.fire.material.opacity = 0.6 + 0.3 * Math.sin(t * 12);
    }
    for (const p of this.parts) {
      p.life -= dt;
      if (p.beam) p.obj.material.opacity = Math.max(0, p.life / 0.35);
      else {
        p.v.y -= (p.mesh ? 18 : 6) * dt;
        p.obj.position.addScaledVector(p.v, dt);
        if (p.mesh) { p.obj.rotation.x += p.rot * dt; p.obj.rotation.z += p.rot * dt; }
        else p.obj.material.opacity = Math.max(0, p.life / p.max);
      }
      if (p.life <= 0) this.scene.remove(p.obj);
    }
    this.parts = this.parts.filter(p => p.life > 0);
  }

  // 주인공 기준(옆 lat, 높이 up, 앞 fwd) 위치에 반짝이
  _burst(lat, up, fwd, color, n, spd, ground = false, baseY) {
    const P = this.p, T = this.track;
    const s = P.s + fwd, p = T.pos(s, lat, 0, V);
    const y = (ground ? T.ground(s, Math.round(lat / LW)) : (baseY ?? P.y)) + up;
    this._burstAt(p.x, y, p.z, color, n, spd);
  }
  _burstAt(x, y, z, color, n, spd) {
    if (this.parts.length > 260) return;
    for (let i = 0; i < n; i++) {
      const m = this.partMat.clone(); m.color.setHex(color);
      const s = new THREE.Sprite(m); s.position.set(x, y, z); s.scale.setScalar(rand(0.2, 0.45));
      this.scene.add(s);
      const life = rand(0.4, 0.9);
      this.parts.push({ obj: s, v: new THREE.Vector3(rand(-1, 1), rand(0.2, 1.2), rand(-1, 1)).multiplyScalar(spd), life, max: life });
    }
  }

  // ----- 화면 위 버튼 그리기 -----
  _circle(ctx, r, c0, c1, c2, glow) {
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    g.addColorStop(0, c0); g.addColorStop(0.6, c1); g.addColorStop(1, c2);
    ctx.fillStyle = g; ctx.shadowColor = glow; ctx.shadowBlur = 28;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = r * 0.1; ctx.strokeStyle = '#fff'; ctx.stroke();
  }
  _prog(ctx, r, p) { if (p > 0) { ctx.strokeStyle = '#7dff7a'; ctx.lineWidth = r * 0.2; ctx.beginPath(); ctx.arc(0, 0, r * 0.85, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); ctx.stroke(); } }
  _label(ctx, text, y, size) {
    ctx.font = `${size}px Jua, sans-serif`; ctx.fillStyle = '#fff'; ctx.lineWidth = size * 0.28; ctx.strokeStyle = '#000';
    ctx.strokeText(text, 0, y); ctx.fillText(text, 0, y);
  }

  _drawBubble(ctx, b, W, H, tg) {
    const it = ITEMS[b.kind], r = tg.r * Math.min(W, H) * 1.15;
    const k = b.life / b.max, pulse = 1 + Math.sin(performance.now() / 120) * 0.05;
    ctx.save(); ctx.translate(b.x * W, b.y * H); ctx.scale(pulse, pulse);
    this._circle(ctx, r, '#fffbe0', '#ffd84a', '#ff9f1a', '#ffcf33');
    if (k < 1) { ctx.lineWidth = r * 0.12; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r * 1.12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke(); }
    ctx.font = `${r}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(it.icon, 0, r * 0.05);
    this._label(ctx, '잡아!', r * 1.45, r * 0.36);
    this._prog(ctx, r, tg.prog);
    ctx.restore();
  }

  _drawUseBtn(ctx, tg, W, H, foot) {
    const kind = this.inv[0]; if (!kind) return;
    const it = ITEMS[kind], r = tg.r * Math.min(W, H);
    const age = (performance.now() - tg.born) / 1000, pop = Math.min(1, age * 4);
    const warn = this.btnTimer < 1.2 && Math.floor(age * 8) % 2 === 0;
    ctx.save(); ctx.translate(tg.x * W, tg.y * H); ctx.scale(pop, pop);
    this._circle(ctx, r, '#e8fcff', warn ? '#ff7ab8' : '#4fe3ff', warn ? '#d01e6e' : '#1e8fd6', '#4fe3ff');
    ctx.font = `${r * 0.9}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(it.icon, 0, -r * 0.05);
    this._label(ctx, foot ? '발로 사용!' : '손으로 사용!', foot ? -r * 1.4 : r * 1.45, r * 0.34);
    this._prog(ctx, r, tg.prog);
    ctx.restore();
  }

  _drawStar(ctx, tg, W, H) {
    const age = (performance.now() - tg.born) / 1000; if (age < 0) return;
    const r = tg.r * Math.min(W, H) * Math.min(1, age * 5) * (1 + 0.08 * Math.sin(age * 12));
    ctx.save(); ctx.translate(tg.x * W, tg.y * H); ctx.rotate(age * 2);
    ctx.shadowColor = '#ffcf33'; ctx.shadowBlur = 30;
    ctx.fillStyle = '#ffd84a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = r * 0.1;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
    ctx.restore();
  }

  _drawChoice(ctx, tg, W, H) {
    const r = tg.r * Math.min(W, H);
    const age = (performance.now() - tg.born) / 1000, pop = Math.min(1, age * 4) * (1 + 0.05 * Math.sin(age * 8));
    ctx.save(); ctx.translate(tg.x * W, tg.y * H); ctx.scale(pop, pop);
    this._circle(ctx, r, ...CHOICE_COL[tg.dir], CHOICE_COL[tg.dir][1]);
    // 화살표
    ctx.save(); ctx.rotate(tg.dir * Math.PI / 2);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0008'; ctx.lineWidth = r * 0.06;
    ctx.beginPath(); ctx.moveTo(0, -r * 0.62); ctx.lineTo(r * 0.45, -r * 0.1); ctx.lineTo(r * 0.18, -r * 0.1); ctx.lineTo(r * 0.18, r * 0.45);
    ctx.lineTo(-r * 0.18, r * 0.45); ctx.lineTo(-r * 0.18, -r * 0.1); ctx.lineTo(-r * 0.45, -r * 0.1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.font = `${r * 0.5}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(CHOICE_ICON[tg.dir], r * 0.75, r * 0.7);
    this._prog(ctx, r, tg.prog);
    ctx.restore();
  }
}
