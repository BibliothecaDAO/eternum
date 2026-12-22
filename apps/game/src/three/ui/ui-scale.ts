import type { UiInsets, UiNode, UiPaint, UiTextStyle } from "./ui-node";

type Length = number | undefined;

export function scaledBy(node: UiNode, scale: number): UiNode {
  const by = <Value extends Length>(value: Value): Value => (value && value * scale) as Value;
  const inset = (pad: UiInsets | undefined): UiInsets | undefined =>
    pad && [by(pad[0]), by(pad[1]), by(pad[2]), by(pad[3])];
  const paintOf = (paint: UiPaint | undefined): UiPaint | undefined =>
    paint && {
      ...paint,
      radius: by(paint.radius),
      shadow: by(paint.shadow),
      borderWidth: paint.borderWidth && Math.max(1, by(paint.borderWidth)),
      glow: paint.glow && { ...paint.glow, radius: by(paint.glow.radius) },
    };
  const styleOf = (style: UiTextStyle): UiTextStyle => ({
    ...style,
    size: by(style.size),
    line: by(style.line),
    spacing: by(style.spacing),
    glow: style.glow?.map((glow) => ({ ...glow, radius: by(glow.radius), x: by(glow.x), y: by(glow.y) })),
  });
  const placed = <Placed extends UiNode>(given: Placed): Placed => ({
    ...given,
    width: by(given.width),
    height: by(given.height),
    offset: given.offset && [by(given.offset[0]), by(given.offset[1])],
  });

  const sized = (given: UiNode): UiNode => {
    const own = placed(given);
    switch (own.kind) {
      case "text":
        return { ...own, style: styleOf(own.style) };
      case "image":
        return { ...own, radius: by(own.radius) };
      case "ring":
        return { ...own, thickness: by(own.thickness) };
      case "slider":
        return { ...own, thumb: by(own.thumb) };
      case "rows":
        return { ...own, rowHeight: by(own.rowHeight), rowAt: (index) => sized(own.rowAt(index)) };
      case "input":
        return {
          ...own,
          style: styleOf(own.style),
          pad: inset(own.pad),
          paint: paintOf(own.paint),
          hover: paintOf(own.hover),
          focus: paintOf(own.focus),
        };
      case "box":
        return {
          ...own,
          children: own.children.map(sized),
          gap: by(own.gap),
          pad: inset(own.pad),
          leastSidePad: by(own.leastSidePad),
          maxHeight: by(own.maxHeight),
          scroll: own.scroll && { maxHeight: by(own.scroll.maxHeight) },
          paint: paintOf(own.paint),
          hover: paintOf(own.hover),
          sent: own.sent && (sized(own.sent) as typeof own.sent),
        };
    }
  };
  return scale === 1 ? node : sized(node);
}
