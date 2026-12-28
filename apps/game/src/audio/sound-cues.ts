import type { SoundId } from "./config/registry";
import { AudioManager } from "./core/AudioManager";
import type { AudioPlayOptions } from "./types";

const canSound = (audio: AudioManager): boolean => audio.isInitialized() || navigator.userActivation?.hasBeenActive;

export const playSound = (soundId: SoundId, options?: AudioPlayOptions) => {
  const audio = AudioManager.getInstance();
  if (canSound(audio)) void audio.initialize().then(() => audio.play(soundId, options));
};

export const playOnApplied =
  (soundId: SoundId) =>
  <T>(transaction: T | null): T | null => {
    if (transaction !== null) playSound(soundId);
    return transaction;
  };
