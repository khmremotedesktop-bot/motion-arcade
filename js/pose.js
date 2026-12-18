// 카메라 + MediaPipe 자세 인식 + 동작 해석(달리기, 점프, 숙이기, 좌우 이동, 손발 위치)
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const I = { nose: 0, ls: 11, rs: 12, lw: 15, rw: 16, li: 19, ri: 20, lh: 23, rh: 24, lk: 25, rk: 26, la: 27, ra: 28, lf: 31, rf: 32 };
export const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// 화면에 보이는 손발 위치(0~1)를 몸 기준으로 계산할 때 쓰는 배율
export const REACH_X = 4.2, REACH_Y = 4.6, HIP_SCREEN_Y = 0.55;

export class MotionAnalyzer {
  constructor() { this.reset(); }

  reset() {
    this.present = false;
    this.lastSeen = -10;
    this.base = null;
    this.calib = { start: -1, samples: [], progress: 0 };
    this.fullBody = false;
    this.steps = [];
    this.legState = 0;
    this.armState = 0;
    this.lastStep = -10;
    this.intensity = 0;
    this.airborne = false; this.airAt = -10; this.jumpAt = -10; this.duckAt = -10;
    this.energy = 0; this.prevP = null; this.prevHipY = 0; this.upperBody = false; this.center = 0.5;
    this.jumpCount = 0;
    this.ducking = false;
    this.lane = 0;
    this.limbs = { lh: null, rh: null, lf: null, rf: null };
    this.mp = null; // 거울처럼 뒤집은 0~1 좌표(미니 화면용)
    this.t = 0;
    this.dbg = {};
  }

  recalibrate() { this.base = null; this.calib = { start: -1, samples: [], progress: 0 }; }

  // lm: MediaPipe 랜드마크 배열(또는 null), t: 초, aspect: 영상 가로/세로
  // 기준 자세(base)는 고정된 틀이 아니라 사람을 계속 천천히 따라간다.
  // 그래서 앞뒤/좌우로 조금씩 움직여도, 화면 끝에 서 있어도 괜찮다.
  update(lm, t, aspect) {
    const dt = clamp(t - (this.t || t), 0, 0.2);
    this.t = t;
    if (!lm) {
      if (t - this.lastSeen > 1.0) { this.present = false; this.limbs = { lh: null, rh: null, lf: null, rf: null }; }
      this.fullBody = false; this.upperBody = false;
      this._ease(0, dt);
      if (!this.base) this._calibReset();
      return;
    }
    const P = lm.map(p => ({ x: (1 - p.x) * aspect, y: p.y, v: p.visibility ?? 1 }));
    this.mp = lm.map(p => ({ x: 1 - p.x, y: p.y, v: p.visibility ?? 1 }));
    const vis = i => P[i].v > 0.5 && P[i].y > -0.02 && P[i].y < 1.02;
    const hip = mid(P[I.lh], P[I.rh]);
    const sh = mid(P[I.ls], P[I.rs]);
    const T = Math.max(dist(sh, hip), 0.05);
    const inFrame = i => vis(i) && P[i].y < 0.985 && P[i].y > 0.015;
    this.upperBody = vis(I.ls) && vis(I.rs) && P[I.lh].v > 0.3 && P[I.rh].v > 0.3;
    this.fullBody = this.upperBody && inFrame(I.nose) && inFrame(I.la) && inFrame(I.ra);
    if (!this.upperBody) { // 어깨/엉덩이가 안 보이면 이번 프레임은 무시(마지막 상태 유지)
      if (t - this.lastSeen > 1.0) this.present = false;
      this._ease(this.intensity * 0.9, dt);
      return;
    }
    this.present = true;
    this.lastSeen = t;

    if (!this.base) { this._calibrate(P, hip, sh, T, t); this._limbs(P, hip, { hipY: hip.y, T }); return; }
    const B = this.base;

    // 몸 크기(멀어지거나 가까워져도 같은 기준으로) — 숙이거나 점프 중이 아닐 때만
    if (!this.ducking && !this.airborne) B.T += (T - B.T) * (1 - Math.exp(-dt / 0.8));

    // ---- 제자리 달리기 ① 양쪽 무릎/발목이 번갈아 올라가는 것을 센다 ----
    const legsVis = vis(I.lk) && vis(I.rk);
    const anklesVis = vis(I.la) && vis(I.ra);
    let s = null, th = 0.09;
    if (legsVis || anklesVis) {
      const sk = legsVis ? (P[I.lk].y - P[I.rk].y) / B.T : null;
      const sa = anklesVis ? (P[I.la].y - P[I.ra].y) / B.T : null;
      s = sk != null && sa != null ? (sk + sa) / 2 : (sk ?? sa);
    } else if (vis(I.lw) && vis(I.rw)) { // 다리가 안 보이면 팔 흔들기로
      s = (P[I.lw].y - P[I.rw].y) / B.T; th = 0.2;
    }
    if (s != null && t - this.jumpAt > 0.5) {
      if (this.legState <= 0 && s > th) { this.legState = 1; this._step(t); }
      else if (this.legState >= 0 && s < -th) { this.legState = -1; this._step(t); }
    }
    this.steps = this.steps.filter(x => t - x < 1.5);
    const cadence = this.steps.length / 1.5;
    let target = 0;
    if (this.steps.length >= 2 && t - this.lastStep < 0.7) target = clamp((cadence - 0.5) / 2.3, 0.3, 1);

    // ---- 제자리 달리기 ② 몸이 얼마나 들썩이는지(무릎, 발, 손목, 엉덩이 움직임) ----
    if (this.prevP && dt > 0) {
      let sum = 0, n = 0;
      for (const i of [I.lk, I.rk, I.la, I.ra, I.lw, I.rw]) {
        if (!vis(i) || this.prevP[i].v <= 0.5) continue;
        sum += Math.abs(P[i].y - this.prevP[i].y); n++;
      }
      sum += Math.abs(hip.y - this.prevHipY) * 2; n += 2;
      const e = n ? (sum / n) / B.T / dt : 0;             // 몸 크기 기준 초당 움직임
      this.energy += (Math.min(e, 6) - this.energy) * (1 - Math.exp(-dt / 0.5));
    }
    this.prevP = P; this.prevHipY = hip.y;
    const eTarget = clamp((this.energy - 0.7) / 1.8, 0, 1);
    if (t - this.jumpAt > 0.6) target = Math.max(target, eTarget);
    this._ease(target, dt);

    // ---- 점프 / 숙이기(기준보다 갑자기 올라가거나 내려가면) ----
    const rise = (B.hipY - hip.y) / B.T;       // +면 위로
    const shDrop = (sh.y - B.shY) / B.T;       // +면 아래로
    const ankleRise = anklesVis && B.la != null ? Math.min(B.la - P[I.la].y, B.ra - P[I.ra].y) / B.T : null;
    if (!this.airborne) {
      if (rise > 0.15 && (ankleRise == null ? rise > 0.22 : ankleRise > 0.07)) { this.airborne = true; this.airAt = t; this.jumpAt = t; this.jumpCount++; }
    } else if (rise < 0.07 || t - this.airAt > 1.0) { this.airborne = false; if (t - this.airAt > 1.0) this._rebase(P, hip, sh); }
    if (!this.ducking && shDrop > 0.28) { this.ducking = true; this.duckAt = t; }
    else if (this.ducking && (shDrop < 0.17 || t - this.duckAt > 3)) { this.ducking = false; if (t - this.duckAt > 3) this._rebase(P, hip, sh); }

    // 기준 높이: 평소에는 빨리(1.2초), 점프/숙이기 중에는 천천히 따라간다.
    // → 앞뒤로 걸어가서 높이가 바뀌어도 금방 다시 맞춰진다.
    const tauY = this.airborne || this.ducking ? 4 : 1.2;
    const ky = 1 - Math.exp(-dt / tauY);
    B.hipY += (hip.y - B.hipY) * ky; B.shY += (sh.y - B.shY) * ky;
    if (anklesVis) { if (B.la == null) { B.la = P[I.la].y; B.ra = P[I.ra].y; } B.la += (P[I.la].y - B.la) * ky; B.ra += (P[I.ra].y - B.ra) * ky; }

    // ---- 좌우 이동(3줄): 가운데 기준도 사람을 천천히 따라간다 ----
    const lx = (hip.x - B.cx) / B.T;
    if (this.lane === 0) { if (lx > 0.5) this.lane = 1; else if (lx < -0.5) this.lane = -1; }
    else if (this.lane === 1) { if (lx < 0.25) this.lane = lx < -0.5 ? -1 : 0; }
    else if (this.lane === -1) { if (lx > -0.25) this.lane = lx > 0.5 ? 1 : 0; }
    // 가운데 줄일 때는 2초, 옆 줄에 있을 때는 6초에 걸쳐 그 자리를 새 가운데로 삼는다
    const kx = 1 - Math.exp(-dt / (this.lane === 0 ? 2 : 6));
    B.cx += (hip.x - B.cx) * kx;
    this.center = B.cx / aspect; // 미니 화면용(0~1)

    this._limbs(P, hip, B);
    this.dbg = { s: s?.toFixed(2), cad: cadence.toFixed(1), en: this.energy.toFixed(2), rise: rise.toFixed(2), duck: shDrop.toFixed(2), lx: lx.toFixed(2), ank: ankleRise?.toFixed(2) };
  }

  _rebase(P, hip, sh) {
    const B = this.base;
    B.hipY = hip.y; B.shY = sh.y;
    if (P[I.la].v > 0.5) { B.la = P[I.la].y; B.ra = P[I.ra].y; }
  }

  _ease(target, dt) {
    const tau = target > this.intensity ? 0.15 : 0.45;
    this.intensity += (target - this.intensity) * (1 - Math.exp(-dt / tau));
    if (this.intensity < 0.02) this.intensity = 0;
  }

  _step(t) {
    if (t - this.lastStep < 0.11) return;
    this.lastStep = t;
    this.steps.push(t);
  }

  _calibReset() { this.calib.start = -1; this.calib.samples = []; this.calib.progress = 0; }

  // 시작 전 잠깐 서 있기: 어깨와 엉덩이만 보이면 된다(발까지 안 보여도 OK)
  _calibrate(P, hip, sh, T, t) {
    const C = this.calib;
    if (!this.upperBody) { this._calibReset(); return; }
    if (C.start < 0) C.start = t;
    const ank = P[I.la].v > 0.5 && P[I.ra].v > 0.5;
    C.samples.push({ hipY: hip.y, shY: sh.y, cx: hip.x, T, la: ank ? P[I.la].y : null, ra: ank ? P[I.ra].y : null });
    C.progress = clamp((t - C.start) / 1.2, 0, 1);
    if (C.progress >= 1) {
      const n = C.samples.length, avg = k => C.samples.reduce((a, s) => a + s[k], 0) / n;
      const withAnk = C.samples.filter(s => s.la != null);
      this.base = { hipY: avg('hipY'), shY: avg('shY'), cx: avg('cx'), T: avg('T'),
        la: withAnk.length > n / 2 ? withAnk.reduce((a, s) => a + s.la, 0) / withAnk.length : null,
        ra: withAnk.length > n / 2 ? withAnk.reduce((a, s) => a + s.ra, 0) / withAnk.length : null };
      this.lane = 0; this.steps = []; this.intensity = 0; this.airborne = false; this.ducking = false;
    }
  }

  _limbs(P, hip, B) {
    const v = i => P[i].v > 0.45;
    const map = p => ({ x: 0.5 + (p.x - hip.x) / (B.T * REACH_X), y: HIP_SCREEN_Y + (p.y - B.hipY) / (B.T * REACH_Y) });
    const pick = (a, b) => v(a) ? map(P[a]) : v(b) ? map(P[b]) : null;
    this.limbs = { lh: pick(I.li, I.lw), rh: pick(I.ri, I.rw), lf: pick(I.lf, I.la), rf: pick(I.rf, I.ra) };
  }
}

export class PoseTracker {
  constructor(video) {
    this.video = video;
    this.motion = new MotionAnalyzer();
    this.landmarker = null;
    this.stream = null;
    this.lastVideoTime = -1;
    this.lastTs = 0;
    this.fps = 0;
    this._fpsN = 0; this._fpsT = 0;
  }

  async loadModel(onMsg) {
    const base = new URL('../vendor/mediapipe/', import.meta.url).href;
    onMsg?.('인공지능 눈 준비 중... (처음 한 번은 조금 걸려요)');
    const fileset = await FilesetResolver.forVisionTasks(base + 'wasm');
    const buf = await fetchWithProgress(base + 'pose_landmarker_lite.task', p => onMsg?.(`인공지능 눈 받는 중... ${Math.round(p * 100)}%`));
    const opts = d => ({
      baseOptions: { modelAssetBuffer: new Uint8Array(buf), delegate: d },
      runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { this.landmarker = await PoseLandmarker.createFromOptions(fileset, opts('GPU')); }
    catch (e) { console.warn('GPU 실패, CPU 사용', e); this.landmarker = await PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
  }

  async startCamera() {
    if (this.stream) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('이 브라우저는 카메라를 쓸 수 없어요. 크롬이나 삼성 인터넷의 https 주소로 열어 주세요.');
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    });
    this.video.srcObject = this.stream;
    await this.video.play();
  }

  get ready() { return !!(this.landmarker && this.stream && this.video.readyState >= 2); }

  // 매 프레임 호출. 새 영상 프레임이 있을 때만 인식한다.
  tick(nowMs) {
    if (!this.ready) return false;
    const v = this.video;
    if (v.currentTime === this.lastVideoTime) return false;
    this.lastVideoTime = v.currentTime;
    const ts = Math.max(nowMs, this.lastTs + 1);
    this.lastTs = ts;
    let res;
    try { res = this.landmarker.detectForVideo(v, ts); } catch (e) { console.warn(e); return false; }
    this.motion.update(res.landmarks?.[0] || null, ts / 1000, (v.videoWidth || 4) / (v.videoHeight || 3));
    this._fpsN++;
    if (ts - this._fpsT > 1000) { this.fps = this._fpsN; this._fpsN = 0; this._fpsT = ts; }
    return true;
  }
}

async function fetchWithProgress(url, onP) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('모델을 불러오지 못했어요 (' + r.status + ')');
  const total = +r.headers.get('content-length') || 0;
  if (!r.body || !total) return await r.arrayBuffer();
  const reader = r.body.getReader();
  const out = new Uint8Array(total);
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > out.length) { // 압축 전송 등으로 크기가 다를 때
      const b = await new Response(new Blob([out.slice(0, got), value, ...(await drain(reader))])).arrayBuffer();
      return b;
    }
    out.set(value, got); got += value.length;
    onP?.(got / total);
  }
  return got === total ? out.buffer : out.slice(0, got).buffer;
}
async function drain(reader) { const parts = []; for (;;) { const { done, value } = await reader.read(); if (done) return parts; parts.push(value); } }
