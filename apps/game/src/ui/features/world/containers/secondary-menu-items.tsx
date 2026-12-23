import { useState } from "react";

import { MatchSettingsWindow } from "@/launcher/windows/match-settings-window";
import { HudIconButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

export const SecondaryMenuItems = () => {
  const [open, setOpen] = useState(false);
  return (
    <div className="pointer-events-auto flex h-9 max-lg:h-11 items-center gap-1">
      <HudIconButton
        icon="settings"
        label={words.settingsWord}
        aria-expanded={open}
        onClick={() => setOpen((shown) => !shown)}
      />
      {open && <MatchSettingsWindow onClose={() => setOpen(false)} />}
    </div>
  );
};
