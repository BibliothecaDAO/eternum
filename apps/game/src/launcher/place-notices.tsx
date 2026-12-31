import { useCallback, useEffect } from "react";

import { useOnline } from "@/hooks/use-online";
import { alertsStillOn, useAlertsAttention } from "@/pwa/alerts-attention";
import { appQueryClient } from "@/runtime/query-client";
import type { PlaceScreen } from "@/three/launcher/place";
import { appLook, notice } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { clearOfHall } from "./hall/hall-place";
import { underHead } from "./place-frame";
import { useStandingPlace } from "./standing";
import { usePlaceNotice } from "./use-place-view";

const NOTICE = { width: 340, gap: 6 };

const LOST_ICON = courtIcon("network-off");
let keptIcon: HTMLImageElement | null = null;

const keepLostIcon = () => {
  keptIcon ??= Object.assign(new Image(), { src: LOST_ICON });
};

export const PlaceNotices = () => {
  const online = useOnline();
  useEffect(keepLostIcon, []);
  const place = useStandingPlace(({ standing }) => standing?.name ?? null);
  const retryAlerts = useAlertsAttention(({ retry }) => retry);
  if (place === null || (online && !retryAlerts)) return null;
  return <NoticesOver offline={!online} retryAlerts={retryAlerts} inHall={place === "hall"} />;
};

interface Told {
  offline: boolean;
  retryAlerts: (() => void) | null;
  inHall: boolean;
}

const NoticesOver = ({ offline, retryAlerts, inHall }: Told) => {
  usePlaceNotice(
    useCallback((screen) => noticesOver(screen, { offline, retryAlerts, inHall }), [offline, retryAlerts, inHall]),
  );
  useEffect(() => {
    if (offline) return readAgainOnceBack;
  }, [offline]);
  return null;
};

const readAgainOnceBack = () => {
  if (navigator.onLine) void appQueryClient.refetchQueries({ type: "active" });
};

const noticesOver = ({ width, height, phone }: PlaceScreen, { offline, retryAlerts, inHall }: Told): UiBox => {
  const { side, top } = inHall ? clearOfHall(phone) : underHead(phone);
  const across = phone ? width - side * 2 : NOTICE.width;
  return column(
    [
      offline && { ...reconnecting(), width: across },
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
