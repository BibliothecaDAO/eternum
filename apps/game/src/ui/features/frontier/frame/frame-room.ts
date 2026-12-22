import { HUD_FOOT_MARK } from "@/three/utils/labels/hud-clearance";
import { useEffect, useState } from "react";

export const FRAME_BAR_MARK = { "data-frame-bar": "" };
export const FRAME_FLOAT_MARK = { "data-frame-float": "" };

interface FrameRoom {
  bar: number;
  float: number;
  foot: number;
}

const measured = (): FrameRoom => {
  const sizeOf = (mark: Readonly<Record<string, string>>) =>
    document.querySelector(`[data-game-layer="frame"] [${Object.keys(mark)[0]}]`)?.getBoundingClientRect();
  return {
    bar: Math.round(sizeOf(FRAME_BAR_MARK)?.height ?? 0),
    float: Math.round(sizeOf(FRAME_FLOAT_MARK)?.width ?? 0),
    foot: Math.round(sizeOf(HUD_FOOT_MARK)?.height ?? 0),
  };
};

const useFollowed = <T>(read: () => T, same: (one: T, other: T) => boolean): T => {
  const [value, setValue] = useState(read);
  useEffect(() => {
    const update = () =>
      setValue((held) => {
        const next = read();
        return same(held, next) ? held : next;
      });
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
    return () => observer.disconnect();
  }, [read, same]);
  return value;
};

const sameRoom = (one: FrameRoom, other: FrameRoom) =>
  one.bar === other.bar && one.float === other.float && one.foot === other.foot;
const webPanelStands = () => document.querySelector("[data-kit-sheet], [data-page]") !== null;

export const useFrameRoom = (): FrameRoom => useFollowed(measured, sameRoom);

export const useCoveredByWeb = (): boolean => useFollowed(webPanelStands, Object.is);
