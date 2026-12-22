import { BACKEND_LOOKS } from "@/three/backend-looks";
import { pageNavigation } from "@/utils/page-navigation";
import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import {
  GRAPHICS_QUALITIES,
  readGraphicsPreferences,
  writeGraphicsPreferences,
  type GraphicsDevice,
  type GraphicsPreferences,
} from "@/three/graphics-preferences";
import { settledGraphics } from "@/three/render-profile";
import { HudButton, HudSetting, HudSwitch, HudTabs } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { canPlayHaptics } from "@/ui/motion/motion-settings";
import { useState } from "react";

const NO_RENDERER_YET: GraphicsDevice = {
  look: BACKEND_LOOKS.webgpu,
  compilesShadersSynchronously: false,
  isPhone: false,
};

export function VideoSettings() {
  const graphics = settledGraphics();
  const [opened] = useState(() => readGraphicsPreferences(localStorage, graphics?.device ?? NO_RENDERER_YET));
  const [preferences, setPreferences] = useState(opened);
  const applied = graphics?.preferences ?? opened;
  const { reducedMotion, setReducedMotion, haptics, setHaptics } = useWorldAppearanceStore();
  const changeGraphics = (change: Partial<GraphicsPreferences>) => {
    const next = { ...preferences, ...change };
    writeGraphicsPreferences(localStorage, next);
    setPreferences(next);
  };
  const waiting = preferences.quality !== applied.quality || preferences.shadows !== applied.shadows;
  return (
    <>
      <div className="ui-settings__choices">
        <HudSetting name={words.settings.quality}>
          <HudTabs
            size="sm"
            tabs={GRAPHICS_QUALITIES.map((level) => ({ key: level, label: words.settings.qualities[level] }))}
            value={preferences.quality}
            onChange={(quality) => changeGraphics({ quality })}
          />
        </HudSetting>
      </div>
      {waiting && (
        <div className="ui-settings__reload">
          <HudSetting name={words.settings.appliesAfterReload}>
            <HudButton kind="secondary" size="sm" onClick={() => pageNavigation.reload()}>
              {words.settings.reload}
            </HudButton>
          </HudSetting>
        </div>
      )}
      <HudSetting name={words.settings.shadows}>
        <HudSwitch
          on={preferences.shadows}
          label={words.settings.shadows}
          onChange={(shadows) => changeGraphics({ shadows })}
        />
      </HudSetting>
      <HudSetting name={words.settings.reducedMotion}>
        <HudSwitch on={reducedMotion} label={words.settings.reducedMotion} onChange={setReducedMotion} />
      </HudSetting>
      {canPlayHaptics() && (
        <HudSetting name={words.settings.haptics}>
          <HudSwitch on={haptics} label={words.settings.haptics} onChange={setHaptics} />
        </HudSetting>
      )}
    </>
  );
}
