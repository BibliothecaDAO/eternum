type Filter = { b: readonly [number, number, number]; a: readonly [number, number] };

const EAR: readonly Filter[] = [
  { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] },
  { b: [1, -2, 1], a: [-1.99004745483398, 0.99007225036621] },
];
const HEARD_AT_ONCE_SECONDS = 0.4;

const measured = new WeakMap<AudioBuffer, number>();

const asHeard = (samples: Float32Array): Float32Array =>
  EAR.reduce((input, { b, a }) => {
    const output = new Float32Array(input.length);
    let [x1, x2, y1, y2] = [0, 0, 0, 0];
    for (let index = 0; index < input.length; index += 1) {
      const x = input[index];
      const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
      [x2, x1, y2, y1] = [x1, x, y1, y];
      output[index] = y;
    }
    return output;
  }, samples);

const loudestMoment = (buffer: AudioBuffer): number => {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) =>
    asHeard(buffer.getChannelData(channel)),
  );
  const span = Math.round(buffer.sampleRate * HEARD_AT_ONCE_SECONDS);
  const energyAt = (index: number) => channels.reduce((sum, samples) => sum + samples[index] ** 2, 0);
  let energy = 0;
  let loudest = 0;
  for (let index = 0; index < buffer.length; index += 1) {
    energy += energyAt(index) - (index >= span ? energyAt(index - span) : 0);
    loudest = Math.max(loudest, energy);
  }
  return Math.sqrt(loudest);
};

export const loudnessOf = (buffer: AudioBuffer): number => {
  const loudness = measured.get(buffer) ?? loudestMoment(buffer);
  measured.set(buffer, loudness);
  return loudness;
};
