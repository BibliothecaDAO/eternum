import type { UiLook } from "../ui-look";
import { stack, type UiBox } from "../ui-node";

export const PICKED_RIM = { line: 2, radius: 9 } as const;

export const pickedRimOf =
  ({ tone }: UiLook) =>
  (width: number, height: number): UiBox =>
    stack([], {
      width,
      height,
      silent: true,
      paint: { border: tone.gold, borderWidth: PICKED_RIM.line, radius: PICKED_RIM.radius },
    });
