const DUSK_GAIN = 1.51;

const SWELLS = [
  [0.1, 233.08, 0.044, -0.16],
  [0.32, 349.23, 0.061, 0.2],
  [0.52, 466.16, 0.071, -0.25],
  [0.65, 523.25, 0.049, 0.28],
  [0.83, 698.46, 0.049, 0],
] as const;

export const createOpeningSound = (context: AudioContext, output: GainNode) => {
  const room = openingRoom(context, output);
  const levels = new Set<AudioParam>();
  let next = 0;

  const tone = (hz: number, peak: number, attack: number, tail: number, delay: number, pan: number) => {
    const source = context.createOscillator();
    const envelope = context.createGain();
    const position = context.createStereoPanner();
    position.pan.value = pan;
    source.frequency.value = hz;
    const start = context.currentTime + delay;
    const crest = start + attack;
    const level = envelope.gain;
    level.setValueAtTime(0, start);
    level.linearRampToValueAtTime(peak * 0.13, start + attack * 0.24);
    level.linearRampToValueAtTime(peak * 0.84, start + attack * 0.73);
    level.linearRampToValueAtTime(peak, crest);
    level.exponentialRampToValueAtTime(peak * 0.17, crest + tail * 0.5);
    level.exponentialRampToValueAtTime(0.00001, crest + tail);
    source.connect(envelope);
    envelope.connect(position);
    position.connect(room);
    levels.add(level);
    source.onended = () => {
      levels.delete(level);
      source.disconnect();
      envelope.disconnect();
      position.disconnect();
    };
    source.start(start);
    source.stop(crest + tail);
  };

  const rise = (share: number) => {
    const before = next;
    while (SWELLS[next]?.[0] <= share) next++;
    if (next === before) return;
    const [, hz, peak, pan] = SWELLS[next - 1];
    tone(hz, peak, 1.7, 2, 0, pan);
    tone(hz * 2, peak * 0.12, 1.25, 1.7, 0, pan);
  };

  const release = () => {
    const now = context.currentTime;
    for (const level of levels) {
      const current = level.value;
      level.cancelScheduledValues(now);
      level.setValueAtTime(current, now);
      level.linearRampToValueAtTime(0, now + 0.65);
    }
  };

  const chime = () => {
    tone(233.08, 0.072 * DUSK_GAIN, 0.25, 2.55, 0, -0.12);
    tone(349.23, 0.132 * DUSK_GAIN, 0.21, 2.65, 0.015, 0);
    tone(554.37, 0.081 * DUSK_GAIN, 0.23, 2.4, 0.02, 0.16);
    tone(932.33, 0.059 * DUSK_GAIN, 0.14, 2.2, 0.06, -0.13);
    tone(698.46, 0.019 * DUSK_GAIN, 0.12, 1.7, 0.08, 0.19);
  };

  return { rise, release, chime };
};

const openingRoom = (context: AudioContext, output: GainNode) => {
  const room = context.createGain();
  room.connect(output);
  for (const [seconds, gain, pan] of [
    [0.13, 0.14, -0.6],
    [0.21, 0.12, 0.6],
    [0.36, 0.075, -0.3],
    [0.54, 0.045, 0.3],
  ]) {
    const echo = context.createDelay();
    const level = context.createGain();
    const position = context.createStereoPanner();
    echo.delayTime.value = seconds;
    level.gain.value = gain;
    position.pan.value = pan;
    room.connect(echo);
    echo.connect(level);
    level.connect(position);
    position.connect(output);
  }
  return room;
};
