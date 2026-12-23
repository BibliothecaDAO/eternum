import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { groundOf, insideFrame, type UiFace } from "../ui-faces";
import type { UiBox, UiInsets } from "../ui-node";
import type { UiMistTint } from "../ui-mist-look";
import type { DiscName, SurfaceName } from "../ui-skin";

const OF_THE_SKIN = {
  panel: "card",
  quiet: "quiet",
  button: "secondary",
  strip: "notice",
  well: "well",
  gold: "primary",
} as const satisfies Record<string, SurfaceName>;
const ROUND = { round: "button" } as const satisfies Record<string, DiscName>;

export interface PlateOptions {
  face?: "bare" | keyof typeof OF_THE_SKIN | keyof typeof ROUND;
  chosen?: boolean;
  off?: boolean;
  edge?: UiTint;
  edgeWidth?: 1 | 2;
  mist?: UiMistTint;
}

const isRound = (face: string): face is keyof typeof ROUND => face in ROUND;

const halfAcross = ({ width = Infinity, height = Infinity }: UiBox): number => {
  const across = Math.min(width, height);
  if (across === Infinity) throw new Error("A round plate needs a width or a height");
  return across / 2;
};

export const roomIn = ({ frame }: UiLook, face: NonNullable<PlateOptions["face"]>, pad: UiInsets): UiInsets =>
  face in OF_THE_SKIN ? insideFrame(frame[OF_THE_SKIN[face as keyof typeof OF_THE_SKIN]], pad) : pad;

export const plateOf = (look: UiLook) => {
  const drawingOf = (face: NonNullable<PlateOptions["face"]>, pressable: boolean): UiFace => {
    if (face === "bare") return look.bare;
    if (!pressable && (face === "quiet" || face === "button")) return groundOf(look, false);
    return isRound(face) ? look.disc[ROUND[face]] : look.surface[OF_THE_SKIN[face]];
  };

  return (
    box: UiBox,
    { face = "panel", chosen = false, off = false, edge, edgeWidth = 1, mist }: PlateOptions = {},
  ): UiBox => {
    const pressed = box.element?.press ?? box.element?.href;
    const pressable = pressed !== undefined || box.element?.tag === "button";
    const { rest, hover, chosen: lit, off: grey } = drawingOf(face, pressable);
    return {
      ...box,
      paint: {
        ...(off ? grey : chosen ? lit : rest),
        ...(isRound(face) && { radius: halfAcross(box) }),
        ...(edge && { border: tintOf(look, edge), borderWidth: edgeWidth }),
        ...(mist && !off && { mist: { tint: mist, on: pressed === undefined ? "panel" : "button" } as const }),
      },
      hover: pressed === undefined || chosen || off ? undefined : hover,
    };
  };
};
