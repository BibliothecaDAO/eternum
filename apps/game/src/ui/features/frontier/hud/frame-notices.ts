import { useEffect, useState } from "react";

import { usePlayRouteReadinessStore } from "@/game-entry/play-route-readiness-store";
import { useFramePart } from "@/hooks/use-frame-part";
import { useAlertsAttention } from "@/pwa/alerts-attention";
import type { PlayScene } from "@/play/navigation/play-route";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { pageNavigation, type UnaskedReopen, unaskedReopen } from "@/utils/page-navigation";

export const REOPENED_NOTICE_MS = 5_000;

const REOPENED_LINES: Record<UnaskedReopen, string> = words.reopened;

let told = false;

export const FrameNotices = () => {
  const undrawn = usePlayRouteReadinessStore((state) => state.sceneFailure?.scene ?? null);
  const reopened = useReopenedCause();
  const retryAlerts = useAlertsAttention((state) => state.retry);
  useFramePart(
    "notice",
    undrawn || reopened || retryAlerts
      ? {
          build: ({ look, width }) =>
            column(
              [
                undrawn && sceneNotDrawn(undrawn, look),
                retryAlerts && alertsStillOn(retryAlerts, look),
                reopened && openedAgain(reopened, look),
              ],
              { width, gap: 6 },
            ),
        }
      : null,
  );
  return null;
};

const useReopenedCause = (): UnaskedReopen | null => {
  const [cause, setCause] = useState(() => (told ? null : unaskedReopen()));
  useEffect(() => {
    if (!cause) return;
    const goes = setTimeout(() => setCause(null), REOPENED_NOTICE_MS);
    return () => {
      clearTimeout(goes);
      told = true;
    };
  }, [cause]);
  return cause;
};

export const notDrawnLine = (scene: PlayScene): string =>
  scene === "map" ? words.doorway.mapNotDrawn : words.doorway.realmNotDrawn;

const sceneNotDrawn = (scene: PlayScene, look: HudLook): UiBox => {
  const { notice, button } = kitOf(look);
  return notice({
    tint: "bad",
    line: notDrawnLine(scene),
    action: button(words.tryAgain, () => pageNavigation.reload(), { size: "small" }),
    urgent: true,
  });
};

const alertsStillOn = (retry: () => void, look: HudLook): UiBox => {
  const { notice, button } = kitOf(look);
  return notice({
    tint: "bad",
    line: words.notificationAttention,
    action: button(words.retry, retry, { size: "small" }),
    urgent: true,
  });
};

const openedAgain = (cause: UnaskedReopen, look: HudLook): UiBox =>
  kitOf(look).notice({ face: "boxed", tint: "muted", iconUrl: iconUrl("refresh"), line: REOPENED_LINES[cause] });
