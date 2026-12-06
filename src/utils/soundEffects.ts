class StudioSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** Crisp tactile switch click for console dials & buttons */
  public playSwitchClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.024);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  /** Studio quartz countdown beep; finalTick = true produces a higher confirmation tone */
  public playCountdownBeep(finalTick = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(finalTick ? 1174.66 : 783.99, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(finalTick ? 0.16 : 0.11, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (finalTick ? 0.16 : 0.1));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (finalTick ? 0.18 : 0.12));
  }

  /** Mechanical SLR camera shutter: mirror slap + focal-plane curtain + film advance */
  public playShutterClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Short noise burst for mechanical curtain release
    const bufferSize = Math.floor(ctx.sampleRate * 0.14);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.025));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(2400, now);
    bandpass.Q.setValueAtTime(1.1, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.42, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.09);

    noise.connect(bandpass);
    bandpass.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);

    // 2. Low mechanical body thud (mirror slap)
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(210, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(52, now + 0.055);

    bodyGain.gain.setValueAtTime(0.32, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.07);

    // 3. Second curtain snap 55ms later
    const snapOsc = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snapOsc.type = 'square';
    snapOsc.frequency.setValueAtTime(1250, now + 0.052);
    snapOsc.frequency.exponentialRampToValueAtTime(260, now + 0.082);

    snapGain.gain.setValueAtTime(0.001, now + 0.05);
    snapGain.gain.linearRampToValueAtTime(0.11, now + 0.054);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    snapOsc.connect(snapGain);
    snapGain.connect(ctx.destination);
    snapOsc.start(now + 0.05);
    snapOsc.stop(now + 0.095);
  }

  /** Thermal photo-strip printer dispense motor + paper feed pulses */
  public playPrinterDispense() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const totalDuration = 2.1;

    // Stepper motor whir (sawtooth filtered softly)
    const motorOsc = ctx.createOscillator();
    const motorFilter = ctx.createBiquadFilter();
    const motorGain = ctx.createGain();

    motorOsc.type = 'sawtooth';
    motorOsc.frequency.setValueAtTime(118, now);
    motorOsc.frequency.setValueAtTime(132, now + 0.65);
    motorOsc.frequency.setValueAtTime(114, now + 1.35);

    motorFilter.type = 'bandpass';
    motorFilter.frequency.setValueAtTime(420, now);
    motorFilter.Q.setValueAtTime(2.0, now);

    motorGain.gain.setValueAtTime(0.001, now);
    motorGain.gain.linearRampToValueAtTime(0.065, now + 0.08);
    // Subtle pauses matching paper feed steps
    motorGain.gain.setValueAtTime(0.065, now + 0.58);
    motorGain.gain.linearRampToValueAtTime(0.015, now + 0.64);
    motorGain.gain.linearRampToValueAtTime(0.068, now + 0.72);
    motorGain.gain.setValueAtTime(0.068, now + 1.3);
    motorGain.gain.linearRampToValueAtTime(0.015, now + 1.38);
    motorGain.gain.linearRampToValueAtTime(0.065, now + 1.46);
    motorGain.gain.setValueAtTime(0.065, now + 1.92);
    motorGain.gain.exponentialRampToValueAtTime(0.001, now + totalDuration);

    motorOsc.connect(motorFilter);
    motorFilter.connect(motorGain);
    motorGain.connect(ctx.destination);
    motorOsc.start(now);
    motorOsc.stop(now + totalDuration + 0.05);

    // Paper feed micro-ticks + final cutter snip
    const tickTimes = [0.15, 0.35, 0.55, 0.85, 1.05, 1.25, 1.55, 1.75];
    tickTimes.forEach((t) => {
      const tickOsc = ctx.createOscillator();
      const tickGain = ctx.createGain();
      tickOsc.type = 'triangle';
      tickOsc.frequency.setValueAtTime(920, now + t);
      tickOsc.frequency.exponentialRampToValueAtTime(310, now + t + 0.02);
      tickGain.gain.setValueAtTime(0.03, now + t);
      tickGain.gain.exponentialRampToValueAtTime(0.001, now + t + 0.025);
      tickOsc.connect(tickGain);
      tickGain.connect(ctx.destination);
      tickOsc.start(now + t);
      tickOsc.stop(now + t + 0.03);
    });

    // Crisp cutter snip at the end
    const snipTime = now + 2.02;
    const snipBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
    const ch = snipBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.012));
    }
    const snipSrc = ctx.createBufferSource();
    snipSrc.buffer = snipBuf;
    const snipFilter = ctx.createBiquadFilter();
    snipFilter.type = 'highpass';
    snipFilter.frequency.setValueAtTime(1800, snipTime);
    const snipGain = ctx.createGain();
    snipGain.gain.setValueAtTime(0.22, snipTime);
    snipGain.gain.exponentialRampToValueAtTime(0.001, snipTime + 0.05);
    snipSrc.connect(snipFilter);
    snipFilter.connect(snipGain);
    snipGain.connect(ctx.destination);
    snipSrc.start(snipTime);
  }
}

export const soundEngine = new StudioSoundEngine();
