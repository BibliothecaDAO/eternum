import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, row, stack, type UiBox, type UiColor, type UiElement } from "../ui-node";
import { framedBarOf } from "./framed-bar";

export interface BarOptions {
  label?: string;
  value: number | null;
  max: number;
  tint?: UiTint;
  gain?: number;
  segment?: number;
  track?: UiTint;
  height?: number;
  width?: number;
  grow?: number;
  framed?: { width: number };
}

const LEAST_EDGED = 6;
const SEGMENT_GAP = 1.5;

export const barOf =
  (look: UiLook) =>
  ({
    label,
    value,
    max,
    tint = "good",
    track,
    gain = 0,
    segment,
    height = 6,
    width,
    grow,
    framed,
  }: BarOptions): UiBox => {
    const held = shareOf(value ?? 0, max);
    const element: UiElement | undefined =
      label === undefined ? undefined : { tag: "div", label, attributes: meterAttributes(value, max) };
    if (framed) return framedBarOf(look)(held, framed.width, element);
    const gained = value === null ? 0 : Math.min(1 - held, shareOf(gain, max));
    const radius = height / 2;
    const litBy = (tone: UiTint) => {
      const pair = typeof tone === "string" ? look.bar.fill[tone] : undefined;
      return pair ? { fill: pair[0], fillTo: pair[1] } : { fill: tintOf(look, tone) };
    };
    const piece = (share: number, tone: UiTint) =>
      share > 0 && column([], { grow: share, height, paint: { ...litBy(tone), radius } });
    return stack(
      [
        column([], {
          grow: 1,
          height,
          paint: { fill: track === undefined ? look.bar.track : tintOf(look, track), radius },
        }),
        row([piece(held, tint), piece(gained, "gold"), held + gained < 1 && column([], { grow: 1 - held - gained })], {
          grow: 1,
          height,
        }),
        segment !== undefined &&
          max > segment &&
          row(segmentGaps(max / segment, height, look.bar.track), { grow: 1, height }),
        height >= LEAST_EDGED &&
          column([], { grow: 1, height, paint: { border: look.bar.edge, borderWidth: 1, radius } }),
      ],
      {
        width,
        grow,
        height,
        element,
      },
    );
  };

const shareOf = (value: number, max: number): number => (max > 0 ? Math.min(1, Math.max(0, value / max)) : 0);

const segmentGaps = (segments: number, height: number, fill: UiColor): UiBox[] =>
  Array.from({ length: Math.ceil(segments) }, (_, index) => {
    const share = Math.min(1, segments - index);
    const gap = column([], { width: SEGMENT_GAP, height, paint: { fill } });
    return row([column([], { grow: 1 }), index < Math.ceil(segments) - 1 && gap], { grow: share, height });
  });

const meterAttributes = (value: number | null, max: number): Record<string, string> => ({
  role: "meter",
  "aria-valuemin": "0",
  "aria-valuemax": String(max),
  ...(value !== null && { "aria-valuenow": String(value) }),
});
