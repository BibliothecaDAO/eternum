import { words } from "@/ui/design-system/kit/words";
import { useInstall } from "@/pwa/install-state";
import { HudButton, HudSetting } from "@/ui/design-system/kit/hud-elements";
import { isCoarsePointer } from "@/utils/pointer";
import { KeyboardShortcutsSetting } from "./keyboard-shortcuts";
import { SettingsSection } from "./settings-section";

/**
 * Settings' App section: Install until the app is installed (the browser's prompt, else the shell's steps sheet), and
 * the keys where a keyboard is the way in, not on a touch-first device where no key does anything. With neither, no
 * section.
 */
export const AppSettings = ({ onShowKeys }: { onShowKeys: () => void }) => {
  const { offered, install } = useInstall();
  const keys = !isCoarsePointer();
  if (!offered && !keys) return null;
  return (
    <SettingsSection title={words.settings.app}>
      {offered && (
        <HudSetting name={words.appState.install}>
          <HudButton kind="secondary" size="sm" icon="download" onClick={() => install()}>
            {words.appState.install}
          </HudButton>
        </HudSetting>
      )}
      {keys && <KeyboardShortcutsSetting onShow={onShowKeys} />}
    </SettingsSection>
  );
};
