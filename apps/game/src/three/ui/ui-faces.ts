import { colorOf, type UiInk, type UiInsets, type UiPaint } from "./ui-node";
import type { Disc, DiscName, Frame, Letters, SkinState, Surface, SurfaceName, UiSkin } from "./ui-skin";
import type { UiTile } from "./ui-tile";

export type UiFace = Readonly<Record<Exclude<SkinState, "pressed">, UiPaint>>;

export interface UiFaces {
  surface: Readonly<Record<SurfaceName, UiFace>>;
  frame: Readonly<Record<SurfaceName, Frame>>;
  disc: Readonly<Record<DiscName, UiFace>>;
}

export const FACE_RADIUS = 6;
const UNFRAMED: Frame = { edge: 0, corner: 0 };

export const insideFrame = ({ edge }: Frame, [top, right, bottom, left]: UiInsets): UiInsets => [
  top + edge,
  right + edge,
  bottom + edge,
  left + edge,
];

export const groundOf = ({ surface }: Pick<UiFaces, "surface">, pressable: boolean): UiFace =>
  surface[pressable ? "quiet" : "row"];

type Lettered = Letters & { states?: Partial<Record<SkinState, Partial<Letters>>> };

const facesOf = <Name extends string, Given, Told>(
  given: Readonly<Record<Name, Given>>,
  faceOf: (name: Name, given: Given) => Told,
) =>
  Object.fromEntries(Object.entries<Given>(given).map(([name, each]) => [name, faceOf(name as Name, each)])) as Record<
    Name,
    Told
  >;

const inEveryState = (paintOf: (state: SkinState) => UiPaint): UiFace => {
  const pressed = paintOf("pressed");
  return {
    rest: { ...paintOf("rest"), pressed },
    hover: { ...paintOf("hover"), pressed },
    chosen: { ...paintOf("chosen"), pressed: undefined },
    off: { ...paintOf("off"), pressed: undefined },
  };
};

export const skinFacesOf = (skin: UiSkin): UiFaces => {
  const inkOn = (face: Lettered, state: SkinState): UiInk => {
    const letters: Letters = { ...face, ...face.states?.[state] };
    return {
      swaps: [
        [colorOf(skin.tone.ink), colorOf(letters.ink)],
        [colorOf(skin.tone.muted), colorOf(letters.muted)],
      ],
      shadow: { color: colorOf(letters.shadow), radius: 1.5, y: 1 },
    };
  };

  const tileOf = (key: string, { tile, small }: Surface, state: SkinState): UiTile => ({
    ...tile,
    key: `${key}|${tile.size}|${tile.cut}|${state}`,
    draw: (pen) => tile.draw(pen, tile.size, state),
    ...(small && { small: { under: small.under, tile: tileOf(`${key}|small`, small, state) } }),
  });

  const surfaceOf = (surface: SurfaceName, given: Surface): UiFace =>
    inEveryState((state) => ({
      tile: tileOf(surface, given, state),
      letters: inkOn(given, state),
      radius: FACE_RADIUS,
    }));

  const discOf = (disc: DiscName, given: Disc): UiFace =>
    inEveryState((state) => ({
      disc: { key: `${disc}|${state}`, out: given.out, draw: (pen, size) => given.draw(pen, size, state) },
      letters: inkOn(given, state),
      radius: Infinity,
    }));

  return {
    surface: facesOf(skin.surface, surfaceOf),
    frame: facesOf(skin.surface, (_, { frame = UNFRAMED }) => frame),
    disc: facesOf(skin.disc, discOf),
  };
};
