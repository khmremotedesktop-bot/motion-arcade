// 효과음(Kenney CC0) + 배경음악(CC0 음악 파일) + 한국어 음성 안내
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

// 배경음악: 무료(CC0) 실제 음악 파일 (출처는 assets/music/CREDITS.txt)
const SONGS = {
  menu: 'assets/music/menu.mp3?v=2',
  tutorial: 'assets/music/tutorial.mp3?v=2',
  run1: 'assets/music/run1.mp3?v=2',
  run2: 'assets/music/run2.mp3?v=2',
  run3: 'assets/music/run3.mp3?v=2',
  clear: 'assets/music/clear.mp3?v=2',
};

export class Audio {
  constructor() {
    this.ctx = null; this.buf = {}; this.master = null; this.musicGain = null;
    this.song = null; this.el = null; this.fading = [];
    this.voice = null; this.speechOn = true;
  }

  async unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.5; this.musicGain.connect(this.master);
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

  // 노래 바꾸기(부드럽게 넘어감). loop=false면 한 번만
  music(name, { loop = true, vol = 1 } = {}) {
    if (!this.ctx) return;
    if (this.song === name && this.el && !this.el.paused) return;
    this.stopMusic();
    const url = SONGS[name]; if (!url) return;
    this.song = name;
    const el = new window.Audio(url);
    el.loop = loop; el.preload = 'auto'; el.crossOrigin = 'anonymous';
    const src = this.ctx.createMediaElementSource(el), g = this.ctx.createGain();
    g.gain.setValueAtTime(0, this.ctx.currentTime);
    g.gain.linearRampToValueAtTime(vol, this.ctx.currentTime + 0.8);
    src.connect(g).connect(this.musicGain);
    this.el = el; this.elGain = g;
    el.play().catch(e => console.warn('음악 재생 실패', e));
  }
  stopMusic(fade = 0.6) {
    const el = this.el, g = this.elGain;
    this.song = null; this.el = null; this.elGain = null;
    if (!el) return;
    const t = this.ctx.currentTime;
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => { el.pause(); el.src = ''; }, fade * 1000 + 50);
  }
  // 음성 안내가 나올 때 음악을 살짝 줄인다
  duck(on) {
    if (!this.musicGain) return;
    const t = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(t);
    this.musicGain.gain.setTargetAtTime(on ? 0.22 : 0.5, t, 0.15);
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
      u.onstart = () => this.duck(true); u.onend = u.onerror = () => this.duck(false);
      speechSynthesis.speak(u);
    } catch {}
  }
}
