import { useEffect } from "react";

import type { SoundId } from "@/audio/config/registry";
import { playSound } from "@/audio/sound-cues";
import { forwardLayers } from "@/three/game-ui/game-layers";
import type { UiVoice } from "@/three/ui/ui-node";

export const soundPress = (voice: UiVoice): void => forwardLayers.read().sounds.onVoice?.(voice);

export const useSheetSounds = (openSound: SoundId = "ui.modal_open"): void =>
  useEffect(() => {
    const { onWindow = (opens: boolean) => playSound(opens ? openSound : "ui.modal_close") } =
      forwardLayers.read().sounds;
    onWindow(true);
    return () => onWindow(false);
  }, [openSound]);
