import { useEffect } from "react";

import { useOnline } from "@/hooks/use-online";
import { appQueryClient } from "@/runtime/query-client";
import type { PlaceScreen } from "@/three/launcher/place";
import { notice } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { underHead } from "./place-frame";
import { useStandingPlace } from "./standing";
import { usePlaceNotice } from "./use-place-view";

const NOTICE = { width: 340, height: 56 };

const LOST_ICON = iconUrl("network-off");
let keptIcon: HTMLImageElement | null = null;

const keepLostIcon = () => {
  keptIcon ??= Object.assign(new Image(), { src: LOST_ICON });
};

export const ConnectionNotice = () => {
  const online = useOnline();
  useEffect(keepLostIcon, []);
  const stands = useStandingPlace(({ standing }) => standing !== null);
  return !online && stands ? <Reconnecting /> : null;
};

const Reconnecting = () => {
  usePlaceNotice(noticeUnderHead);
  useEffect(() => {
    return readAgainOnceBack;
  }, []);
  return null;
};

const readAgainOnceBack = () => {
  if (navigator.onLine) void appQueryClient.refetchQueries({ type: "active" });
};

const noticeUnderHead = ({ width, height, phone }: PlaceScreen): UiBox => {
  const { side, top } = underHead(phone);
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
  notice({ face: "boxed", tint: "gold", dense: true, iconUrl: LOST_ICON, title: words.offlineBanner.reconnecting });
