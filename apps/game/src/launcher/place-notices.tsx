import { useCallback, useEffect } from "react";

import { useOnline } from "@/hooks/use-online";
import { alertsStillOn, useAlertsAttention } from "@/pwa/alerts-attention";
import { appQueryClient } from "@/runtime/query-client";
import type { PlaceScreen } from "@/three/launcher/place";
import { appLook, notice } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { underHead } from "./place-frame";
import { useStandingPlace } from "./standing";
import { usePlaceNotice } from "./use-place-view";

const NOTICE = { width: 340, height: 56, gap: 6 };

const LOST_ICON = iconUrl("network-off");
let keptIcon: HTMLImageElement | null = null;

const keepLostIcon = () => {
  keptIcon ??= Object.assign(new Image(), { src: LOST_ICON });
};

export const PlaceNotices = () => {
  const online = useOnline();
  useEffect(keepLostIcon, []);
  const stands = useStandingPlace(({ standing }) => standing !== null);
  const retryAlerts = useAlertsAttention(({ retry }) => retry);
  return stands && (!online || retryAlerts) ? <NoticesUnderHead offline={!online} retryAlerts={retryAlerts} /> : null;
};

interface Told {
  offline: boolean;
  retryAlerts: (() => void) | null;
}

const NoticesUnderHead = ({ offline, retryAlerts }: Told) => {
  usePlaceNotice(useCallback((screen) => noticesUnderHead(screen, { offline, retryAlerts }), [offline, retryAlerts]));
  useEffect(() => {
    if (offline) return readAgainOnceBack;
  }, [offline]);
  return null;
};

const readAgainOnceBack = () => {
  if (navigator.onLine) void appQueryClient.refetchQueries({ type: "active" });
};

const noticesUnderHead = ({ width, height, phone }: PlaceScreen, { offline, retryAlerts }: Told): UiBox => {
  const { side, top } = underHead(phone);
  const across = phone ? width - side * 2 : NOTICE.width;
  return column(
    [
      offline && { ...reconnecting(), width: across, height: NOTICE.height, align: "center" },
      retryAlerts && { ...alertsStillOn(retryAlerts, appLook()), width: across },
    ],
    {
      width,
      height,
      align: "start",
      gap: NOTICE.gap,
      pad: [top, side, 0, side],
    },
  );
};

const reconnecting = (): UiBox =>
  notice({ face: "boxed", tint: "gold", dense: true, iconUrl: LOST_ICON, title: words.offlineBanner.reconnecting });
