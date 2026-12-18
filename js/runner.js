// 🏃 우주 달리기 — 제자리 달리기로 앞으로 가는 3D 러너
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export const STAGES = [
  { name: '달 기지', len: 420, maxSpeed: 8.5, gap: [24, 32], types: { jump: 3, duck: 3, lane: 3 }, sky: [0x050a24, 0x1b2a6e], fog: 0x0c1440,
    hue: 205, planet: 'earth', transpose: 0, color: '#6fb6ff', glow: '#4fa8ff' },
  { name: '화성', len: 520, maxSpeed: 9.5, gap: [20, 28], types: { jump: 3, duck: 3, lane: 3, meteor: 2 }, sky: [0x12030c, 0x5e1a24], fog: 0x2a0b18,
    hue: 14, planet: 'mars', transpose: 2, color: '#ff7a4f', glow: '#ff5a2a' },
  { name: '우주정거장', len: 620, maxSpeed: 10.5, gap: [16, 24], types: { jump: 3, duck: 3, lane: 3, meteor: 3 }, sky: [0x0b0221, 0x46187a], fog: 0x1a0a3a,
    hue: 290, planet: 'ringed', transpose: 5, color: '#c77dff', glow: '#b04fff' },
];

export const ITEMS = {
  shield: { icon: '🛡️', name: '방패', dur: 8, say: '방패!' },
  magnet: { icon: '🧲', name: '자석', dur: 10, say: '자석!' },
  rocket: { icon: '🚀', name: '로켓', dur: 5, say: '로켓 발사!' },
  laser:  { icon: '💥', name: '레이저', dur: 0, say: '레이저!' },
  heart:  { icon: '❤️', name: '하트', dur: 0, say: '하트 회복!' },
};

export const TUT = [
  { id: 'run', icon: '🏃', word: '제자리 달리기', say: '제자리에서 달려 봐! 무릎을 높이 들어!', need: 3, signal: 'run' },
  { id: 'jump', icon: '⬆️', word: '점프', say: '화면 위가 노랗게 빛나면 점프! 두 번 뛰어 봐!', need: 2, signal: 'jump' },
  { id: 'duck', icon: '⬇️', word: '숙이기', say: '화면 아래가 분홍색으로 빛나면 쭈그려 앉아! 두 번 해 봐!', need: 2, signal: 'duck' },
  { id: 'left', icon: '⬅️', word: '왼쪽', say: '초록 불빛 쪽으로 한 걸음! 왼쪽으로 가 봐!', need: 1, signal: 'left' },
  { id: 'right', icon: '➡️', word: '오른쪽', say: '이번엔 오른쪽으로!', need: 1, signal: 'right' },
  { id: 'center', icon: '⏺️', word: '가운데', say: '가운데로 돌아와!', need: 1, signal: 'stay' },
  { id: 'grab', icon: '✋', word: '아이템 잡기', say: '노란 공에 아이템이 들어 있어. 손으로 터치해서 잡아!', need: 1 },
  { id: 'use', icon: '🦶', word: '아이템 사용', say: '파란 버튼을 손이나 발로 터치하면 아이템을 써! 버튼은 자리를 바꾸니까 잘 봐!', need: 1 },
];

const LW = 1.8;              // 줄 간격
const TILE = 5;              // 바닥 타일 길이
const NTILE = 34;
const GRAV = 19, JUMP_V = 7.8;
const BUBBLE_POS = { up: [0.5, 0.1], left: [0.12, 0.4], right: [0.88, 0.4] };
const BTN_POS = { L: [0.12, 0.42], R: [0.88, 0.42], TL: [0.2, 0.13], TR: [0.8, 0.13], FL: [0.3, 0.86], FR: [0.7, 0.86] };

const rand = (a, b) => a + Math.random() * (b - a);
const pickW = w => { const e = Object.entries(w); let r = Math.random() * e.reduce((s, x) => s + x[1], 0); for (const [k, v] of e) if ((r -= v) < 0) return k; return e[0][0]; };
const damp = (a, b, tau, dt) => a + (b - a) * (1 - Math.exp(-dt / tau));

// ---------- 공용 자원 불러오기 ----------
const loader = new GLTFLoader();
const MODELS = {
  platform: 'assets/platformer/models/platform-large.glb', platSmall: 'assets/platformer/models/platform.glb',
  platMed: 'assets/platformer/models/platform-medium.glb', round: 'assets/platformer/models/platform-grass-large-round.glb',
  coin: 'assets/platformer/models/coin.glb', block: 'assets/platformer/models/block-coin.glb', brick: 'assets/platformer/models/brick.glb',
  brickPart: 'assets/platformer/models/brick-particle.glb', flag: 'assets/platformer/models/flag.glb', cloud: 'assets/platformer/models/cloud.glb',
  hero: 'assets/platformer/models/character.glb', grass: 'assets/platformer/models/grass-small.glb',
  drone: 'assets/fps/models/enemy-flying.glb', wallLow: 'assets/fps/models/wall-low.glb', blaster: 'assets/fps/models/blaster.glb',
};
let ASSETS = null;
export async function loadAssets(onP) {
  if (ASSETS) return ASSETS;
  const out = { gltf: {}, tex: {} };
  const keys = Object.keys(MODELS); let n = 0;
  await Promise.all(keys.map(async k => { out.gltf[k] = await loader.loadAsync(MODELS[k]); onP?.(++n / (keys.length + 4)); }));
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
    } else { // 회색 계열은 살짝 단계 색을 입힌다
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
function retexture(obj, map) {
  obj.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.map = map; } });
  return obj;
}
function glowTexture(color) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, color); gr.addColorStop(0.35, color + '88'); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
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
    this.camera.fov = w / h < 1.2 ? 75 : 62;
    this.camera.updateProjectionMatrix();
  }

  // ----- 단계 만들기 -----
  build(stageIdx, tutorial = false) {
    const A = ASSETS, S = STAGES[stageIdx];
    this.stageIdx = stageIdx; this.S = S;
    const scene = new THREE.Scene();
    this.scene = scene;
    scene.fog = new THREE.Fog(S.fog, 45, 150);
    scene.background = new THREE.Color(S.sky[0]);

    // 빛
    scene.add(new THREE.HemisphereLight(0xffffff, new THREE.Color(S.sky[1]), 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(4, 10, 6); scene.add(sun);
    this.sun = sun; scene.add(sun.target);

    // 하늘(그라데이션) + 별 + 성운 + 행성
    this.sky = new THREE.Group(); scene.add(this.sky);
    const skyGeo = new THREE.SphereGeometry(600, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(S.sky[0]) }, bot: { value: new THREE.Color(S.sky[1]) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ float h = normalize(vP).y; gl_FragColor = vec4(mix(bot, top, smoothstep(-0.25, 0.55, h)), 1.); }',
    });
    this.sky.add(new THREE.Mesh(skyGeo, skyMat));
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
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(neb[i % 3]), transparent: true, opacity: 0.35, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
      s.position.set(rand(-400, 400), rand(40, 220), rand(-520, -380)); s.scale.setScalar(rand(220, 380));
      this.sky.add(s);
    }
    const pTex = S.planet === 'earth' ? A.tex.earth : A.tex.moon;
    const pMat = new THREE.MeshStandardMaterial({ map: pTex, roughness: 1, fog: false, emissive: S.planet === 'mars' ? 0x3a0800 : 0x000000 });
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

    // 텍스처(단계 색)
    const baseMap = findMap(A.gltf.platform.scene);
    this.stageMap = hueTexture(baseMap, S.hue);

    // 바닥 타일
    this.tiles = [];
    const laneMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 });
    for (let i = 0; i < NTILE; i++) {
      const t = new THREE.Group();
      const p = retexture(A.gltf.platform.scene.clone(), this.stageMap);
      p.scale.set(1.12, 1, 1.0); p.position.y = -0.55; t.add(p);
      for (const x of [-LW / 2, LW / 2]) {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 2.6), laneMat);
        strip.rotation.x = -Math.PI / 2; strip.position.set(x, 0.02, 0); t.add(strip);
      }
      if (Math.random() < 0.35) {
        const g = retexture(A.gltf.grass.scene.clone(), this.stageMap);
        g.position.set(Math.random() < 0.5 ? -2.5 : 2.5, 0, rand(-2, 2)); t.add(g);
      }
      t.position.z = -i * TILE + TILE;
      scene.add(t); this.tiles.push(t);
    }

    // 주변 장식(떠 있는 섬, 소행성)
    this.decor = [];
    const decoSrc = [A.gltf.platSmall, A.gltf.platMed, A.gltf.round, A.gltf.cloud];
    for (let i = 0; i < 26; i++) {
      const k = i % decoSrc.length;
      const o = retexture(decoSrc[k].scene.clone(), this.stageMap);
      if (k === 3) { o.traverse(m => { if (m.isMesh) { m.material.map = null; m.material.color.set(0x9aa0b8); m.material.flatShading = true; m.material.needsUpdate = true; } }); o.scale.setScalar(rand(1.5, 4)); }
      else o.scale.setScalar(rand(0.8, 1.6));
      this._placeDecor(o, -rand(0, 170));
      o.userData.spin = rand(-0.4, 0.4);
      scene.add(o); this.decor.push(o);
    }

    // 주인공
    this.hero = new THREE.Group();
    const model = SkeletonUtils.clone(A.gltf.hero.scene);
    model.scale.setScalar(1.75); model.rotation.y = Math.PI;
    this.heroModel = model; this.hero.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    this.acts = {};
    for (const c of A.gltf.hero.animations) this.acts[c.name] = this.mixer.clipAction(c);
    this.curAct = null; this._play('idle');
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: A.tex.shadow, transparent: true, depthWrite: false, opacity: 0.7 }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.03; this.shadow = sh; scene.add(sh);
    this.shieldBall = new THREE.Mesh(new THREE.SphereGeometry(1.25, 32, 16), new THREE.MeshBasicMaterial({ color: 0x4fe3ff, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.shieldBall.position.y = 0.9; this.shieldBall.visible = false; this.hero.add(this.shieldBall);
    this.flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ff9f1a'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.flame.scale.set(1.4, 2.6, 1); this.flame.position.set(0, 0.2, 0.7); this.flame.visible = false; this.hero.add(this.flame);
    const magnetRing = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.06, 8, 40), new THREE.MeshBasicMaterial({ color: 0xff4fa3 }));
    magnetRing.rotation.x = Math.PI / 2; magnetRing.position.y = 0.15; magnetRing.visible = false; this.magnetRing = magnetRing; this.hero.add(magnetRing);
    scene.add(this.hero);

    // 파티클 풀
    this.parts = [];
    this.partMat = new THREE.SpriteMaterial({ map: A.tex.particle, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });

    // 레벨 내용
    this.objs = [];
    this.coinsTotal = 0;
    if (!tutorial) this._generate();

    // 결승선
    const goal = new THREE.Group();
    const gate = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.3, 12, 48, Math.PI), new THREE.MeshStandardMaterial({ color: 0xffcf33, emissive: 0xff9f1a, emissiveIntensity: 0.8 }));
    gate.position.y = 0; goal.add(gate);
    for (const x of [-3.3, 3.3]) { const f = A.gltf.flag.scene.clone(); f.scale.setScalar(2.4); f.position.set(x, 0, 0); goal.add(f); }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ffcf33'), transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(12); glow.position.y = 2; goal.add(glow);
    goal.position.z = -S.len; scene.add(goal); this.goal = goal; goal.visible = !tutorial;
  }

  _placeDecor(o, z) {
    const side = Math.random() < 0.5 ? -1 : 1;
    o.position.set(side * rand(7, 26), rand(-6, 7), z);
    o.rotation.y = rand(0, 6);
  }

  _generate() {
    const S = this.S;
    let d = 40;
    const tut = this.stageIdx === 0 ? ['jump', 'duck', 'lane'] : [];
    let nextItem = this.stageIdx === 0 ? 70 : 50;
    const itemPos = ['left', 'right', 'up'];
    let ip = Math.floor(Math.random() * 3);
    while (d < S.len - 30) {
      const type = tut.length ? tut.shift() : pickW(S.types);
      const gap = rand(...S.gap) * (tut.length || d < 140 ? 1.25 : 1);
      const ob = this._obstacle(type, d);
      // 장애물 사이 코인
      const free = ob.free ?? [-1, 0, 1][Math.floor(Math.random() * 3)];
      if (type === 'jump') this._coinArc(d, Math.floor(Math.random() * 3) - 1);
      else this._coinLine(d + 5, Math.min(7, Math.floor((gap - 10) / 1.6)), type === 'lane' || type === 'meteor' ? (ob.free ?? free) : free);
      if (d + gap / 2 > nextItem && d + gap / 2 < S.len - 25) {
        this._itemBlock(d + gap / 2, itemPos[ip++ % 3]);
        nextItem = d + rand(70, 95);
      }
      d += gap;
    }
  }

  _add(o) { this.scene.add(o.mesh); this.objs.push(o); return o; }

  _obstacle(type, d) {
    const A = ASSETS, z = -d;
    if (type === 'jump') {
      const g = new THREE.Group();
      for (const l of [-1, 0, 1]) { const w = A.gltf.wallLow.scene.clone(); w.scale.set(0.82, 0.95, 1); w.position.x = l * LW; g.add(w); }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(LW * 3 + 0.4, 0.1, 0.1), new THREE.MeshBasicMaterial({ color: 0xffcf33, transparent: true }));
      bar.position.y = 0.82; g.add(bar);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ffcf33'), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.set(LW * 4, 1.6, 1); halo.position.y = 0.82; g.add(halo);
      g.position.z = z;
      return this._add({ kind: 'jump', d, mesh: g, depth: 0.7, bar, halo });
    }
    if (type === 'duck') {
      const g = new THREE.Group();
      for (const l of [-1, 0, 1]) {
        const dr = SkeletonUtils.clone(A.gltf.drone.scene); dr.scale.setScalar(1.6); dr.position.set(l * LW, 1.55, 0); dr.rotation.y = 0; g.add(dr);
      }
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, LW * 3 + 0.8, 12), new THREE.MeshBasicMaterial({ color: 0xff3355 }));
      beam.rotation.z = Math.PI / 2; beam.position.y = 1.35; g.add(beam);
      const bg = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, LW * 3 + 0.8, 12), new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
      bg.rotation.z = Math.PI / 2; bg.position.y = 1.35; g.add(bg);
      g.position.z = z;
      return this._add({ kind: 'duck', d, mesh: g, depth: 0.6, bob: Math.random() * 6 });
    }
    if (type === 'lane') {
      const free = Math.floor(Math.random() * 3) - 1;
      const g = new THREE.Group();
      const lanes = [-1, 0, 1].filter(l => l !== free);
      for (const l of lanes) for (let yy = 0; yy < 2; yy++) for (const xx of [-0.43, 0.43]) {
        const b = A.gltf.brick.scene.clone(); b.scale.setScalar(0.86); b.position.set(l * LW + xx, yy * 0.86, 0); g.add(b);
      }
      const arrow = this._arrow(free); g.add(arrow);
      g.position.z = z;
      return this._add({ kind: 'lane', d, mesh: g, depth: 0.9, lanes, free, arrow });
    }
    // meteor: 가까이 가면 내가 있는 줄로 떨어진다
    const g = new THREE.Group();
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 1), new THREE.MeshStandardMaterial({ map: A.tex.moon, color: 0xff9a6a, emissive: 0x7a1800, flatShading: true, roughness: 1 }));
    rock.position.y = 0.8; g.add(rock);
    const fire = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ff6a1a'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    fire.scale.setScalar(3.2); fire.position.y = 0.9; g.add(fire);
    const warn = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.95, 32), new THREE.MeshBasicMaterial({ color: 0xff2244, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    warn.rotation.x = -Math.PI / 2; warn.visible = false;
    this.scene.add(warn);
    g.visible = false; g.position.z = z;
    return this._add({ kind: 'meteor', d, mesh: g, depth: 1.4, rock, fire, warn, phase: 'wait', lanes: [0] });
  }

  _arrow(lane) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.9); shape.lineTo(0.7, 0); shape.lineTo(0.28, 0); shape.lineTo(0.28, -0.8); shape.lineTo(-0.28, -0.8); shape.lineTo(-0.28, 0); shape.lineTo(-0.7, 0);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0x7dff7a, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(lane * LW, 0.05, 4.5); m.scale.setScalar(0.9);
    return m;
  }

  _coin(d, lane, y) {
    const c = ASSETS.gltf.coin.scene.clone(); c.scale.setScalar(2.1);
    c.position.set(lane * LW, y, -d);
    this.coinsTotal++;
    return this._add({ kind: 'coin', d, mesh: c, lane, y });
  }
  _coinLine(d, n, lane) { for (let i = 0; i < n; i++) this._coin(d + i * 1.6, lane, 0.35); }
  _coinArc(d, lane) { for (let i = -3; i <= 3; i++) this._coin(d + i * 1.1, lane, 0.35 + 1.55 * (1 - (i / 3.6) ** 2)); }

  _itemBlock(d, pos) {
    const b = ASSETS.gltf.block.scene.clone(); b.scale.setScalar(1.3);
    const x = pos === 'left' ? -4.0 : pos === 'right' ? 4.0 : 0;
    const y = pos === 'up' ? 3.6 : 1.9;
    b.position.set(x, y, -d);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ffcf33'), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(3.2); glow.position.y = 0.5; b.add(glow);
    return this._add({ kind: 'item', d, mesh: b, pos, baseY: y });
  }

  // ----- 시작 -----
  start(stageIdx, tutorial = false) {
    if (this.scene) this.dispose();
    this.tutorial = tutorial; this.tut = null;
    this.build(stageIdx, tutorial);
    this.p = { z: 0, x: 0, y: 0, vy: 0, lane: 0, speed: 0, duck: 0, duckHold: 0, grounded: true, inv: 0 };
    this.hearts = 3; this.lost = 0; this.coins = 0; this.dist = 0;
    this.inv = []; this.effects = {}; this.bubbles = []; this.btnSpot = 'R'; this.btnTimer = 0;
    this.shake = 0; this.time = 0; this.lastJumpCount = this.getInput().jumpCount; this.cueTimer = 0;
    this.state = 'countdown'; this.count = 3.99; this.lastCount = 4; this.endTimer = 0; this.paused = false; this.absent = 0; this.ended = false;
    this.tutorialRun = stageIdx === 0 && !tutorial;
    this.audio.music('run', this.S.transpose);
    this.hud.reset(this);
    this._useBtn();
    if (tutorial) this._skipBtn();
    this.camera.position.set(0, 3.6, 7); this.camera.lookAt(0, 1, -7);
  }

  dispose() {
    this.targets.clear('game');
    this.scene?.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose?.(); });
    this.scene = null;
  }

  // ----- 매 프레임 -----
  update(dt) {
    if (!this.scene) return;
    dt = Math.min(dt, 0.05);
    const inp = this.getInput();
    if (this.state === 'countdown') this._countdown(dt);
    else if (this.state === 'play') this._play_(dt, inp);
    else if (this.state === 'clear' || this.state === 'over' || this.state === 'tutdone') this._ending(dt);
    this._animate(dt, inp);
    this.renderer.render(this.scene, this.camera);
  }

  _countdown(dt) {
    this.count -= dt;
    const c = Math.ceil(this.count);
    if (c !== this.lastCount) {
      this.lastCount = c;
      if (c > 0) { this.hud.center(String(c)); this.audio.beep(false); }
      else { this.hud.center('출발!', ''); this.audio.beep(true); this.audio.say('출발!'); }
    }
    if (this.count <= -0.6) { this.hud.center(''); this.state = 'play'; }
  }

  _play_(dt, inp) {
    const P = this.p, S = this.S;
    this.time += dt;
    // 화면 밖으로 나가면 잠시 멈춤
    if (!inp.present && !inp.sim) {
      this.absent += dt;
      if (this.absent > 1.2) { if (!this.paused) { this.paused = true; this.hud.center('잠깐!', '화면 안으로 다시 들어와 주세요'); this.audio.say('화면 안으로 들어와 주세요'); } return; }
    } else if (this.paused) { this.paused = false; this.absent = 0; this.hud.center(''); }
    else this.absent = 0;

    // 속도
    const rocket = this.effects.rocket > 0;
    const target = rocket ? 17 : inp.intensity * S.maxSpeed;
    P.speed = damp(P.speed, target, target > P.speed ? 0.25 : 0.4, dt);
    if (P.speed < 0.05) P.speed = 0;
    P.z -= P.speed * dt;
    this.dist = -P.z;

    if (this.tutorialRun) {
      if (this.dist > 3) { this.tutorialRun = false; this.hud.cue(''); }
      else if (this.time > 0.5 && P.speed < 1) { this.hud.cue('🏃', '#7dff7a', true); this.hud.signal('run'); }
    }

    // 줄 이동
    P.lane = inp.lane;
    P.x = damp(P.x, P.lane * LW, 0.1, dt);

    // 점프
    if (inp.jumpCount !== this.lastJumpCount) {
      this.lastJumpCount = inp.jumpCount;
      if (P.grounded && !rocket) { P.vy = JUMP_V; P.grounded = false; this.audio.play('jump'); }
    }
    if (rocket) { P.y = damp(P.y, 2.4, 0.3, dt); P.vy = 0; P.grounded = true; }
    else if (!P.grounded) {
      P.vy -= GRAV * dt; P.y += P.vy * dt;
      if (P.y <= 0) { P.y = 0; P.vy = 0; P.grounded = true; this.audio.play('land', { vol: 0.6 }); this._burst(P.x, 0.1, P.z, 0xffffff, 6, 2); }
    } else if (P.y > 0) { P.y = damp(P.y, 0, 0.15, dt); if (P.y < 0.01) P.y = 0; }

    // 숙이기(최소 0.45초 유지)
    if (inp.ducking) P.duckHold = 0.45; else P.duckHold -= dt;
    const ducking = P.duckHold > 0 && !rocket;
    P.duck = damp(P.duck, ducking ? 1 : 0, 0.07, dt);
    P.inv = Math.max(0, P.inv - dt);

    // 효과 시간
    for (const k of Object.keys(this.effects)) { this.effects[k] -= dt; if (this.effects[k] <= 0) { delete this.effects[k]; if (k === 'rocket') this.audio.play('land'); } }
    this.hud.effects(this.effects);

    // 물체들
    const pz = P.z;
    for (const o of this.objs) {
      if (o.dead) continue;
      const dz = pz - o.mesh.position.z; // + 면 물체가 앞에 있다
      if (o.kind === 'coin') {
        if (this.effects.magnet > 0 && dz < 14 && dz > -1) {
          const m = o.mesh.position; m.x = damp(m.x, P.x, 0.12, dt); m.y = damp(m.y, P.y + 0.7, 0.12, dt); m.z = damp(m.z, pz - 0.2, 0.12, dt);
        }
        const m = o.mesh.position;
        if (Math.abs(m.z - pz) < 0.75 && Math.abs(m.x - P.x) < 0.95 && Math.abs(m.y - (P.y + 0.6)) < 1.1) this._getCoin(o);
        else if (dz < -4) this._kill(o);
        continue;
      }
      if (o.kind === 'item') {
        if (!o.popped && dz < 8) this._popItem(o);
        continue;
      }
      // 장애물 안내
      if (!o.hinted && dz < Math.max(13, P.speed * 1.7) && dz > 0) { o.hinted = true; if (!rocket) this._hint(o); }
      if (o.kind === 'meteor') this._meteor(o, dz, dt);
      // 충돌
      if (!o.hit && !o.passed && Math.abs(dz) < o.depth / 2 + 0.35) {
        if (this._collides(o, ducking)) this._hitObstacle(o);
      }
      if (!o.passed && dz < -(o.depth / 2 + 0.4)) { o.passed = true; if (!o.hit) this._cleared(o); }
      if (dz < -8) this._kill(o);
    }

    // 아이템 말풍선 + 사용 버튼
    this._bubbles(dt);
    this.btnTimer -= dt;
    if (this.inv.length && this.btnTimer <= 0) this._useBtn(true);

    this.hud.update(this);

    // 골인 / 연습
    if (this.tutorial) this._tut(dt, inp);
    else if (this.dist >= S.len) this._clear();
  }

  _collides(o, ducking) {
    const P = this.p;
    const lane = Math.round(P.x / LW);
    if (o.kind === 'jump') return P.y < 0.7;
    if (o.kind === 'duck') return !ducking || P.y > 0.4;
    if (o.kind === 'lane') return o.lanes.includes(lane) && P.y < 1.75;
    if (o.kind === 'meteor') return o.phase === 'landed' && o.lanes.includes(lane) && P.y < 1.5;
    return false;
  }

  _hint(o) {
    const lane = this.p.lane;
    if (o.kind === 'jump') { this.hud.signal('jump'); this.audio.say('점프!'); }
    else if (o.kind === 'duck') { this.hud.signal('duck'); this.audio.say('숙여!'); }
    else if (o.kind === 'lane') {
      this.hud.signal(o.free < lane ? 'left' : o.free > lane ? 'right' : 'stay'); this.audio.say(o.free < lane ? '왼쪽으로!' : o.free > lane ? '오른쪽으로!' : '그대로!');
    }
  }

  _meteor(o, dz, dt) {
    if (o.phase === 'wait' && dz < 24) {
      o.phase = 'warn'; o.lanes = [this.p.lane]; o.t = 0;
      o.mesh.position.x = o.lanes[0] * LW;
      o.warn.position.set(o.mesh.position.x, 0.06, o.mesh.position.z); o.warn.visible = true;
      this.hud.signal('meteor'); this.audio.say('운석이야! 옆으로 피해!');
      o.hinted = true;
    }
    if (o.phase === 'warn') {
      o.t += dt;
      o.warn.material.opacity = 0.5 + 0.5 * Math.sin(o.t * 18);
      o.warn.scale.setScalar(1 + 0.15 * Math.sin(o.t * 9));
      const fallT = 1.3;
      if (o.t > 0.3) {
        o.mesh.visible = true;
        const k = Math.min(1, (o.t - 0.3) / fallT);
        o.mesh.position.y = (1 - k * k) * 26;
        o.mesh.position.x = o.lanes[0] * LW + (1 - k) * 6;
        o.rock.rotation.x += dt * 5; o.rock.rotation.z += dt * 3;
        if (Math.random() < 0.6) this._burst(o.mesh.position.x, o.mesh.position.y + 1, o.mesh.position.z, 0xff8a2a, 1, 1);
        if (k >= 1) {
          o.phase = 'landed'; o.warn.visible = false; o.fire.scale.setScalar(2);
          this.shake = 0.35; this.audio.play('impact', { vol: 0.8 });
          this._burst(o.mesh.position.x, 0.5, o.mesh.position.z, 0xff9a3a, 18, 5);
        }
      }
    }
  }

  _hitObstacle(o) {
    o.hit = true;
    const P = this.p;
    if (this.effects.shield > 0 || this.effects.rocket > 0) { this._smash(o, true); return; }
    if (P.inv > 0) return;
    this.hearts--; this.lost++;
    P.inv = 2.0; this.shake = 0.5;
    this.audio.play('impact'); this.audio.play('hurt', { vol: 0.6 });
    this.hud.hurt(this.hearts);
    this._smash(o, false);
    if (this.hearts <= 0) this._over();
  }

  _cleared(o) {
    const P = this.p;
    this._burst(P.x, P.y + 1.4, P.z - 0.5, 0x7dff7a, 10, 3.5);
    this.audio.tone([1319, 1568], { dur: 0.08, gap: 0.06, vol: 0.08, type: 'triangle' });
  }

  _smash(o, praise) {
    const m = o.mesh.position;
    this.audio.play('break');
    for (let i = 0; i < 10; i++) {
      const b = ASSETS.gltf.brickPart.scene.clone(); b.scale.setScalar(0.75);
      const lane = o.lanes ? o.lanes[i % o.lanes.length] : (i % 3) - 1;
      b.position.set(lane * LW + rand(-0.5, 0.5), rand(0.3, 1.5), m.z);
      this.scene.add(b);
      this.parts.push({ obj: b, v: new THREE.Vector3(rand(-4, 4), rand(4, 8), rand(-9, -3)), life: 1.1, rot: rand(-8, 8), mesh: true });
    }
    o.mesh.visible = false; if (o.warn) o.warn.visible = false;
    o.dead = true;
    if (praise) { this._burst(m.x, 1.5, m.z, 0xffcf33, 16, 5); this.coins += 2; }
  }

  _kill(o) { o.dead = true; this.scene.remove(o.mesh); if (o.warn) this.scene.remove(o.warn); }

  _getCoin(o) {
    this._kill(o);
    this.coins++;
    this.audio.play('coin', { vol: 0.55, rate: 1 + (this.coins % 5) * 0.04 });
    this._burst(o.mesh.position.x, o.mesh.position.y + 0.4, o.mesh.position.z, 0xffd84a, 5, 2.5);
    this.hud.coin(this.coins);
  }

  // ----- 아이템 -----
  _popItem(o) {
    o.popped = true;
    this._burst(o.mesh.position.x, o.mesh.position.y + 0.5, o.mesh.position.z, 0xffcf33, 14, 4);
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
    this._burst(this.p.x, 1.5, this.p.z, 0xffcf33, 16, 4);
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

  // 사용 버튼: 자리를 계속 바꾼다(왼쪽, 오른쪽, 위, 발밑)
  _useBtn(move) {
    if (this.useTarget) { this.targets.remove(this.useTarget); this.useTarget = null; }
    if (!this.inv?.length) return;
    if (move) {
      const spots = Object.keys(BTN_POS).filter(k => k !== this.btnSpot);
      this.btnSpot = spots[Math.floor(Math.random() * spots.length)];
    }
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
    if (kind === 'rocket') this.audio.play('whoosh');
    this.hud.cue(`${it.icon} ${it.name}!`, '#4fe3ff');
    this._useBtn(true);
  }

  _laser() {
    this.audio.play('blaster'); setTimeout(() => this.audio.play('blaster', { rate: 1.2 }), 120);
    const pz = this.p.z;
    const gun = ASSETS.gltf.blaster.scene.clone(); gun.scale.setScalar(1.6); gun.rotation.y = Math.PI;
    gun.position.set(0.9, 1.0, 0); this.hero.add(gun);
    setTimeout(() => this.hero?.remove(gun), 900);
    for (const o of this.objs) {
      if (o.dead || !['jump', 'duck', 'lane', 'meteor'].includes(o.kind)) continue;
      const dz = pz - o.mesh.position.z;
      if (dz > 0 && dz < 45 && (o.kind !== 'meteor' || o.phase !== 'wait')) {
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, dz, 6), new THREE.MeshBasicMaterial({ color: 0x4fe3ff, transparent: true, blending: THREE.AdditiveBlending }));
        beam.rotation.x = Math.PI / 2; beam.position.set(this.p.x, 1.2, pz - dz / 2);
        this.scene.add(beam); this.parts.push({ obj: beam, v: new THREE.Vector3(), life: 0.35, beam: true });
        this._smash(o, false); this.coins += 2;
      } else if (o.kind === 'meteor' && o.phase === 'wait' && dz < 45) { o.dead = true; this.scene.remove(o.mesh); }
    }
    this.shake = 0.3;
  }

  // ----- 연습(튜토리얼) -----
  _tut(dt, inp) {
    const T = this.tut ||= { i: -1, wait: 0.3, prog: 0, sigT: 0, lastJump: inp.jumpCount, wasDuck: false };
    if (T.wait > 0) { T.wait -= dt; if (T.wait <= 0) this._tutNext(inp); return; }
    const st = TUT[T.i]; if (!st) return;
    T.sigT -= dt;
    if (st.signal && T.sigT <= 0) { this.hud.signal(st.signal); T.sigT = 1.7; }
    let add = 0;
    if (st.id === 'run') { if (this.p.speed > 2) add = dt; }
    else if (st.id === 'jump') { if (inp.jumpCount !== T.lastJump) { T.lastJump = inp.jumpCount; add = 1; } }
    else if (st.id === 'duck') { if (inp.ducking && !T.wasDuck) add = 1; T.wasDuck = inp.ducking; }
    else if (st.id === 'left') { if (inp.lane === -1) add = 1; }
    else if (st.id === 'right') { if (inp.lane === 1) add = 1; }
    else if (st.id === 'center') { if (inp.lane === 0) add = 1; }
    else if (st.id === 'grab') { if (this.inv.length) add = 1; }
    else if (st.id === 'use') { if (this.effects.shield > 0) add = 1; }
    T.prog = Math.min(st.need, T.prog + add);
    this.hud.tut(st, T.prog / st.need, T.i, TUT.length);
    if (T.prog >= st.need) {
      this.audio.powerup();
      this._burst(this.p.x, 1.5, this.p.z - 0.5, 0x7dff7a, 24, 5);
      this.hud.tut(st, 1, T.i, TUT.length, true);
      this.audio.say(['잘했어!', '최고야!', '멋져!'][T.i % 3]);
      T.wait = 1.6;
    }
  }
  _skipBtn() {
    const t = this.targets.add('game', {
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
    return t;
  }
  skipTutorial() {
    if (!this.tutorial || this.state === 'tutdone') return;
    this.hud.tut(null); this.hud.cue('');
    this.targets.clear('game'); this.bubbles = [];
    this.state = 'tutdone'; this.endTimer = 2.2;
    this.audio.play('select'); this.audio.say('바로 시작!');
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
  }

  // ----- 끝 -----
  _clear() {
    this.state = 'clear'; this.endTimer = 0;
    this.audio.stopMusic(); this.audio.fanfare(); this.audio.say('골인! 스테이지 클리어!');
    this.hud.center('골인!', '스테이지 클리어');
    this.targets.clear('game'); this.bubbles = [];
    for (let i = 0; i < 80; i++) this._burst(this.p.x + rand(-4, 4), rand(1, 6), this.p.z - rand(1, 5), new THREE.Color().setHSL(Math.random(), 0.9, 0.6).getHex(), 1, 6);
  }
  _over() {
    this.state = 'over'; this.endTimer = 0;
    this.audio.stopMusic(); this.audio.play('fall'); this.audio.say('게임 오버! 다시 해 보자!');
    this.hud.center('게임 오버', '괜찮아, 다시 해 보자!');
    this.targets.clear('game'); this.bubbles = [];
  }
  _ending(dt) {
    this.endTimer += dt;
    const P = this.p;
    if (this.state === 'clear') { P.speed = damp(P.speed, 0, 0.5, dt); P.z -= P.speed * dt; P.y = Math.abs(Math.sin(this.endTimer * 5)) * 0.9; }
    else P.speed = damp(P.speed, 0, 0.2, dt);
    if (this.endTimer > 3 && !this.ended) {
      this.ended = true;
      if (this.state === 'tutdone') { this.hud.center(''); this.onEnd?.({ tutorial: true, stage: this.stageIdx }); return; }
      const stars = this.state === 'clear' ? 1 + (this.coins >= this.coinsTotal * 0.6 ? 1 : 0) + (this.lost === 0 ? 1 : 0) : 0;
      this.hud.center('');
      this.onEnd?.({ cleared: this.state === 'clear', stars, coins: this.coins, total: this.coinsTotal, dist: Math.round(this.dist), len: this.S.len, stage: this.stageIdx });
    }
  }

  // ----- 그리기/애니메이션 -----
  _play(name, fade = 0.15) {
    const a = this.acts[name]; if (!a || this.curAct === a) return;
    a.reset().fadeIn(fade).play(); this.curAct?.fadeOut(fade); this.curAct = a;
  }

  _animate(dt, inp) {
    const P = this.p; if (!P) return;
    const t = performance.now() / 1000;
    // 주인공
    this.hero.position.set(P.x, P.y, P.z);
    const sq = 1 - P.duck * 0.45;
    this.heroModel.scale.set(1.75 * (1 + P.duck * 0.15), 1.75 * sq, 1.75);
    this.heroModel.rotation.x = -P.duck * 0.35;
    this.hero.rotation.z = damp(this.hero.rotation.z, (P.lane * LW - P.x) * -0.25, 0.1, dt);
    this.hero.visible = !(P.inv > 0 && Math.floor(t * 12) % 2 === 0);
    if (this.state === 'over') { this._play('static'); this.hero.rotation.x = damp(this.hero.rotation.x, -1.4, 0.3, dt); }
    else if (!P.grounded || (this.state === 'clear' && P.y > 0.2)) this._play('jump', 0.08);
    else if (P.speed > 0.6) { this._play('walk'); this.curAct.timeScale = 0.8 + P.speed / 3.2; }
    else this._play('idle');
    this.mixer.update(dt);
    this.shadow.position.set(P.x, 0.03, P.z);
    this.shadow.scale.setScalar(Math.max(0.4, 1 - P.y * 0.25));
    this.shieldBall.visible = this.effects?.shield > 0;
    if (this.shieldBall.visible) { this.shieldBall.material.opacity = 0.22 + 0.08 * Math.sin(t * 8); this.shieldBall.rotation.y += dt; }
    this.flame.visible = this.effects?.rocket > 0;
    if (this.flame.visible) { this.flame.scale.set(1.2 + Math.random() * 0.4, 2.2 + Math.random(), 1); if (Math.random() < 0.7) this._burst(P.x, P.y + 0.2, P.z + 0.6, 0xff9f1a, 1, 1.5); }
    this.magnetRing.visible = this.effects?.magnet > 0;
    if (this.magnetRing.visible) { this.magnetRing.scale.setScalar(1 + 0.15 * Math.sin(t * 10)); }
    if (P.speed > 3 && P.grounded && Math.random() < P.speed * 0.02) this._burst(P.x + rand(-0.3, 0.3), 0.1, P.z + 0.4, 0xffffff, 1, 0.8);

    // 카메라
    const cam = this.camera;
    const desired = new THREE.Vector3(P.x * 0.55, 3.9 + P.y * 0.35, P.z + 6.6);
    cam.position.lerp(desired, 1 - Math.exp(-dt / 0.12));
    this.shake = Math.max(0, this.shake - dt);
    if (this.shake > 0) cam.position.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), 0).multiplyScalar(this.shake * 0.5));
    cam.lookAt(P.x * 0.35, 0.9 + P.y * 0.3, P.z - 10);
    this.sky.position.copy(cam.position);
    this.planet.rotation.y += dt * 0.02;
    this.stars.rotation.z += dt * 0.003;
    this.sun.position.set(P.x + 4, 10, P.z + 6); this.sun.target.position.set(P.x, 0, P.z - 4);

    // 바닥과 장식 재활용
    for (const tile of this.tiles) if (tile.position.z > P.z + 12) tile.position.z -= NTILE * TILE;
    for (const d of this.decor) {
      d.rotation.y += d.userData.spin * dt;
      d.position.y += Math.sin(t + d.position.x) * dt * 0.2;
      if (d.position.z > P.z + 20) this._placeDecor(d, P.z - rand(140, 175));
    }
    // 물체 애니메이션
    for (const o of this.objs) {
      if (o.dead && o.kind !== 'meteor') continue;
      if (o.kind === 'coin') o.mesh.rotation.y = t * 3 + o.d * 0.3;
      else if (o.kind === 'item') { o.mesh.rotation.y = t * 1.5; o.mesh.position.y = o.baseY + Math.sin(t * 2.5) * 0.25; }
      else if (o.kind === 'duck' && !o.dead) {
        o.mesh.children.forEach((c, i) => { if (i < 3) c.position.y = 1.55 + Math.sin(t * 4 + i + o.bob) * 0.08; });
        o.mesh.children[4].material.opacity = 0.2 + 0.15 * Math.sin(t * 20);
      } else if (o.kind === 'lane' && o.arrow) o.arrow.material.opacity = 0.5 + 0.5 * Math.sin(t * 8);
      else if (o.kind === 'jump' && o.bar && !o.dead) { const k = 0.5 + 0.5 * Math.sin(t * 10); o.bar.material.opacity = 0.5 + 0.5 * k; o.halo.material.opacity = 0.25 + 0.45 * k; }
      else if (o.kind === 'meteor' && o.phase === 'landed' && !o.dead) o.fire.material.opacity = 0.6 + 0.3 * Math.sin(t * 12);
    }
    // 파티클
    for (const p of this.parts) {
      p.life -= dt;
      if (p.beam) { p.obj.material.opacity = Math.max(0, p.life / 0.35); }
      else {
        p.v.y -= (p.mesh ? 18 : 6) * dt;
        p.obj.position.addScaledVector(p.v, dt);
        if (p.mesh) { p.obj.rotation.x += p.rot * dt; p.obj.rotation.z += p.rot * dt; }
        else { p.obj.material.opacity = Math.max(0, p.life / p.max); }
      }
      if (p.life <= 0) this.scene.remove(p.obj);
    }
    this.parts = this.parts.filter(p => p.life > 0);
  }

  _burst(x, y, z, color, n, spd) {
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
  _drawBubble(ctx, b, W, H, tg) {
    const it = ITEMS[b.kind], x = b.x * W, y = b.y * H, r = tg.r * Math.min(W, H) * 1.15;
    const k = b.life / b.max, pulse = 1 + Math.sin(performance.now() / 120) * 0.05;
    ctx.save();
    ctx.translate(x, y); ctx.scale(pulse, pulse);
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#fffbe0'); g.addColorStop(0.6, '#ffd84a'); g.addColorStop(1, '#ff9f1a');
    ctx.fillStyle = g; ctx.shadowColor = '#ffcf33'; ctx.shadowBlur = 30;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = r * 0.12; ctx.strokeStyle = '#fff';
    ctx.beginPath(); ctx.arc(0, 0, r * 1.08, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke();
    ctx.font = `${r * 1.0}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(it.icon, 0, r * 0.05);
    ctx.font = `${r * 0.36}px Jua, sans-serif`; ctx.fillStyle = '#fff'; ctx.lineWidth = r * 0.1; ctx.strokeStyle = '#000';
    ctx.strokeText('잡아!', 0, r * 1.45); ctx.fillText('잡아!', 0, r * 1.45);
    if (tg.prog > 0) { ctx.strokeStyle = '#7dff7a'; ctx.lineWidth = r * 0.2; ctx.beginPath(); ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2 * tg.prog); ctx.stroke(); }
    ctx.restore();
  }

  _drawUseBtn(ctx, tg, W, H, foot) {
    const kind = this.inv[0]; if (!kind) return;
    const it = ITEMS[kind], x = tg.x * W, y = tg.y * H, r = tg.r * Math.min(W, H);
    const age = (performance.now() - tg.born) / 1000, pop = Math.min(1, age * 4);
    const left = Math.max(0, this.btnTimer);
    ctx.save(); ctx.translate(x, y); ctx.scale(pop, pop);
    const warn = left < 1.2 && Math.floor(age * 8) % 2 === 0;
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#e8fcff'); g.addColorStop(0.6, warn ? '#ff7ab8' : '#4fe3ff'); g.addColorStop(1, warn ? '#d01e6e' : '#1e8fd6');
    ctx.fillStyle = g; ctx.shadowColor = '#4fe3ff'; ctx.shadowBlur = 25;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = r * 0.1; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.font = `${r * 0.9}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(it.icon, 0, -r * 0.05);
    const label = foot ? '발로 사용!' : '손으로 사용!';
    ctx.font = `${r * 0.34}px Jua, sans-serif`; ctx.fillStyle = '#fff'; ctx.lineWidth = r * 0.1; ctx.strokeStyle = '#000';
    const ly = foot ? -r * 1.4 : r * 1.45;
    ctx.strokeText(label, 0, ly); ctx.fillText(label, 0, ly);
    if (tg.prog > 0) { ctx.strokeStyle = '#7dff7a'; ctx.lineWidth = r * 0.2; ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2 * tg.prog); ctx.stroke(); }
    ctx.restore();
  }
}
