import type { UiNode } from "@/three/ui/ui-node";

import { DESKTOP_WINDOW_EDGE as EDGE, TOOL_PENNANT_SIZE, TABLET_MIN_PX } from "@/tokens";
import type { HudLook } from "@/three/ui/hud-look";

const BAR = 68;
export const DESKTOP_RAIL = {
  edge: EDGE,
  bar: BAR,
  top: EDGE * 2 + BAR,
  width: 420,
  tablet: 384,
  tools: 64,
} as const;

export const CREST = { width: 114, height: 117 } as const;
export const PENNANT = { ...TOOL_PENNANT_SIZE, gap: 4, daySpace: CREST.width + 4, top: 64 } as const;
export const TOOL_FOOT = PENNANT.top + PENNANT.height;

export const matchRailTop = (width: number) => (width >= 1280 ? DESKTOP_RAIL.top : TOOL_FOOT + 8);

export interface MatchPage {
  width: number;
  height: number;
  headInset: number;
  footInset: number;
}

export const matchWindow = (page: MatchPage, phone: boolean, tools: number = DESKTOP_RAIL.tools) => {
  const { edge, width } = DESKTOP_RAIL;
  const tablet = phone && page.width >= TABLET_MIN_PX && page.height >= page.width;
  const bottomSheet = phone && !tablet;
  const headInset = bottomSheet ? page.headInset : page.headInset + matchRailTop(page.width) - edge;
  const footInset = bottomSheet ? page.footInset : page.footInset + tools;
  return {
    page: { ...page, phone: bottomSheet, headInset, footInset },
    width: bottomSheet ? page.width - 16 : tablet ? DESKTOP_RAIL.tablet : Math.min(page.width, width),
    height: page.height - headInset - footInset - edge * 2,
  };
};

export type FramePlaceName =
  | "visit"
  | "notice"
  | "lesson"
  | "minimap"
  | "quest"
  | "underBar"
  | "page"
  | "sheet"
  | "chat";

export interface FrameSpace {
  width: number;
  height: number;
  look: HudLook;
}

export interface FramePart {
  tracker?: { objective: string; open: boolean; toggle: () => void };
  build: (space: FrameSpace) => UiNode;
  size?: "tall" | "tray";
}

class FramePlaces {
  private readonly stood = new Map<FramePlaceName, readonly FramePart[]>();
  private readonly followers = new Set<(name?: FramePlaceName) => void>();
  private telling = false;

  update(name: FramePlaceName) {
    for (const changed of this.followers) changed(name);
  }

  stand(name: FramePlaceName, part: FramePart): () => void {
    this.change(name, [...(this.stood.get(name) ?? []), part]);
    return () =>
      this.change(
        name,
        (this.stood.get(name) ?? []).filter((each) => each !== part),
      );
  }

  partIn(name: FramePlaceName): FramePart | null {
    return this.stood.get(name)?.at(-1) ?? null;
  }

  follow(changed: (name?: FramePlaceName) => void): () => void {
    this.followers.add(changed);
    return () => void this.followers.delete(changed);
  }

  private change(name: FramePlaceName, parts: readonly FramePart[]): void {
    this.stood.set(name, parts);
    if (this.telling) return;
    this.telling = true;
    queueMicrotask(() => {
      this.telling = false;
      for (const changed of this.followers) changed();
    });
  }
}

export const framePlaces = new FramePlaces();
