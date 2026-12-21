/* Синтезированные звуки Zaton Poker (Web Audio API) — без внешних файлов. */

export class SoundEngine {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.ctx = null;
    this.master = null;
  }

  unlock() {
    if (!this.enabled) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.9;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch {
      /* звук не критичен для игры */
    }
  }

  setEnabled(enabled) {
    this.enabled = !!enabled;
    if (this.enabled) this.unlock();
  }

  _ready() {
    if (!this.enabled) return false;
    if (!this.ctx) this.unlock();
    return !!this.ctx && this.ctx.state !== 'closed';
  }

  _tone({ freq = 440, to = null, dur = 0.1, type = 'sine', gain = 0.04, delay = 0, attack = 0.008 }) {
    if (!this._ready()) return;
    try {
      const ctx = this.ctx;
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch {
      /* ignore */
    }
  }

  _noise({ dur = 0.07, gain = 0.025, delay = 0, freq = 1800, q = 0.7, type = 'bandpass' }) {
    if (!this._ready()) return;
    try {
      const ctx = this.ctx;
      const t0 = ctx.currentTime + delay;
      const frames = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.master);
      src.start(t0);
    } catch {
      /* ignore */
    }
  }

  deal() {
    this._noise({ dur: 0.09, gain: 0.035, freq: 2600, q: 0.8 });
    this._noise({ dur: 0.07, gain: 0.028, freq: 1900, q: 0.8, delay: 0.07 });
    this._tone({ freq: 240, to: 140, dur: 0.05, type: 'triangle', gain: 0.018, delay: 0.01 });
  }

  card() {
    this._noise({ dur: 0.08, gain: 0.03, freq: 2400, q: 0.9 });
    this._tone({ freq: 520, to: 300, dur: 0.045, type: 'sine', gain: 0.015 });
  }

  chip() {
    this._tone({ freq: 1900, to: 1500, dur: 0.05, type: 'triangle', gain: 0.035 });
    this._tone({ freq: 2500, to: 2100, dur: 0.045, type: 'sine', gain: 0.02, delay: 0.035 });
    this._noise({ dur: 0.04, gain: 0.012, freq: 4200, q: 1.2 });
  }

  check() {
    this._tone({ freq: 170, to: 105, dur: 0.07, type: 'triangle', gain: 0.055 });
    this._tone({ freq: 150, to: 95, dur: 0.07, type: 'triangle', gain: 0.04, delay: 0.085 });
  }

  fold() {
    this._noise({ dur: 0.14, gain: 0.022, freq: 700, q: 0.5, type: 'lowpass' });
  }

  turn() {
    this._tone({ freq: 740, dur: 0.16, type: 'sine', gain: 0.03 });
    this._tone({ freq: 988, dur: 0.24, type: 'sine', gain: 0.026, delay: 0.1 });
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this._tone({ freq: f, dur: 0.42, type: 'sine', gain: 0.04, delay: i * 0.085, attack: 0.012 });
      this._tone({ freq: f * 2, dur: 0.2, type: 'triangle', gain: 0.012, delay: i * 0.085 });
    });
  }

  alert() {
    this._tone({ freq: 440, dur: 0.12, type: 'sine', gain: 0.03 });
    this._tone({ freq: 349, dur: 0.16, type: 'sine', gain: 0.026, delay: 0.1 });
  }

  click() {
    this._tone({ freq: 900, to: 620, dur: 0.035, type: 'sine', gain: 0.02 });
  }
}
