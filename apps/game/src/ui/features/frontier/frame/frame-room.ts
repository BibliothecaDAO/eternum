import { HUD_FOOT_MARK, HUD_NOTICE_MARK, teachesBuild, tellHudRoomChanged } from "@/three/utils/labels/hud-clearance";

export const FRAME_BAR_MARK = { "data-frame-bar": "" };

const markedIn = (surface: HTMLElement, mark: Readonly<Record<string, string>>): Element | null =>
  surface.querySelector(`[${Object.keys(mark)[0]}]`);

const heightOf = (element: Element | null): number => Math.round(element?.getBoundingClientRect().height ?? 0);

export const followFrameRoom = (surface: HTMLElement): { frameShown: () => void; stop: () => void } => {
  let bar: Element | null = null;
  let foot: Element | null = null;
  let notice: Element | null = null;
  let held = { bar: 0, foot: 0, notice: 0, lesson: false };
  const keep = () => {
    const next = { bar: heightOf(bar), foot: heightOf(foot), notice: heightOf(notice), lesson: teachesBuild(surface) };
    if (next.bar === held.bar && next.foot === held.foot && next.notice === held.notice && next.lesson === held.lesson)
      return;
    held = next;
    tellHudRoomChanged();
  };
  const sizes = new ResizeObserver(keep);
  const frameShown = () => {
    const shown = [
      markedIn(surface, FRAME_BAR_MARK),
      markedIn(surface, HUD_FOOT_MARK),
      markedIn(surface, HUD_NOTICE_MARK),
    ] as const;
    if (shown[0] === bar && shown[1] === foot && shown[2] === notice) {
      if (held.lesson !== teachesBuild(surface)) keep();
      return;
    }
    [bar, foot, notice] = shown;
    sizes.disconnect();
    for (const element of shown) if (element) sizes.observe(element);
    keep();
  };
  return { frameShown, stop: () => sizes.disconnect() };
};
