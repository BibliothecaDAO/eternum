import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, row, stack, type UiBox, type UiColor, withAlpha } from "../ui-node";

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
}

const SEGMENT_GAP = 1.5;

export const barOf =
  (look: UiLook) =>
  ({ label, value, max, tint = "good", track, gain = 0, segment, height = 4, width, grow }: BarOptions): UiBox => {
    const { tone } = look;
    const held = shareOf(value ?? 0, max);
    const gained = value === null ? 0 : Math.min(1 - held, shareOf(gain, max));
    const radius = height / 2;
    const piece = (share: number, fill: UiColor) =>
      share > 0 && column([], { grow: share, height, paint: { fill, radius } });
    return stack(
      [
        column([], {
          grow: 1,
          height,
          paint: { fill: track === undefined ? withAlpha(tone.ink, 0.14) : tintOf(look, track), radius },
        }),
        row(
          [
            piece(held, tintOf(look, tint)),
            piece(gained, tone.gold),
            held + gained < 1 && column([], { grow: 1 - held - gained }),
          ],
          { grow: 1, height },
        ),
        segment !== undefined &&
          max > segment &&
          row(segmentGaps(max / segment, height, tone.dark), { grow: 1, height }),
      ],
      {
        width,
        grow,
        height,
        element: label === undefined ? undefined : { tag: "div", label, attributes: meterAttributes(value, max) },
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
