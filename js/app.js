// 문하민의 모션 아케이드 — 화면 흐름, 손 터치 버튼, 입력 합치기
import { PoseTracker, BONES } from './pose.js';
import { Audio } from './audio.js';
import { RunnerGame, STAGES, ITEMS, CHARS, loadAssets, loadChar, makeHero } from './runner.js';
import * as THREE from 'three';

const $ = id => document.getElementById(id);
const video = $('cam');
const overlay = $('overlay'), octx = overlay.getContext('2d');
const audio = new Audio();
const tracker = new PoseTracker(video);
const motion = tracker.motion;
const DEBUG = /debug/.test(location.search);

// ---------- 저장 ----------
const SAVE_KEY = 'hamin-motion-arcade-v1';
let save = { stars: [0, 0, 0], coins: [0, 0, 0] };
try { save = { ...save, ...JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') }; } catch {}
const store = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {} };

// ---------- 화면 ----------
let screen = 'title';
function show(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('show', s.id === name || (name === 'result' && s.id === 'hud') || (name === 'pause' && s.id === 'hud')));
  screen = name;
  hoverState.clear();
  $('gl').classList.toggle('on', ['hud', 'result', 'pause', 'calib'].includes(name) && !!game?.scene);
}
function toast(msg, ms = 2200) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms);
}

// ---------- 손/발로 누르는 버튼(화면 위 표적) ----------
class Targets {
  constructor() { this.list = []; }
  add(group, t) { Object.assign(t, { group, prog: 0 }); this.list.push(t); return t; }
  remove(t) { this.list = this.list.filter(x => x !== t); }
  clear(group) { this.list = this.list.filter(x => x.group !== group); }
  update(dt, limbs, W, H) {
    const m = Math.min(W, H);
    for (const t of [...this.list]) {
      const ok = Object.entries(limbs).some(([k, p]) => p && (t.limbs === 'any' || (t.limbs === 'hands' ? k !== 'lf' && k !== 'rf' : k === 'lf' || k === 'rf'))
        && Math.hypot((p.x - t.x) * W, (p.y - t.y) * H) < t.r * m * 1.1);
      t.prog = ok ? t.prog + dt / t.dwell : Math.max(0, t.prog - dt * 3);
      if (t.prog >= 1) { t.prog = 0; if (this.list.includes(t)) t.onHit(); }
    }
  }
  tap(x, y, W, H) {
    const m = Math.min(W, H);
    for (const t of [...this.list].reverse()) if (Math.hypot((x - t.x) * W, (y - t.y) * H) < t.r * m * 1.2) { t.onHit(); return true; }
    return false;
  }
  draw(ctx, W, H) { for (const t of this.list) t.draw?.(ctx, t, W, H); }
}
const targets = new Targets();

// ---------- 키보드/마우스(부모님 테스트용) ----------
const keys = {}; const sim = { used: false, lane: 0, jumps: 0 };
addEventListener('keydown', e => {
  if (e.repeat) return;
  keys[e.code] = true;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyW'].includes(e.code)) { sim.used = true; e.preventDefault(); }
  if (e.code === 'ArrowLeft') sim.lane = Math.max(-1, sim.lane - 1);
  if (e.code === 'ArrowRight') sim.lane = Math.min(1, sim.lane + 1);
  if (e.code === 'ArrowUp' || e.code === 'Space') sim.jumps++;
  if (e.code === 'Escape' && screen === 'hud') pauseGame();
});
addEventListener('keyup', e => { keys[e.code] = false; });
const mouse = { x: 0, y: 0, t: -1e9 };
addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse.x = e.clientX / innerWidth; mouse.y = e.clientY / innerHeight; mouse.t = performance.now(); } });
overlay.style.pointerEvents = 'none';
addEventListener('pointerdown', e => {
  if (screen !== 'hud') return;
  targets.tap(e.clientX / innerWidth, e.clientY / innerHeight, innerWidth, innerHeight);
});

function limbs() {
  const L = { ...motion.limbs };
  if (!motion.present) { L.lh = L.rh = L.lf = L.rf = null; }
  if (performance.now() - mouse.t < 2500) L.mouse = { x: mouse.x, y: mouse.y };
  return L;
}
function getInput() {
  return {
    present: motion.present,
    sim: sim.used || !tracker.ready,
    intensity: Math.max(motion.intensity, keys.KeyW || keys.ShiftLeft ? 1 : 0),
    lane: sim.used ? sim.lane : motion.lane,
    jumpCount: motion.jumpCount + sim.jumps,
    ducking: motion.ducking || !!keys.ArrowDown,
  };
}

// ---------- HUD ----------
const hud = {
  reset(g) {
    $('hearts').innerHTML = [0, 1, 2].map(() => '<span class="h">❤️</span>').join('');
    $('coinNum').textContent = '0'; $('scoreNum').textContent = '0'; this._sc = 0;
    this.items([]); this.effects({}); this.cue(''); this.center(''); this.tut(null); signal = null;
    $('progRunner').style.left = '0%'; $('progFill').style.width = '0%';
  },
  update(g) {
    const p = Math.min(1, g.dist / g.S.len) * 100;
    $('progFill').style.width = p + '%'; $('progRunner').style.left = p + '%';
    $('powerFill').style.height = Math.min(100, (g.p.speed / g.S.maxSpeed) * 100) + '%';
    if (this._sc !== g.score) { this._sc = g.score; $('scoreNum').textContent = g.score; }
  },
  coin(n) { $('coinNum').textContent = n; const c = $('coinNum').parentElement; c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); },
  hurt(h) { const hs = $('hearts').children; if (hs[h]) { hs[h].classList.add('lost', 'pop'); } flash('#ff2244'); },
  heal(h) { const hs = $('hearts').children; if (hs[h - 1]) { hs[h - 1].classList.remove('lost'); hs[h - 1].classList.add('pop'); setTimeout(() => hs[h - 1]?.classList.remove('pop'), 500); } },
  items(inv) { $('itemSlots').innerHTML = inv.map(k => `<div class="slot">${ITEMS[k].icon}</div>`).join(''); },
  effects(e) {
    const s = Object.entries(e).map(([k, v]) => `${ITEMS[k].icon} ${Math.ceil(v)}`).join('   ');
    if ($('effectTimer').textContent !== s) $('effectTimer').textContent = s;
  },
  cue(text, color = '#ff4fa3', sticky = false) {
    const c = $('cue');
    clearTimeout(this._ct);
    if (!text) { c.classList.remove('on'); return; }
    c.textContent = text; c.style.setProperty('--cc', color);
    c.classList.remove('on'); void c.offsetWidth; c.classList.add('on');
    if (!sticky) this._ct = setTimeout(() => c.classList.remove('on'), 1500);
  },
  signal(kind) { signal = { kind, t: 0, dur: 1.5 }; },
  tut(st, prog, i, n, done) {
    const el = $('tut');
    if (!st) { el.classList.remove('on'); return; }
    el.classList.add('on'); el.classList.toggle('done', !!done);
    $('tutIco').textContent = st.icon; $('tutWord').textContent = st.word;
    $('tutFill').style.width = Math.round(prog * 100) + '%';
    $('tutDots').innerHTML = Array.from({ length: n }, (_, k) => `<i class="${k < i || (k === i && done) ? 'ok' : k === i ? 'now' : ''}"></i>`).join('');
  },
  center(text, sub = '') { $('centerMsg').innerHTML = text ? `${text}${sub ? `<small>${sub}</small>` : ''}` : ''; },
};
let flashA = 0, flashC = '#fff', signal = null;
function flash(c) { flashA = 0.45; flashC = c; }

// ---------- 게임 ----------
let game = null;
let assetsReady = null;
function ensureAssets(onP) { return assetsReady ||= loadAssets(onP); }

const TILES = [
  { id: 'run', icon: '🏃', name: '우주 달리기', ready: true, c: ['#ff9a3d', '#e8456b', '#8c1d3f'] },
  { id: 'face', icon: '😮', name: '얼굴로 조종', c: ['#4fe3ff', '#3a7bd5', '#1d3f8c'] },
  { id: 'balloon', icon: '🎈', name: '풍선 팡팡', c: ['#ff6fb8', '#b84fe3', '#5a1d8c'] },
  { id: 'wall', icon: '🧱', name: '벽을 통과해라', c: ['#ffd84a', '#ff8a3d', '#8c4a1d'] },
  { id: 'magic', icon: '✨', name: '마법사 놀이', c: ['#7dff7a', '#2bb673', '#145c3a'] },
];
function renderMenu() {
  $('tiles').innerHTML = TILES.map(t => `<button class="tile ${t.ready ? 'ready' : 'locked'}" data-hover data-game="${t.id}" style="--c1:${t.c[0]};--c2:${t.c[1]};--c3:${t.c[2]}">
    <span class="ico">${t.icon}</span><span class="nm">${t.name}</span><span class="tag">${t.ready ? '플레이!' : '곧 열려요'}</span></button>`).join('');
}
$('tiles').addEventListener('click', e => {
  const b = e.target.closest('.tile'); if (!b) return;
  const t = TILES.find(x => x.id === b.dataset.game);
  audio.play('select');
  if (!t.ready) { toast(`${t.name}은(는) 곧 만들 거예요!`); audio.say('곧 만들 거예요!'); return; }
  openChars();
});

// ---------- 캐릭터 고르기(3D 미리보기) ----------
const CV = { renderer: null, scene: null, cam: null, heroes: {}, ready: false, picking: false };
async function openChars() {
  const cur = save.char || CHARS[0].id;
  $('charRow').innerHTML = CHARS.map(c => `<button class="char ${c.id === cur ? 'sel' : ''}" data-hover data-char="${c.id}" style="--cc:${c.color}"><span class="nm">${c.name}</span></button>`).join('');
  show('chars');
  audio.music('menu');
  audio.say('누구랑 달릴까?');
  CV.picking = false;
  if (!CV.renderer) {
    const cv = $('charGl');
    CV.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    CV.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    CV.renderer.outputColorSpace = THREE.SRGBColorSpace;
    CV.scene = new THREE.Scene();
    CV.scene.add(new THREE.HemisphereLight(0xdde8ff, 0x332244, 2.2));
    const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(2, 4, 5); CV.scene.add(d);
    CV.cam = new THREE.PerspectiveCamera(30, 0.5, 0.1, 50);
    CV.cam.position.set(0, 1.25, 5.2); CV.cam.lookAt(0, 0.85, 0);
  }
  if (!CV.ready) {
    $('charHint').textContent = '친구들 부르는 중...';
    let n = 0;
    await Promise.all(CHARS.map(async c => {
      try {
        const g = await loadChar(c.id), h = makeHero(g);
        h.acts.idle?.play(); CV.scene.add(h.model); h.model.visible = false; h.spin = 0;
        CV.heroes[c.id] = h;
      } catch (e) { console.warn('캐릭터 실패', c.id, e); }
      $('charHint').textContent = `친구들 부르는 중... ${++n}/${CHARS.length}`;
    }));
    CV.ready = true;
  }
  $('charHint').textContent = '친구를 손으로 가리키거나 터치하세요';
}
function drawChars(dt) {
  const cv = $('charGl');
  cv.classList.toggle('on', screen === 'chars' && CV.ready);
  if (screen !== 'chars' || !CV.ready) return;
  const R = CV.renderer, W = innerWidth, H = innerHeight;
  const sz = R.getSize(new THREE.Vector2());
  if (sz.x !== W || sz.y !== H) R.setSize(W, H, false);
  R.setScissorTest(true); R.clear();
  for (const el of document.querySelectorAll('#charRow .char')) {
    const h = CV.heroes[el.dataset.char]; if (!h) continue;
    const r = el.getBoundingClientRect();
    for (const k in CV.heroes) CV.heroes[k].model.visible = k === el.dataset.char;
    const hot = el.classList.contains('hot') || el.classList.contains('sel');
    h.spin += dt * (hot ? 1.2 : 0.35);
    h.model.rotation.y = Math.sin(h.spin) * 0.6;
    h.mixer.update(dt);
    const top = H - r.bottom;
    R.setViewport(r.left, top + r.height * 0.12, r.width, r.height * 0.9);
    R.setScissor(r.left, top, r.width, r.height);
    CV.cam.aspect = r.width / (r.height * 0.9); CV.cam.updateProjectionMatrix();
    R.render(CV.scene, CV.cam);
  }
  R.setScissorTest(false);
}
$('charRow').addEventListener('click', e => {
  const b = e.target.closest('.char'); if (!b || CV.picking) return;
  const c = CHARS.find(x => x.id === b.dataset.char);
  save.char = c.id; store();
  document.querySelectorAll('#charRow .char').forEach(x => x.classList.toggle('sel', x === b));
  audio.play('select'); audio.powerup(); audio.say(`${c.name}! 출발!`);
  const h = CV.heroes[c.id];
  if (h?.acts.cheer) { h.acts.idle?.fadeOut(0.2); h.acts.cheer.reset().fadeIn(0.2).play(); setTimeout(() => { h.acts.cheer.fadeOut(0.3); h.acts.idle?.reset().fadeIn(0.3).play(); }, 1400); }
  CV.picking = true;
  setTimeout(() => { CV.picking = false; if (screen === 'chars') openStages(); }, 1300);
});
$('charsBack').onclick = () => { audio.play('select'); show('menu'); };

const PLANET_BG = [
  'url(assets/planets/earth_atmos_2048.jpg) center/cover',
  'url(assets/planets/moon_1024.jpg) center/cover',
  'url(assets/planets/moon_1024.jpg) center/cover',
];
const PLANET_FILTER = ['none', 'sepia(1) saturate(4) hue-rotate(-25deg)', 'sepia(1) saturate(3) hue-rotate(220deg)'];
function openStages() {
  $('stageRow').innerHTML = STAGES.map((s, i) => {
    const locked = i > 0 && !save.stars[i - 1];
    const st = save.stars[i] || 0;
    return `<button class="stage ${locked ? 'locked' : ''}" data-hover data-stage="${i}" style="--glow:${s.glow}">
      <div class="planet" style="background:${PLANET_BG[i]};filter:${PLANET_FILTER[i]}"></div>
      <div class="num">STAGE ${i + 1}</div><div class="nm">${locked ? '🔒 ' : ''}${s.name}</div>
      <div class="st">${'⭐'.repeat(st)}${'☆'.repeat(3 - st)}</div></button>`;
  }).join('');
  show('stages');
  audio.music('menu');
}
$('stageRow').addEventListener('click', e => {
  const b = e.target.closest('.stage'); if (!b) return;
  const i = +b.dataset.stage;
  if (i > 0 && !save.stars[i - 1]) { toast('앞 스테이지를 깨면 열려요!'); audio.say('앞 스테이지를 깨면 열려요'); return; }
  audio.play('select');
  startStage(i);
});
$('stagesBack').onclick = () => { audio.play('select'); openChars(); };
$('practiceBtn').onclick = () => { audio.play('select'); startStage(0, true); };

let pendingStage = 0;
async function startStage(i, tutorial = !save.tut) {
  pendingStage = i;
  toast('우주로 가는 중...', 1500);
  await Promise.all([ensureAssets(), loadChar(save.char || CHARS[0].id)]);
  if (!game) {
    game = new RunnerGame({ canvas: $('gl'), audio, hud, targets, getInput });
    game.onEnd = onGameEnd;
  }
  game.charId = save.char || CHARS[0].id;
  game.start(i, tutorial);
  game.state = 'calib';
  if (!tracker.ready) { beginPlay(); toast('카메라 없이 키보드로 해요: W 달리기, ← → 이동, ↑ 점프, ↓ 숙이기', 5000); return; }
  motion.recalibrate();
  show('calib');
  $('calibFrame').classList.remove('good');
  audio.say('카메라 앞에 서 주세요');
}
function beginPlay() {
  show('hud');
  game.state = 'countdown'; game.count = 3.99; game.lastCount = 4; game.lastJumpCount = getInput().jumpCount;
}
$('calibBack').onclick = () => { audio.play('select'); game?.dispose(); show('stages'); };

function onGameEnd(r) {
  if (r.tutorial) { save.tut = true; store(); game.start(r.stage); beginPlay(); return; }
  if (r.cleared) {
    save.stars[r.stage] = Math.max(save.stars[r.stage] || 0, r.stars);
    save.coins[r.stage] = Math.max(save.coins[r.stage] || 0, r.coins);
    store();
  }
  $('resTitle').textContent = r.cleared ? '스테이지 클리어!' : '게임 오버';
  $('resStars').innerHTML = [0, 1, 2].map(() => '<span class="s">⭐</span>').join('');
  $('resStats').innerHTML = `<div>점수<br><b>${r.score}</b></div><div>코인<br><b>${r.coins}</b> / ${r.total}</div><div>달린 거리<br><b>${r.dist}</b>m</div>`;
  if (r.cleared) { save.best = save.best || [0, 0, 0]; save.best[r.stage] = Math.max(save.best[r.stage] || 0, r.score); store(); }
  const next = r.cleared && r.stage < 2;
  $('resBtns').innerHTML = `${next ? '<button class="small-btn gold" data-hover id="resNext">다음 스테이지 ➡</button>' : ''}
    <button class="small-btn" data-hover id="resRetry">다시 하기</button><button class="small-btn" data-hover id="resMenu">스테이지 선택</button>`;
  show('result');
  audio.music(r.cleared ? 'clear' : 'menu');
  [...$('resStars').children].forEach((s, i) => { if (i < r.stars) setTimeout(() => { s.classList.add('on'); audio.tone([784 + i * 200], { dur: 0.25 }); }, 400 + i * 450); });
  if (next) $('resNext').onclick = () => { audio.play('select'); startStage(r.stage + 1); };
  $('resRetry').onclick = () => { audio.play('select'); startStage(r.stage); };
  $('resMenu').onclick = () => { audio.play('select'); game.dispose(); openStages(); };
}

function pauseGame() { if (game?.state !== 'play') return; game.state = 'paused'; show('pause'); }
$('pauseBtn').onclick = pauseGame;
$('resumeBtn').onclick = () => { audio.play('select'); show('hud'); game.state = 'play'; };
$('quitBtn').onclick = () => { audio.play('select'); game.dispose(); openStages(); };

// ---------- 시작 ----------
$('startBtn').onclick = async () => {
  const btn = $('startBtn'); btn.disabled = true; btn.classList.remove('pulse');
  await audio.unlock();
  audio.play('select');
  audio.music('menu');
  try { document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); } catch {}
  const msg = m => { $('loadMsg').textContent = m; };
  ensureAssets();
  try {
    if (/nocam/.test(location.search)) throw new Error('(테스트 모드)');
    msg('카메라를 켜는 중... (허용을 눌러 주세요)');
    await tracker.startCamera();
    await tracker.loadModel(msg);
    msg('준비 완료!');
  } catch (e) {
    console.warn(e);
    msg('카메라를 쓸 수 없어서 키보드/터치로 해요. ' + (e.message || ''));
    toast('카메라를 켜지 못했어요. 브라우저 설정에서 카메라를 허용해 주세요.', 5000);
  }
  renderMenu();
  show('menu');
  audio.say('문하민의 모션 아케이드에 온 걸 환영해!');
};

// ---------- 매 프레임 ----------
const pip = $('pip'), pctx = pip.getContext('2d');
let calibCanvas = null;
const hoverState = new Map();
let last = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  tracker.tick(now);
  const W = innerWidth, H = innerHeight;
  if (overlay.width !== W || overlay.height !== H) { overlay.width = W; overlay.height = H; }
  const L = limbs();

  if (screen === 'hud' && game) { targets.update(dt, L, W, H); }
  if (game && ['hud', 'result', 'pause', 'calib'].includes(screen)) game.update(dt);
  else drawStars(dt);
  if (screen === 'calib') updateCalib();
  drawChars(dt);
  hoverDom(dt, L);

  // 그리기: 표적, 손발 커서, 번쩍임
  octx.clearRect(0, 0, W, H);
  if (screen === 'hud') { drawSignal(dt, W, H); targets.draw(octx, W, H); }
  drawCursors(L, W, H);
  if (flashA > 0) { octx.fillStyle = flashC; octx.globalAlpha = flashA; octx.fillRect(0, 0, W, H); octx.globalAlpha = 1; flashA = Math.max(0, flashA - dt * 1.5); }
  updateFollow(dt);
  if (screen === 'hud' || screen === 'result' || screen === 'pause') drawPip();
  if (DEBUG) { octx.fillStyle = '#fff'; octx.font = '14px monospace'; octx.fillText(`fps ${tracker.fps} ${JSON.stringify(motion.dbg)} lane ${motion.lane} int ${motion.intensity.toFixed(2)} duck ${motion.ducking} jumps ${motion.jumpCount}`, 10, H - 10); }
}
requestAnimationFrame(frame);
window.__arcade = { get game() { return game; }, motion, targets, tracker, sim, keys };

function drawCursors(L, W, H) {
  const m = Math.min(W, H);
  const style = { lh: ['#4fe3ff', '✋'], rh: ['#ff4fa3', '✋'], lf: ['#ffcf33', '🦶'], rf: ['#ffcf33', '🦶'], mouse: ['#ffffff', ''] };
  const showFeet = screen === 'hud';
  for (const [k, p] of Object.entries(L)) {
    if (!p) continue;
    if ((k === 'lf' || k === 'rf') && !showFeet) continue;
    const [c] = style[k];
    const x = p.x * W, y = p.y * H, r = m * 0.032;
    octx.save();
    octx.shadowColor = c; octx.shadowBlur = 20;
    octx.fillStyle = c + 'cc'; octx.beginPath(); octx.arc(x, y, r, 0, Math.PI * 2); octx.fill();
    octx.shadowBlur = 0; octx.lineWidth = r * 0.2; octx.strokeStyle = '#fff'; octx.stroke();
    octx.restore();
  }
}

function hoverDom(dt, L) {
  if (screen === 'hud' || screen === 'title') return;
  const els = [...document.querySelectorAll(`#${screen} [data-hover]`)];
  const hands = ['lh', 'rh', 'mouse'].map(k => L[k]).filter(Boolean);
  const W = innerWidth, H = innerHeight;
  for (const el of els) {
    const r = el.getBoundingClientRect();
    const hit = hands.find(p => p.x * W > r.left && p.x * W < r.right && p.y * H > r.top && p.y * H < r.bottom);
    let v = hoverState.get(el) || 0;
    if (hit && !(L.mouse && hit === L.mouse)) {
      v += dt / 1.3;
      el.classList.add('hot');
      octx.save(); octx.lineWidth = 10; octx.strokeStyle = '#7dff7a'; octx.lineCap = 'round';
      octx.beginPath(); octx.arc(hit.x * W, hit.y * H, Math.min(W, H) * 0.05, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, v)); octx.stroke(); octx.restore();
      if (v >= 1) { v = 0; el.click(); }
    } else { v = Math.max(0, v - dt * 2); el.classList.toggle('hot', !!(hit && L.mouse === hit)); }
    hoverState.set(el, v);
  }
}

// 미니 화면은 사람을 따라 확대/이동한다(디지털 카메라 따라가기)
const follow = { cx: 0.5, cy: 0.5, z: 1 };
function updateFollow(dt) {
  const mp = motion.mp;
  let cx = 0.5, cy = 0.5, z = 1;
  if (mp && motion.present) {
    const pts = [0, 11, 12, 23, 24, 25, 26, 27, 28].map(i => mp[i]).filter(p => p.v > 0.4);
    if (pts.length > 3) {
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const hgt = Math.max(0.2, (y1 - y0) * 1.35);
      z = Math.min(2.2, Math.max(1, 1 / hgt));
      cx = (x0 + x1) / 2; cy = (y0 + y1) / 2;
    }
  }
  const k = 1 - Math.exp(-dt / 0.5);
  follow.cx += (cx - follow.cx) * k; follow.cy += (cy - follow.cy) * k; follow.z += (z - follow.z) * k;
}
// 화면(0~1) 좌표 → 따라가기 확대된 미니 화면 좌표
function fx(x) { const hw = 0.5 / follow.z, c = Math.min(1 - hw, Math.max(hw, follow.cx)); return (x - (c - hw)) * follow.z; }
function fy(y) { const hh = 0.5 / follow.z, c = Math.min(1 - hh, Math.max(hh, follow.cy)); return (y - (c - hh)) * follow.z; }

function drawSkeleton(ctx, w, h, zoom) {
  const mp = motion.mp; if (!mp || !motion.present) return;
  const X = zoom ? x => fx(x) * w : x => x * w, Y = zoom ? y => fy(y) * h : y => y * h;
  ctx.lineWidth = Math.max(2, w / 100); ctx.strokeStyle = '#7dff7a'; ctx.lineCap = 'round';
  for (const [a, b] of BONES) {
    if (mp[a].v < 0.4 || mp[b].v < 0.4) continue;
    ctx.beginPath(); ctx.moveTo(X(mp[a].x), Y(mp[a].y)); ctx.lineTo(X(mp[b].x), Y(mp[b].y)); ctx.stroke();
  }
  ctx.fillStyle = '#ffcf33';
  ctx.beginPath(); ctx.arc(X(mp[0].x), Y(mp[0].y), w / 40, 0, Math.PI * 2); ctx.fill();
}
function drawVideo(ctx, w, h, zoom) {
  ctx.save(); ctx.translate(w, 0); ctx.scale(-1, 1);
  if (video.readyState >= 2) {
    if (zoom) {
      const vw = video.videoWidth, vh = video.videoHeight, sw = vw / follow.z, shh = vh / follow.z;
      // 거울 화면 기준 위치를 원래 영상 위치로 바꾼다
      const cxm = Math.min(1 - 0.5 / follow.z, Math.max(0.5 / follow.z, follow.cx));
      const cym = Math.min(1 - 0.5 / follow.z, Math.max(0.5 / follow.z, follow.cy));
      const sx = (1 - cxm) * vw - sw / 2, sy = cym * vh - shh / 2;
      ctx.drawImage(video, sx, sy, sw, shh, 0, 0, w, h);
    } else ctx.drawImage(video, 0, 0, w, h);
  } else { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); }
  ctx.restore();
}
function drawPip() {
  pip.parentElement.style.display = tracker.ready ? '' : 'none';
  const r = pip.getBoundingClientRect();
  if (!r.width) return;
  const w = Math.round(r.width), h = Math.round(r.height);
  if (pip.width !== w) { pip.width = w; pip.height = h; }
  drawVideo(pctx, w, h, true);
  pctx.fillStyle = '#0006'; pctx.fillRect(0, 0, w, h);
  const B = motion.base;
  if (B && video.videoWidth) {
    const asp = video.videoWidth / video.videoHeight;
    const x0 = fx((B.cx - 0.4 * B.T) / asp) * w, x1 = fx((B.cx + 0.4 * B.T) / asp) * w;
    const lane = getInput().lane;
    pctx.fillStyle = '#4fe3ff33';
    if (lane === -1) pctx.fillRect(0, 0, x0, h); else if (lane === 1) pctx.fillRect(x1, 0, w - x1, h); else pctx.fillRect(x0, 0, x1 - x0, h);
    pctx.strokeStyle = '#ffffff88'; pctx.setLineDash([6, 6]); pctx.lineWidth = 2;
    for (const x of [x0, x1]) { pctx.beginPath(); pctx.moveTo(x, 0); pctx.lineTo(x, h); pctx.stroke(); }
    pctx.setLineDash([]);
  }
  drawSkeleton(pctx, w, h, true);
}

function updateCalib() {
  const f = $('calibFrame');
  if (!calibCanvas) { calibCanvas = document.createElement('canvas'); calibCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; f.prepend(calibCanvas); }
  const r = f.getBoundingClientRect(), w = Math.round(r.width), h = Math.round(r.height);
  if (calibCanvas.width !== w) { calibCanvas.width = w; calibCanvas.height = h; }
  const c = calibCanvas.getContext('2d');
  drawVideo(c, w, h); drawSkeleton(c, w, h);
  const prog = motion.base ? 1 : motion.calib.progress;
  $('calibFill').style.width = prog * 100 + '%';
  let title = '카메라 앞에 서 주세요', sub = '태블릿에서 두세 걸음 떨어져요.<br>몸이 보이면 바로 시작해요.';
  if (motion.present && motion.upperBody) {
    title = '좋아요! 잠깐만 가만히~'; sub = motion.fullBody ? '곧 시작해요!' : '발까지 보이면 더 잘 돼요.<br>한 걸음 뒤로 가도 좋아요.';
  } else if (motion.mp) { title = '조금 더 뒤로!'; sub = '어깨랑 배가 화면에 나와야 해요.'; }
  f.classList.toggle('good', !!motion.upperBody);
  if ($('calibTitle').textContent !== title) $('calibTitle').textContent = title;
  if ($('calibSub').innerHTML !== sub) $('calibSub').innerHTML = sub;
  if (motion.base) { audio.powerup(); beginPlay(); }
}

// 메뉴 배경: 날아가는 별
const sc = $('stars'), sctx = sc.getContext('2d');
const SP = Array.from({ length: 260 }, () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() }));
function drawStars(dt) {
  const W = innerWidth, H = innerHeight;
  if (sc.width !== W || sc.height !== H) { sc.width = W; sc.height = H; }
  const g = sctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
  g.addColorStop(0, '#2a1d6e'); g.addColorStop(0.55, '#0e1240'); g.addColorStop(1, '#05061a');
  sctx.fillStyle = g; sctx.fillRect(0, 0, W, H);
  for (const s of SP) {
    s.z -= dt * 0.12; if (s.z <= 0.02) { s.x = Math.random() * 2 - 1; s.y = Math.random() * 2 - 1; s.z = 1; }
    const k = 0.5 / s.z, x = W / 2 + s.x * W * k * 0.5, y = H / 2 + s.y * H * k * 0.5;
    const r = Math.min(3.2, (1 - s.z) * 3.4);
    sctx.fillStyle = `rgba(255,255,255,${Math.min(1, (1 - s.z) * 1.4)})`;
    sctx.beginPath(); sctx.arc(x, y, r, 0, Math.PI * 2); sctx.fill();
  }
}

// 화면 꺼짐 방지
async function wake() { try { await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); else if (game?.state === 'play') pauseGame(); });
wake();

// 장애물 신호: 글씨 대신 화면 가장자리 불빛과 화살표
const SIG = {
  jump: { c: '255,207,51', edge: 'top', dir: [0, -1] },
  duck: { c: '255,79,163', edge: 'bottom', dir: [0, 1] },
  left: { c: '125,255,122', edge: 'left', dir: [-1, 0] },
  right: { c: '125,255,122', edge: 'right', dir: [1, 0] },
  stay: { c: '125,255,122', edge: 'bottom', dir: null },
  run: { c: '125,255,122', edge: 'left', dir: null },
  meteor: { c: '255,50,50', edge: 'all', dir: null },
};
function drawSignal(dt, W, H) {
  if (!signal) return;
  signal.t += dt;
  if (signal.t > signal.dur) { signal = null; return; }
  const S = SIG[signal.kind]; if (!S) return;
  const t = signal.t, fade = Math.min(1, t * 6) * Math.min(1, (signal.dur - t) * 3);
  const a = fade * (0.55 + 0.45 * Math.sin(t * (signal.kind === 'meteor' ? 22 : 12)));
  const m = Math.min(W, H), depth = m * 0.28;
  const edges = S.edge === 'all' ? ['top', 'bottom', 'left', 'right'] : [S.edge];
  for (const e of edges) {
    let g;
    if (e === 'top') g = octx.createLinearGradient(0, 0, 0, depth);
    if (e === 'bottom') g = octx.createLinearGradient(0, H, 0, H - depth);
    if (e === 'left') g = octx.createLinearGradient(0, 0, depth, 0);
    if (e === 'right') g = octx.createLinearGradient(W, 0, W - depth, 0);
    g.addColorStop(0, `rgba(${S.c},${0.85 * a})`); g.addColorStop(1, `rgba(${S.c},0)`);
    octx.fillStyle = g;
    if (e === 'top') octx.fillRect(0, 0, W, depth);
    if (e === 'bottom') octx.fillRect(0, H - depth, W, depth);
    if (e === 'left') octx.fillRect(0, 0, depth, H);
    if (e === 'right') octx.fillRect(W - depth, 0, depth, H);
  }
  if (!S.dir) return;
  // 움직이는 화살표 3개 (⌃ 모양)
  const [dx, dy] = S.dir, cx = dx ? (dx < 0 ? W * 0.2 : W * 0.8) : W / 2, cy = dy ? (dy < 0 ? H * 0.3 : H * 0.72) : H * 0.45;
  const size = m * 0.07;
  octx.save();
  octx.lineCap = 'round'; octx.lineJoin = 'round'; octx.lineWidth = size * 0.35;
  octx.shadowColor = `rgb(${S.c})`; octx.shadowBlur = 25;
  for (let k = 0; k < 3; k++) {
    const ph = ((t * 1.6 + k / 3) % 1);
    const off = (ph - 0.5) * size * 3.5;
    const x = cx + dx * off, y = cy + dy * off;
    octx.strokeStyle = `rgba(${S.c},${fade * Math.sin(ph * Math.PI)})`;
    octx.beginPath();
    if (dy) { octx.moveTo(x - size, y - dy * size * 0.6); octx.lineTo(x, y + dy * size * 0.4); octx.lineTo(x + size, y - dy * size * 0.6); }
    else { octx.moveTo(x - dx * size * 0.6, y - size); octx.lineTo(x + dx * size * 0.4, y); octx.lineTo(x - dx * size * 0.6, y + size); }
    octx.stroke();
  }
  octx.restore();
}
