export const playOpeningSound = (context: AudioContext, output: GainNode): void => {
  const start = context.currentTime;
  const reveal = start + 0.32;
  const shimmer = (from: number, to: number, peak: number, tail: number) => {
    const tone = context.createOscillator();
    const level = context.createGain();
    const onset = from === to ? reveal : start;
    const crest = from === to ? reveal + 0.015 : reveal;
    tone.frequency.setValueAtTime(from, onset);
    tone.frequency.exponentialRampToValueAtTime(to, crest);
    level.gain.setValueAtTime(0, onset);
    level.gain.linearRampToValueAtTime(peak, crest);
    level.gain.exponentialRampToValueAtTime(0.0001, crest + tail);
    tone.connect(level);
    level.connect(output);
    tone.start(onset);
    tone.stop(crest + tail);
  };
  shimmer(180, 330, 0.18, 0.8);
  shimmer(370, 660, 0.08, 0.5);
  shimmer(660, 660, 0.2, 1.8);
  shimmer(1324, 1324, 0.06, 1.2);
  shimmer(2050, 2050, 0.025, 0.6);
};
