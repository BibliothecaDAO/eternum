import type { UiPlaced } from "./ui-layout";
import { type UiSlider, withAlpha } from "./ui-node";
import type { UiClip, UiPainter } from "./ui-view";

export interface PlacedSlider extends UiPlaced {
  node: UiSlider;
}

const TRACK_PX = 6;
const THUMB_EDGE_PX = 2;
const STOP_MARK = { width: 3, height: 14, radius: 1.5 } as const;
const DISABLED_STRENGTH = 0.45;
const SHOWN_DIGITS = 12;

export const isSlider = (placed: UiPlaced): placed is PlacedSlider => placed.node.kind === "slider";

const within = (least: number, value: number, most: number): number => Math.max(least, Math.min(value, most));

const placeOf = ({ node: { min, max, thumb }, x, width }: PlacedSlider, value: number): number =>
  x + thumb / 2 + (max > min ? within(0, (value - min) / (max - min), 1) * (width - thumb) : 0);

export function slidTo({ node: { min, max, step, thumb }, x, width }: PlacedSlider, at: number): number {
  const share = within(0, (at - x - thumb / 2) / Math.max(1, width - thumb), 1);
  const most = Math.floor((max - min) / step + Number.EPSILON);
  const steps = Math.min(Math.round((share * (max - min)) / step), most);
  return Number((min + steps * step).toPrecision(SHOWN_DIGITS));
}

export function drawSlider(
  painter: UiPainter,
  placed: PlacedSlider,
  y: number,
  clip: UiClip,
  ringTrack: (track: { y: number; height: number }) => void,
): void {
  const { node, x, width, height } = placed;
  const { thumb, stop, max, value } = node;
  const shown = (color: UiSlider["fill"]) => (node.disabled ? withAlpha(color, color[3] * DISABLED_STRENGTH) : color);
  const middle = y + height / 2;
  const at = placeOf(placed, value);
  const track = { y: middle - TRACK_PX / 2, height: TRACK_PX };
  painter.plate(x, track.y, width, TRACK_PX, { fill: shown(node.rest), radius: TRACK_PX / 2 }, clip);
  painter.plate(
    x,
    track.y,
    at - thumb / 2 - x + TRACK_PX / 2,
    TRACK_PX,
    { fill: shown(node.fill), radius: TRACK_PX / 2 },
    clip,
  );
  ringTrack(track);
  const face = { fill: shown(node.fill), border: shown(node.edge), borderWidth: THUMB_EDGE_PX, radius: thumb / 2 };
  painter.plate(at - thumb / 2, middle - thumb / 2, thumb, thumb, face, clip);
  if (stop !== undefined && stop < max) {
    const mark = { fill: node.stopMark, radius: STOP_MARK.radius };
    const left = placeOf(placed, stop) - STOP_MARK.width / 2;
    painter.plate(left, middle - STOP_MARK.height / 2, STOP_MARK.width, STOP_MARK.height, mark, clip);
  }
}
