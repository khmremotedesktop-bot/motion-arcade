// 효과음(Kenney CC0) + 칩튠 배경음악 + 한국어 음성 안내
const SFX = {
  coin: 'assets/platformer/sounds/coin.ogg',
  jump: 'assets/platformer/sounds/jump.ogg',
  land: 'assets/platformer/sounds/land.ogg',
  break: 'assets/platformer/sounds/break.ogg',
  fall: 'assets/platformer/sounds/fall.ogg',
  blaster: 'assets/fps/sounds/blaster.ogg',
  destroy: 'assets/fps/sounds/enemy_destroy.ogg',
  hurt: 'assets/fps/sounds/enemy_hurt.ogg',
  impact: 'assets/fps/sounds/impact.ogg',
  select: 'assets/fps/sounds/weapon_change.ogg',
  whoosh: 'assets/fps/sounds/jump_c.ogg',
};

const SONGS = {
  // [코드 근음(반음), 멜로디 16칸 x 4마디(null=쉼)]
  run: {
    bpm: 140, roots: [48, 45, 41, 43], chords: [[0, 4, 7], [0, 3, 7], [0, 4, 7], [0, 4, 7]],
    mel: [
      72, null, 76, null, 79, null, 76, null, 84, null, 79, null, 76, null, 79, null,
      76, null, 72, null, 69, null, 72, null, 76, null, 77, null, 76, null, 72, null,
      77, null, 81, null, 84, null, 81, null, 77, null, 81, null, 84, null, 86, null,
      83, null, null, null, 79, null, null, null, 83, null, 86, null, 84, null, 83, null],
  },
  menu: {
    bpm: 104, roots: [48, 43, 45, 41], chords: [[0, 4, 7, 11], [0, 4, 7, 10], [0, 3, 7, 10], [0, 4, 7, 11]],
    mel: [
      79, null, null, null, 76, null, null, null, 72, null, 74, null, 76, null, null, null,
      74, null, null, null, 71, null, null, null, 67, null, null, null, null, null, null, null,
      72, null, null, null, 76, null, null, null, 79, null, 81, null, 79, null, null, null,
      77, null, 76, null, 74, null, 72, null, 74, null, null, null, null, null, null, null],
  },
};

export class Audio {
  constructor() {
    this.ctx = null; this.buf = {}; this.master = null; this.musicGain = null;
    this.song = null; this.step = 0; this.nextTime = 0; this.timer = null; this.transpose = 0;
    this.voice = null; this.speechOn = true;
  }

  async unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.16; this.musicGain.connect(this.master);
      this.load();
      this._pickVoice();
      speechSynthesis?.addEventListener?.('voiceschanged', () => this._pickVoice());
    }
    if (this.ctx.state !== 'running') try { await this.ctx.resume(); } catch {}
  }

  async load() {
    await Promise.all(Object.entries(SFX).map(async ([k, url]) => {
      try { const r = await fetch(url); this.buf[k] = await this.ctx.decodeAudioData(await r.arrayBuffer()); }
      catch (e) { console.warn('소리 로드 실패', k, e); }
    }));
  }

  play(name, { rate = 1, vol = 1 } = {}) {
    const b = this.buf[name]; if (!b || !this.ctx) return;
    const s = this.ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
    const g = this.ctx.createGain(); g.gain.value = vol;
    s.connect(g).connect(this.master); s.start();
  }

  // 짧은 효과음 합성(띠링, 팡파레 등)
  tone(freqs, { type = 'square', dur = 0.09, vol = 0.18, gap = 0.07 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    freqs.forEach((f, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = f;
      const t = t0 + i * gap;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
    });
  }
  fanfare() { this.tone([523, 659, 784, 1047, 784, 1047], { dur: 0.18, gap: 0.12, vol: 0.2 }); }
  powerup() { this.tone([392, 523, 659, 784, 1047, 1319], { dur: 0.08, gap: 0.05, vol: 0.15 }); }
  beep(hi) { this.tone([hi ? 1047 : 523], { dur: 0.18, vol: 0.2 }); }

  music(name, transpose = 0) {
    if (!this.ctx) return;
    if (this.song === SONGS[name] && this.transpose === transpose) return;
    this.song = SONGS[name] || null; this.transpose = transpose; this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    clearInterval(this.timer);
    if (this.song) this.timer = setInterval(() => this._schedule(), 25);
  }
  stopMusic() { clearInterval(this.timer); this.song = null; }

  _schedule() {
    const S = this.song; if (!S) return;
    const spb = 60 / S.bpm / 4;
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      const st = this.step % 64, bar = Math.floor(st / 16), b = st % 16, t = this.nextTime, tr = this.transpose;
      const root = S.roots[bar] + tr, chord = S.chords[bar];
      if (b % 2 === 0) this._note(root - 12 + (b % 4 === 2 ? 12 : 0), t, spb * 1.8, 'triangle', 0.55);
      this._note(root + 24 + chord[b % chord.length], t, spb * 0.8, 'square', 0.12);
      const m = S.mel[st]; if (m != null) this._note(m + tr, t, spb * 1.7, 'square', 0.3);
      if (S === SONGS.run) {
        if (b % 4 === 0) this._kick(t);
        if (b % 4 === 2) this._hat(t, 0.25);
        if (b % 8 === 4) this._hat(t, 0.5, 0.12);
      }
      this.nextTime += spb; this.step++;
    }
  }
  _note(midi, t, dur, type, vol) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.musicGain); o.start(t); o.stop(t + dur + 0.02);
  }
  _kick(t) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(g).connect(this.musicGain); o.start(t); o.stop(t + 0.16);
  }
  _hat(t, vol, dur = 0.04) {
    if (!this._noise) {
      const len = this.ctx.sampleRate * 0.2, b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noise = b;
    }
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this._noise; f.type = 'highpass'; f.frequency.value = 7000;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.musicGain); s.start(t); s.stop(t + dur + 0.01);
  }

  _pickVoice() {
    const vs = window.speechSynthesis?.getVoices?.() || [];
    this.voice = vs.find(v => /ko/i.test(v.lang)) || null;
  }
  say(text) {
    if (!this.speechOn || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR'; u.rate = 1.15; u.pitch = 1.2; u.volume = 1;
      if (this.voice) u.voice = this.voice;
      speechSynthesis.speak(u);
    } catch {}
  }
}
