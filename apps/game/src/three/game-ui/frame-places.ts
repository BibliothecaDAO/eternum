import type { UiNode } from "@/three/ui/ui-node";

import type { HudLook } from "@/three/ui/hud-look";

const EDGE = 16;
const BAR = 68;
export const DESKTOP_RAIL = {
  edge: EDGE,
  bar: BAR,
  top: EDGE * 2 + BAR,
  wide: 440,
  tools: 64,
} as const;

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
  build: (space: FrameSpace) => UiNode;
  size?: "wide" | "tall";
}

class FramePlaces {
  private readonly stood = new Map<FramePlaceName, readonly FramePart[]>();
  private readonly followers = new Set<() => void>();
  private telling = false;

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

  follow(changed: () => void): () => void {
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
