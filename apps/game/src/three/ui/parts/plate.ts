import { tintOf, type UiLook, type UiTint } from "../ui-look";
import type { UiFace } from "../ui-faces";
import type { UiBox } from "../ui-node";

export interface PlateOptions {
  face?: "panel" | "plain" | "well" | "gold";
  corner?: "panel" | "control" | "round";
  chosen?: boolean;
  edge?: UiTint;
  edgeWidth?: 1 | 2;
}

export const plateOf = (look: UiLook) => {
  const { radius, surface, disc } = look;
  const faces = {
    panel: surface.sheet,
    plain: surface.quiet,
    well: surface.well,
    gold: surface.primary,
  } satisfies Record<NonNullable<PlateOptions["face"]>, UiFace>;

  const cornerOf = ({ width = Infinity, height = Infinity }: UiBox, corner: NonNullable<PlateOptions["corner"]>) => {
    if (corner !== "round") return radius[corner];
    const across = Math.min(width, height);
    if (across === Infinity) throw new Error("A round plate needs a width or a height");
    return across / 2;
  };

  return (box: UiBox, { face = "panel", corner, chosen = false, edge, edgeWidth = 1 }: PlateOptions = {}): UiBox => {
    const { rest, hover, chosen: lit } = corner === "round" ? disc.button : faces[face];
    const pressed = box.element?.press ?? box.element?.href;
    return {
      ...box,
      paint: {
        ...(chosen ? lit : rest),
        ...(corner && { radius: cornerOf(box, corner) }),
        ...(edge && { border: tintOf(look, edge), borderWidth: edgeWidth }),
      },
      hover: pressed === undefined || chosen ? undefined : hover,
    };
  };
};
