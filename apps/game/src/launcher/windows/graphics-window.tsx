import { useState } from "react";

import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import {
  GRAPHICS_QUALITIES,
  type GraphicsDevice,
  type GraphicsPreferences,
  readGraphicsPreferences,
  writeGraphicsPreferences,
} from "@/three/graphics-preferences";
import { settledGraphics } from "@/three/render-profile";
import { button, switchNode, tabs } from "@/three/ui/ui-kit";
import { row } from "@/three/ui/ui-node";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { canPlayHaptics } from "@/ui/motion/motion-settings";
import { pageNavigation } from "@/utils/page-navigation";

import { settingRow } from "./setting-row";
import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const NO_RENDERER_YET: GraphicsDevice = {
  look: BACKEND_LOOKS.webgpu,
  compilesShadersSynchronously: false,
  isPhone: false,
};

export const GraphicsWindow = ({ onClose }: { onClose: () => void }) => {
  const { preferences, isWaiting, change } = useGraphicsChoice();
  const { reducedMotion, setReducedMotion, haptics, setHaptics } = useWorldAppearanceStore();
  useSmallWindow(
    smallWindow({
      title: words.settings.graphics,
      close: onClose,
      body: (_width, _height, phone) => [
        settingRow({ lead: "eye", title: words.settings.quality }),
        row([
          tabs({
            label: words.settings.quality,
            face: "under",
            phone,
            choices: GRAPHICS_QUALITIES.map((key) => ({ key, label: words.settings.qualities[key] })),
            chosen: preferences.quality,
            choose: (quality) => change({ quality }),
          }),
        ]),
        switchRow("moon", words.settings.shadows, preferences.shadows, (shadows) => change({ shadows })),
        switchRow("waves", words.settings.reducedMotion, reducedMotion, setReducedMotion),
        canPlayHaptics() && switchRow("activity", words.settings.haptics, haptics, setHaptics),
        isWaiting &&
          settingRow({
            lead: "refresh",
            title: words.settings.appliesAfterReload,
            controls: [
              button(words.settings.reload, () => pageNavigation.reload(), { kind: "primary", size: "small" }),
            ],
          }),
      ],
    }),
  );
  return null;
};

const useGraphicsChoice = () => {
  const graphics = settledGraphics();
  const [opened] = useState(() => readGraphicsPreferences(localStorage, graphics?.device ?? NO_RENDERER_YET));
  const [preferences, setPreferences] = useState(opened);
  const applied = graphics?.preferences ?? opened;
  return {
    preferences,
    isWaiting: preferences.quality !== applied.quality || preferences.shadows !== applied.shadows,
    change: (changed: Partial<GraphicsPreferences>) => {
      const next = { ...preferences, ...changed };
      writeGraphicsPreferences(localStorage, next);
      setPreferences(next);
    },
  };
};

const switchRow = (lead: IconMeaning, label: string, on: boolean, change: (on: boolean) => void) =>
  settingRow({ lead, title: label, controls: [switchNode({ label, on, change })] });
