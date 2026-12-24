// 程序化 Web Audio 打击音效与暗紫霓虹氛围 BGM
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.bgmTimer = null;
    this.bgmStep = 0;
  }

  ensureCtx() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (!this.enabled) {
      this.stopBgm();
    } else {
      this.startBgm();
    }
    return this.enabled;
  }

  tone(freq, endFreq, duration, type = 'triangle', volume = 0.12) {
    if (!this.enabled) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playEvent(ev) {
    if (!this.enabled || !ev) return;
    switch (ev.type) {
      case 'swing':
        this.tone(280, 120, 0.08, 'sine', 0.06);
        break;
      case 'hit_light':
        this.tone(ev.heavy ? 180 : 240, 60, ev.heavy ? 0.16 : 0.09, 'sawtooth', ev.heavy ? 0.16 : 0.1);
        break;
      case 'jump':
        this.tone(220, 440, 0.11, 'sine', 0.06);
        break;
      case 'dash':
        this.tone(520, 180, 0.12, 'triangle', 0.07);
        break;
      case 'skill_cast':
        this.tone(360, 720, 0.18, 'triangle', 0.1);
        break;
      case 'big_blast':
        this.tone(160, 38, 0.35, 'sawtooth', 0.2);
        this.tone(90, 28, 0.42, 'square', 0.12);
        break;
      case 'black_flash':
        this.tone(900, 90, 0.26, 'sawtooth', 0.2);
        this.tone(140, 40, 0.32, 'square', 0.18);
        break;
      case 'domain_open':
        this.tone(110, 55, 0.75, 'sawtooth', 0.2);
        this.tone(440, 220, 0.55, 'triangle', 0.1);
        break;
      case 'domain_clash':
        this.tone(220, 660, 0.5, 'sawtooth', 0.16);
        break;
      case 'ko':
        this.tone(280, 90, 0.55, 'sawtooth', 0.2);
        break;
      case 'counter_hit':
        this.tone(820, 210, 0.18, 'sawtooth', 0.18);
        this.tone(1200, 600, 0.12, 'triangle', 0.12);
        break;
      case 'guard_break':
        this.tone(300, 60, 0.42, 'sawtooth', 0.22);
        break;
      case 'domain_ready':
        this.tone(523.25, 783.99, 0.24, 'triangle', 0.14);
        setTimeout(() => this.tone(783.99, 1046.5, 0.28, 'sine', 0.12), 110);
        break;
      case 'round_start':
        this.tone(440, 660, 0.2, 'triangle', 0.12);
        break;
    }
  }

  startBgm() {
    if (!this.enabled || this.bgmTimer) return;
    this.ensureCtx();
    const notes = [110, 130.8, 146.8, 130.8, 98, 110, 123.5, 98];
    this.bgmTimer = setInterval(() => {
      if (!this.enabled) return;
      const n = notes[this.bgmStep % notes.length];
      this.tone(n, n * 0.99, 0.26, 'triangle', 0.032);
      if (this.bgmStep % 2 === 0) {
        this.tone(n * 2, n * 2, 0.14, 'sine', 0.02);
      }
      this.bgmStep += 1;
    }, 340);
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
