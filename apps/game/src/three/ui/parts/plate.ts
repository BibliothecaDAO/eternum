import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { groundOf, insideFrame, type UiFace } from "../ui-faces";
import type { UiBox, UiInsets, UiPaint } from "../ui-node";
import type { DiscName, SurfaceName } from "../ui-skin";
import { foldFace } from "./fold";
import { litFace } from "./lit-part";

const OF_THE_SKIN = {
  panel: "sheet",
  pane: "pane",
  quiet: "quiet",
  button: "secondary",
  light: "light",
  strip: "notice",
  well: "well",
  primary: "primary",
  play: "play",
  block: "block",
  cell: "tab",
  own: "own",
  foe: "foe",
  placeLeft: "placeLeft",
  placeMiddle: "placeMiddle",
  placeRight: "placeRight",
} as const satisfies Record<string, SurfaceName>;
const ROUND = { round: "button" } as const satisfies Record<string, DiscName>;

export interface PlateOptions {
  face?: "bare" | "lit" | "fold" | keyof typeof OF_THE_SKIN | keyof typeof ROUND;
  chosen?: boolean;
  off?: boolean;
  edge?: UiTint;
  edgeWidth?: 1 | 2;
  pointed?: boolean;
}

const isRound = (face: string): face is keyof typeof ROUND => face in ROUND;

const halfAcross = ({ width = Infinity, height = Infinity }: UiBox): number => {
  const across = Math.min(width, height);
  if (across === Infinity) throw new Error("A round plate needs a width or a height");
  return across / 2;
};

const pointedPaint = (paint: UiPaint): UiPaint => ({
  ...paint,
  rendered: paint.rendered && { ...paint.rendered, tall: undefined },
  pressed: paint.pressed && pointedPaint(paint.pressed),
});

const pointedAtAnyHeight = ({ rest, hover, chosen, off }: UiFace): UiFace => ({
  rest: pointedPaint(rest),
  hover: pointedPaint(hover),
  chosen: pointedPaint(chosen),
  off: pointedPaint(off),
});

export const roomIn = ({ frame, ends }: UiLook, face: NonNullable<PlateOptions["face"]>, pad: UiInsets): UiInsets => {
  if (!(face in OF_THE_SKIN)) return pad;
  const surface = OF_THE_SKIN[face as keyof typeof OF_THE_SKIN];
  return insideFrame(frame[surface] ?? 0, pad, ends[surface]);
};

export const plateOf = (look: UiLook) => {
  const drawingOf = (face: NonNullable<PlateOptions["face"]>, pressable: boolean): UiFace => {
    if (face === "bare") return look.bare;
    if (face === "lit") return litFace(look);
    if (face === "fold") return foldFace(look);
    if (!pressable && (face === "quiet" || face === "button")) return groundOf(look, false);
    if (isRound(face)) return look.disc[ROUND[face]];
    const drawn = look.surface[OF_THE_SKIN[face]];
    if (!drawn) throw new Error(`The look worn here has no ${face}`);
    return drawn;
  };

  return (
    box: UiBox,
    { face = "panel", chosen = false, off = false, edge, edgeWidth = 1, pointed = false }: PlateOptions = {},
  ): UiBox => {
    const pressed = box.element?.press ?? box.element?.href;
    const pressable = pressed !== undefined || box.element?.tag === "button";
    const drawing = drawingOf(face, pressable);
    const { rest, hover, chosen: lit, off: grey } = pointed ? pointedAtAnyHeight(drawing) : drawing;
    return {
      ...box,
      paint: {
        ...(off ? grey : chosen ? lit : rest),
        ...(isRound(face) && { radius: halfAcross(box) }),
        ...(edge && { border: tintOf(look, edge), borderWidth: edgeWidth }),
      },
      hover: pressed === undefined || chosen || off ? undefined : hover,
    };
  };
};
