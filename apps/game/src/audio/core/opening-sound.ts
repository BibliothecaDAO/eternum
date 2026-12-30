export const playOpeningSound = (context: AudioContext, output: GainNode): void => {
  const ring = (hz: number, delay: number, peak: number, tail: number) => {
    const tone = context.createOscillator();
    const level = context.createGain();
    const start = context.currentTime + delay;
    tone.frequency.setValueAtTime(hz, start);
    level.gain.setValueAtTime(0, start);
    level.gain.linearRampToValueAtTime(peak, start + 0.09);
    level.gain.exponentialRampToValueAtTime(peak * 0.2, start + tail * 0.45);
    level.gain.exponentialRampToValueAtTime(0.0001, start + tail);
    tone.connect(level);
    level.connect(output);
    tone.start(start);
    tone.stop(start + tail);
  };
  ring(196, 0.08, 0.09, 1.8);
  ring(392, 0.08, 0.15, 2.4);
  ring(588, 0.28, 0.09, 2);
};

export const startSwell = (context: AudioContext, output: GainNode) => {
  const air = context.createBufferSource();
  const buffer = context.createBuffer(2, context.sampleRate * 2, context.sampleRate);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  air.buffer = buffer;
  air.loop = true;
  const wind = context.createBiquadFilter();
  wind.type = "bandpass";
  wind.frequency.value = 380;
  wind.Q.value = 1.2;
  const soften = context.createBiquadFilter();
  soften.frequency.value = 1100;
  soften.Q.value = -6;
  const level = context.createGain();
  level.gain.value = 0;
  air.connect(wind);
  wind.connect(soften);
  soften.connect(level);
  level.connect(output);
  air.start();
  let lastShare: number | undefined;
  return (share: number | null) => {
    if (share === lastShare) return;
    const now = context.currentTime;
    const current = level.gain.value;
    level.gain.cancelScheduledValues(now);
    level.gain.setValueAtTime(current, now);
    if (share === null) {
      level.gain.linearRampToValueAtTime(0, now + 0.65);
      air.stop(now + 0.65);
      return;
    }
    lastShare = share;
    wind.frequency.setTargetAtTime(380 + 420 * share, now, 0.45);
    const crest = 0.25 + 0.95 * share ** 2;
    level.gain.linearRampToValueAtTime(crest, now + 0.45);
    level.gain.setValueAtTime(crest, now + 0.8);
    level.gain.exponentialRampToValueAtTime(0.0001, now + 3);
  };
};
