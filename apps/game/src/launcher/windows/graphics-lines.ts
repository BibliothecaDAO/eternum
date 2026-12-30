import { useMemo, useState, useSyncExternalStore } from "react";

import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import {
  GRAPHICS_QUALITIES,
  type GraphicsDevice,
  type GraphicsPreferences,
  readGraphicsPreferences,
  writeGraphicsPreferences,
} from "@/three/graphics-preferences";
import { settledGraphics, subscribeGraphics } from "@/three/render-profile";
import { button, paneLine, switchNode, tabs } from "@/three/ui/ui-kit";
import { row, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { canPlayHaptics } from "@/ui/motion/motion-settings";
import { pageNavigation } from "@/utils/page-navigation";

const QUALITY_WIDTH = { phone: 185, computer: 250 } as const;
const NO_RENDERER_YET: GraphicsDevice = {
  look: BACKEND_LOOKS.webgpu,
  compilesShadersSynchronously: false,
  isPhone: false,
};

export const useGraphicsLines = (): ((phone: boolean) => UiChildren) => {
  const { preferences, isWaiting, change } = useGraphicsChoice();
  const { reducedMotion, setReducedMotion, haptics, setHaptics } = useWorldAppearanceStore();
  const { settings } = words;
  return (phone) => [
    paneLine({
      lead: iconUrl("eye"),
      title: settings.quality,
      end: [
        row(
          [
            tabs({
              label: settings.quality,
              phone,
              choices: GRAPHICS_QUALITIES.map((key) => ({ key, label: settings.qualities[key] })),
              chosen: preferences.quality,
              choose: (quality) => change({ quality }),
            }),
          ],
          { width: QUALITY_WIDTH[phone ? "phone" : "computer"] },
        ),
      ],
    }),
    switchLine("moon", settings.shadows, preferences.shadows, (shadows) => change({ shadows })),
    switchLine("waves", settings.reducedMotion, reducedMotion, setReducedMotion, settings.reducedMotionLine),
    canPlayHaptics() && switchLine("activity", settings.haptics, haptics, setHaptics),
    isWaiting &&
      paneLine({
        lead: iconUrl("refresh"),
        title: settings.appliesAfterReload,
        end: [button(settings.reload, () => pageNavigation.reload(), { kind: "send", size: "small" })],
      }),
  ];
};

const useGraphicsChoice = () => {
  const graphics = useSyncExternalStore(subscribeGraphics, settledGraphics);
  const device = graphics?.device ?? NO_RENDERER_YET;
  const opened = useMemo(() => readGraphicsPreferences(localStorage, device), [device]);
  const [chosen, setChosen] = useState<GraphicsPreferences>();
  const preferences = chosen ?? opened;
  const applied = graphics?.preferences ?? opened;
  return {
    preferences,
    isWaiting: preferences.quality !== applied.quality || preferences.shadows !== applied.shadows,
    change: (changed: Partial<GraphicsPreferences>) => {
      const next = { ...preferences, ...changed };
      writeGraphicsPreferences(localStorage, next);
      setChosen(next);
    },
  };
};

const switchLine = (
  lead: IconMeaning,
  label: string,
  on: boolean,
  change: (on: boolean) => void,
  detail?: string,
): UiBox => paneLine({ lead: iconUrl(lead), title: label, detail, end: [switchNode({ label, on, change })] });
