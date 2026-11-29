// Bridgewright audio — tiny WebAudio sound bank, no audio files.
// One clear job: synthesize every game sound from oscillators and noise.

export function makeSoundBank() {
  let audioCtx = null;
  let muted = false;

  function context() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function tone(freq, duration, type, volume, slideTo) {
    if (muted) return;
    const ctx = context();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + duration);
    gain.gain.setValueAtTime(volume || 0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  function noiseBurst(duration, volume, lowFreq) {
    if (muted) return;
    const ctx = context();
    if (!ctx) return;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowFreq || 800;
    const gain = ctx.createGain();
    gain.gain.value = volume || 0.2;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  }

  return {
    click() { tone(660, 0.06, 'square', 0.05); },
    place() { tone(320, 0.09, 'triangle', 0.14, 520); },
    thud() { noiseBurst(0.18, 0.25, 300); tone(90, 0.16, 'sine', 0.2, 50); },
    snap() { noiseBurst(0.12, 0.3, 2400); tone(180, 0.1, 'sawtooth', 0.1, 60); },
    creak() { tone(140, 0.35, 'sawtooth', 0.05, 90); },
    win() {
      tone(523, 0.14, 'triangle', 0.14);
      setTimeout(() => tone(659, 0.14, 'triangle', 0.14), 120);
      setTimeout(() => tone(784, 0.28, 'triangle', 0.16), 240);
    },
    lose() { tone(220, 0.5, 'sawtooth', 0.12, 55); noiseBurst(0.4, 0.2, 500); },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() { return muted; },
  };
}
