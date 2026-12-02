import "./offline-notice.css";

import { useConnectionStore } from "@/hooks/store/use-connection-store";
import { Icon } from "@/ui/design-system/icon";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { OFFLINE_BANNER, SETTINGS_WORDS } from "@/ui/design-system/kit/words";
import { triggerConnectionForceReconnect } from "@/ui/features/world/components/network-status-retry";
import { pageNavigation } from "@/utils/page-navigation";

type OfflineState = "reconnecting" | "lost" | "outdated";

const OFFLINE_LINES: Record<OfflineState, string> = {
  reconnecting: OFFLINE_BANNER.reconnecting,
  lost: OFFLINE_BANNER.connectionLost,
  outdated: OFFLINE_BANNER.newVersion,
};

export const OfflineBanner = ({ state, onAct }: { state: OfflineState; onAct: () => unknown }) => (
  <div className="offline-pill" data-offline-banner="" data-state={state} role="alert">
    <span className="offline-pill__dot" aria-hidden="true" />
    <Icon name="network-off" size={18} className="offline-pill__icon" />
    <span className="offline-pill__line">{OFFLINE_LINES[state]}</span>
    {state !== "reconnecting" && (
      <HudButton kind="secondary" size="sm" icon="refresh" onClick={onAct}>
        {state === "outdated" ? SETTINGS_WORDS.reload : OFFLINE_BANNER.retry}
      </HudButton>
    )}
  </div>
);

export const OfflineNotice = () => {
  const globalStatus = useConnectionStore((state) => state.globalStatus);
  if (globalStatus === "connected") return null;
  if (globalStatus === "outdated")
    return <OfflineBanner state="outdated" onAct={() => pageNavigation.reload("new-version")} />;
  return (
    <OfflineBanner
      state={globalStatus === "reconnecting" ? "reconnecting" : "lost"}
      onAct={() => void triggerConnectionForceReconnect()}
    />
  );
};
