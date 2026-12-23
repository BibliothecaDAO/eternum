import { useCallback, useEffect } from "react";

import { useOnline } from "@/hooks/use-online";
import { appQueryClient } from "@/runtime/query-client";
import type { PlaceScreen } from "@/three/launcher/place";
import { notice } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { underHomeHead } from "./home/home-screen";
import { EDGE, HEAD_HEIGHT } from "./place-frame";
import { type PlaceName, useStandingPlace } from "./standing";
import { usePlaceNotice } from "./use-place-view";

const NOTICE = { width: 340, height: 56 };
const PLACE_GAP = 8;

const LOST_ICON = iconUrl("network-off");
let keptIcon: HTMLImageElement | null = null;

const keepLostIcon = () => {
  keptIcon ??= Object.assign(new Image(), { src: LOST_ICON });
};

export const ConnectionNotice = () => {
  const online = useOnline();
  useEffect(keepLostIcon, []);
  const place = useStandingPlace(({ standing }) => standing?.name ?? null);
  return !online && place ? <Reconnecting place={place} /> : null;
};

const Reconnecting = ({ place }: { place: PlaceName }) => {
  usePlaceNotice(useCallback((screen: PlaceScreen) => noticeUnderHead(place === "home", screen), [place]));
  useEffect(() => {
    return readAgainOnceBack;
  }, []);
  return null;
};

const readAgainOnceBack = () => {
  if (navigator.onLine) void appQueryClient.refetchQueries({ type: "active" });
};

const underPlaceHead = (phone: boolean): { side: number; top: number } => {
  const side = EDGE[phone ? "phone" : "desktop"];
  return { side, top: side + HEAD_HEIGHT + PLACE_GAP };
};

const noticeUnderHead = (isHome: boolean, { width, height, phone }: PlaceScreen): UiBox => {
  const { side, top } = isHome ? underHomeHead(phone) : underPlaceHead(phone);
  return column(
    [{ ...reconnecting(), width: phone ? width - side * 2 : NOTICE.width, height: NOTICE.height, align: "center" }],
    {
      width,
      height,
      align: "start",
      pad: [top, side, 0, side],
    },
  );
};

const reconnecting = (): UiBox =>
  notice({ tint: "gold", dense: true, iconUrl: LOST_ICON, title: words.offlineBanner.reconnecting });
