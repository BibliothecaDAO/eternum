import type { UiGlow, UiPaint, UiTextStyle } from "@/three/ui/ui-node";
import type { UiClip, UiPainter } from "@/three/ui/ui-view";

const thinEdge = (from: number, extent: number): [from: number, extent: number] =>
  extent > 0 && extent < 1 ? [Math.round(from), 1] : [from, extent];

const wholeBorder = (width: number): number => Math.max(1, Math.floor(width));

export function scaledPainter(painter: UiPainter, scale: number): UiPainter {
  if (scale === 1) return painter;
  const by = (value: number) => value * scale;
  const clipBy = ({ left, top, right, bottom }: UiClip): UiClip => ({
    left: by(left),
    top: by(top),
    right: by(right),
    bottom: by(bottom),
  });
  let moving = false;
  const borderBy = (width: number): number => (moving ? by(width) : wholeBorder(by(width)));
  const paintBy = (paint: UiPaint): UiPaint => ({
    ...paint,
    radius: paint.radius && by(paint.radius),
    borderWidth: paint.borderWidth && borderBy(paint.borderWidth),
    borderDash: paint.borderDash && [by(paint.borderDash[0]), by(paint.borderDash[1])],
    glow: paint.glow && { ...paint.glow, radius: by(paint.glow.radius) },
  });
  const glowBy = ({ color, radius, x = 0, y = 0 }: UiGlow): UiGlow => ({
    color,
    radius: by(radius),
    x: by(x),
    y: by(y),
  });
  const styleBy = (style: UiTextStyle): UiTextStyle => ({
    ...style,
    size: by(style.size),
    line: by(style.line),
    spacing: style.spacing && by(style.spacing),
    glow: style.glow?.map(glowBy),
  });
  return {
    holds: (rendered) => painter.holds(rendered),
    hasAllOf: (draw) => painter.hasAllOf(draw),
    moved: ({ x, y, scale: zoom, strength }, draw) => {
      const within = moving;
      moving = true;
      painter.moved({ x: by(x), y: by(y), scale: zoom, strength }, draw);
      moving = within;
    },
    plate: (x, y, width, height, paint, clip) => {
      const scaled = paintBy(paint);
      if (moving) return painter.plate(by(x), by(y), by(width), by(height), scaled, clipBy(clip));
      const out = (scaled.borderWidth ?? 0) - by(paint.borderWidth ?? 0);
      const [left, wide] = thinEdge(by(x) - out, by(width) + out * 2);
      const [top, tall] = thinEdge(by(y) - out, by(height) + out * 2);
      painter.plate(left, top, wide, tall, scaled, clipBy(clip));
    },
    mist: (x, y, width, height, shown, clip) => {
      const look = { ...shown.look, reach: by(shown.look.reach) };
      painter.mist(by(x), by(y), by(width), by(height), { ...shown, look, radius: by(shown.radius) }, clipBy(clip));
    },
    ring: (x, y, ring, clip) =>
      painter.ring(
        by(x),
        by(y),
        { ...ring, width: by(ring.width), height: by(ring.height), thickness: by(ring.thickness) },
        clipBy(clip),
      ),
    line: (x, y, line, node, clip) => {
      painter.line(by(x), by(y), line, { ...node, style: styleBy(node.style) }, clipBy(clip));
    },
    image: (x, y, node, clip) =>
      painter.image(
        by(x),
        by(y),
        { ...node, width: by(node.width), height: by(node.height), radius: node.radius && by(node.radius) },
        clipBy(clip),
      ),
  };
}
