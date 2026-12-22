import { tintOf, type UiLook, type UiTint } from "../ui-look";
import type { UiBox, UiPaint } from "../ui-node";

export interface PlateOptions {
  face?: "panel" | "plain" | "well" | "gold";
  corner?: "panel" | "control" | "round";
  chosen?: boolean;
  edge?: UiTint;
  edgeWidth?: 1 | 2;
}

export const plateOf = (look: UiLook) => {
  const { tone, radius, panel, button } = look;
  const faces: Readonly<Record<NonNullable<PlateOptions["face"]>, { paint: UiPaint; hover: UiPaint }>> = {
    panel: { paint: panel.face, hover: { border: tone.lineStrong } },
    plain: button.faces.quiet,
    well: {
      paint: { fill: tone.well, border: tone.line, borderWidth: 1, radius: radius.control },
      hover: { border: tone.lineStrong },
    },
    gold: button.faces.primary,
  };

  const cornerOf = ({ width = Infinity, height = Infinity }: UiBox, corner: NonNullable<PlateOptions["corner"]>) => {
    if (corner !== "round") return radius[corner];
    const across = Math.min(width, height);
    if (across === Infinity) throw new Error("A round plate needs a width or a height");
    return across / 2;
  };

  return (box: UiBox, { face = "panel", corner, chosen = false, edge, edgeWidth = 1 }: PlateOptions = {}): UiBox => {
    const { paint, hover } = faces[face];
    const pressed = box.element?.press ?? box.element?.href;
    return {
      ...box,
      paint: {
        ...paint,
        ...(corner && { radius: cornerOf(box, corner) }),
        ...(chosen && { fill: look.chosen, fillVia: undefined, fillTo: undefined }),
        ...(edge && { border: tintOf(look, edge), borderWidth: edgeWidth }),
      },
      hover: pressed === undefined || chosen ? undefined : hover,
    };
  };
};
