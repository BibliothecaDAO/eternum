import { create } from "zustand";

import { HUD_FOOT_MARK } from "@/three/utils/labels/hud-clearance";

export const FRAME_BAR_MARK = { "data-frame-bar": "" };

interface FrameRoom {
  bar: number;
  foot: number;
}

const useFrameRoomStore = create<FrameRoom>(() => ({ bar: 0, foot: 0 }));

export const useFrameRoom = (): FrameRoom => useFrameRoomStore();

export const onFrameRoomChanged = (changed: () => void): (() => void) => useFrameRoomStore.subscribe(changed);

const markedIn = (surface: HTMLElement, mark: Readonly<Record<string, string>>): Element | null =>
  surface.querySelector(`[${Object.keys(mark)[0]}]`);

const heightOf = (element: Element | null): number => Math.round(element?.getBoundingClientRect().height ?? 0);

export const followFrameRoom = (surface: HTMLElement): { frameShown: () => void; stop: () => void } => {
  let bar: Element | null = null;
  let foot: Element | null = null;
  const keep = () => {
    const next = { bar: heightOf(bar), foot: heightOf(foot) };
    const held = useFrameRoomStore.getState();
    if (next.bar !== held.bar || next.foot !== held.foot) useFrameRoomStore.setState(next);
  };
  const sizes = new ResizeObserver(keep);
  const frameShown = () => {
    const shown = [markedIn(surface, FRAME_BAR_MARK), markedIn(surface, HUD_FOOT_MARK)] as const;
    if (shown[0] === bar && shown[1] === foot) return;
    [bar, foot] = shown;
    sizes.disconnect();
    for (const element of shown) if (element) sizes.observe(element);
    if (!bar && !foot) keep();
  };
  return { frameShown, stop: () => sizes.disconnect() };
};
