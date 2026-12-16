import type { SoundId } from "./config/registry";
import { AudioManager } from "./core/AudioManager";

export const playSound = (soundId: SoundId) => {
  void AudioManager.getInstance().play(soundId);
};

/** The choice itself, before any order the player may go on to send. */
export const withSelectSound = (choose: () => void) => () => {
  playSound("ui.select");
  choose();
};

export const playOnApplied =
  (soundId: SoundId) =>
  <T>(transaction: T | null): T | null => {
    if (transaction !== null) playSound(soundId);
    return transaction;
  };
