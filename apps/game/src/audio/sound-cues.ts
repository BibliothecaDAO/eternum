import type { SoundId } from "./config/registry";
import { AudioManager } from "./core/AudioManager";

export const playSound = (soundId: SoundId) => {
  void AudioManager.getInstance().play(soundId);
};

export const playOnApplied =
  (soundId: SoundId) =>
  <T>(transaction: T | null): T | null => {
    if (transaction !== null) playSound(soundId);
    return transaction;
  };
