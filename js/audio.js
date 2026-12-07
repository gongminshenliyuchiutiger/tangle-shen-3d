/**
 * TangleShen 療癒音效與觸覺回饋模組
 * 使用 Web Audio API 即時合成多風格 ASMR 音效（塑膠卡榫 / 溫潤木珠 / Q彈泡泡），
 * 並在支援的行動裝置上搭配極短微震動（Haptic Feedback）。
 */
export class TangleAudio {
  constructor() {
    this.enabled = true;
    this.hapticEnabled = true;
    this.profile = 'plastic'; // 'plastic' | 'wood' | 'bubble'
    this.ctx = null;
    this.lastClickTime = 0;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (enabled) this.init();
  }

  setProfile(profile) {
    if (['plastic', 'wood', 'bubble'].includes(profile)) {
      this.profile = profile;
    }
  }

  /**
   * 行動裝置微震動回饋（不支援時靜默忽略）
   */
  vibrate(ms = 8) {
    if (!this.hapticEnabled) return;
    try {
      if (navigator && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch (_) {}
  }

  /**
   * 播放關節轉動卡榫音（依所選療癒風格即時合成）
   */
  playClick(intensity = 0.5) {
    const clamped = Math.max(0.15, Math.min(1, intensity));
    if (clamped > 0.35) {
      this.vibrate(7);
    }

    if (!this.enabled) return;
    this.init();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (now - this.lastClickTime < 0.045) return;
    this.lastClickTime = now;

    if (this.profile === 'wood') {
      this._synthWood(now, clamped);
    } else if (this.profile === 'bubble') {
      this._synthBubble(now, clamped);
    } else {
      this._synthPlastic(now, clamped);
    }
  }

  _synthPlastic(now, intensity) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = 'triangle';
    const baseFreq = 720 + Math.random() * 260;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(195, now + 0.028);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450 + Math.random() * 380, now);
    filter.Q.setValueAtTime(2.4, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.062 * intensity, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  _synthWood(now, intensity) {
    // 溫潤圓木珠輕碰共鳴
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = 'sine';
    const f = 340 + Math.random() * 110;
    osc.frequency.setValueAtTime(f * 1.45, now);
    osc.frequency.exponentialRampToValueAtTime(f, now + 0.045);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.09 * intensity, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  _synthBubble(now, intensity) {
    // Q 彈水滴／泡泡啵啵聲
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    const startFreq = 260 + Math.random() * 140;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 2.4, now + 0.055);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.075 * intensity, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.062);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /**
   * 拆開／扣回閉環的專屬「啵／喀」音效
   */
  playPopSnap(isOpening) {
    this.vibrate(isOpening ? 14 : 18);
    if (!this.enabled) return;
    this.init();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';

    if (isOpening) {
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.07);
    } else {
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.06);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /**
   * 切換造型或拍照時的柔和提示音
   */
  playMorphChime() {
    this.vibrate(10);
    if (!this.enabled) return;
    this.init();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const freqs = [523.25, 659.25];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.04, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  /**
   * 拍照快門音效
   */
  playShutter() {
    this.vibrate(12);
    if (!this.enabled) return;
    this.init();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    [0, 0.055].forEach((offset, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i === 0 ? 1200 : 880, now + offset);
      osc.frequency.exponentialRampToValueAtTime(220, now + offset + 0.025);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.linearRampToValueAtTime(0.055, now + offset + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.03);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.035);
    });
  }
}
