import type { SoundId } from "./config/registry";
import { playSound } from "./sound-cues";

export type LauncherSound = Extract<
  SoundId,
  | "ui.point"
  | "ui.click"
  | "ui.tab"
  | "ui.toggle_on"
  | "ui.toggle_off"
  | "ui.play_press"
  | "ui.modal_open"
  | "ui.modal_close"
>;

export const playLauncherSound = (sound: LauncherSound): void => playSound(sound, { asLoudAs: "ui.point" });
