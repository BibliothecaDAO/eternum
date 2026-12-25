import { kitPiece } from "../constants/kit-pictures";
import { MIST_TINTS, type UiMist } from "./ui-mist-look";
import { colorOf, type UiInk, type UiInsets, type UiPaint } from "./ui-node";
import {
  type DiscName,
  type SkinFace,
  type SkinState,
  type SkinName,
  type SurfacesOf,
  UI_SKINS,
  type UiSkin,
} from "./ui-skin";
import type { UiRendered } from "./ui-tile";

export type UiFace = Readonly<Record<Exclude<SkinState, "pressed">, UiPaint>>;

export interface UiFaces {
  surface: SurfacesOf<UiFace>;
  frame: SurfacesOf<number>;
  ends: SurfacesOf<number>;
  disc: Readonly<Record<DiscName, UiFace>>;
  close: Readonly<Record<"rest" | "hover" | "pressed", UiRendered>>;
}

export const FACE_RADIUS = 6;

export const insideFrame = (edge: number, [top, right, bottom, left]: UiInsets, ends = 0): UiInsets => [
  top + edge,
  right + edge + ends,
  bottom + edge,
  left + edge + ends,
];

export const groundOf = ({ surface }: Pick<UiFaces, "surface">, pressable: boolean): UiFace =>
  surface[pressable ? "quiet" : "row"];

const colourOf = (given: string | undefined) => (given === undefined ? undefined : colorOf(given));

const lightOf = (name: string | undefined): UiMist | undefined => {
  if (name === undefined) return undefined;
  const tint = MIST_TINTS.find((each) => String(each) === name);
  if (tint === undefined) throw new Error(`The kit has no light called ${name}`);
  return { tint, on: "main" };
};

const inEach = <Name extends string, Given, Told>(given: Readonly<Record<Name, Given>>, told: (given: Given) => Told) =>
  Object.fromEntries(Object.entries<Given>(given).map(([name, each]) => [name, told(each)])) as Record<Name, Told>;

const onEachSurface = <Told>({ surface }: UiSkin, told: (face: SkinFace) => Told) =>
  inEach(surface as Readonly<Record<string, SkinFace>>, told) as SurfacesOf<Told>;

const facesOf = (name: SkinName, skin: UiSkin): UiFaces => {
  const inkOf = (letters: string): UiInk => {
    const written = skin.letters[letters];
    if (!written) throw new Error(`The ${name}'s look has no letters called ${letters}`);
    return {
      swaps: [
        [colorOf(skin.tone.ink), colorOf(written.ink)],
        [colorOf(skin.tone.muted), colorOf(written.muted)],
      ],
      edges: written.edges.map(({ color, radius, y }) => ({ color: colorOf(color), radius, y })),
    };
  };

  const pictureOf = (piece: string, state: SkinState): UiRendered => {
    const drawn = kitPiece(name, piece);
    return drawn[state] ?? drawn.rest;
  };

  const renderedIn = (state: SkinState, piece: string, { tall, small }: SkinFace): UiRendered => ({
    ...pictureOf(piece, state),
    tall: tall && { over: tall.over, as: pictureOf(tall.piece, state) },
    small: small && { under: small.under, as: pictureOf(small.piece, state) },
  });

  const paintIn = (state: SkinState, face: SkinFace, radius: number): UiPaint => {
    const { piece, shown = state, letters, fill, fillTo, line, lineWidth } = { ...face, ...face.states?.[state] };
    return {
      rendered: piece === undefined ? undefined : renderedIn(shown, piece, face),
      fill: colourOf(fill),
      fillTo: colourOf(fillTo),
      border: colourOf(line),
      borderWidth: lineWidth,
      letters: letters === undefined ? undefined : inkOf(letters),
      sinks: face.sinks,
      radius,
    };
  };

  const faceOf = (face: SkinFace, radius: number): UiFace => {
    const mist = lightOf(face.light);
    const pressed = face.sinks === undefined ? undefined : paintIn("pressed", face, radius);
    return {
      rest: { ...paintIn("rest", face, radius), pressed, mist },
      hover: { ...paintIn("hover", face, radius), pressed, mist },
      chosen: { ...paintIn("chosen", face, radius), pressed: undefined },
      off: { ...paintIn("off", face, radius), pressed: undefined },
    };
  };

  const { rest, hover = rest, pressed = rest } = kitPiece(name, "close");
  return {
    surface: onEachSurface(skin, (face) => faceOf(face, FACE_RADIUS)),
    frame: onEachSurface(skin, ({ edge = 0 }) => edge),
    ends: onEachSurface(skin, ({ ends = 0 }) => ends),
    disc: inEach(skin.disc, (face) => faceOf(face, Infinity)),
    close: { rest, hover, pressed },
  };
};

export const KIT_FACES: Readonly<Record<SkinName, UiFaces>> = {
  launcher: facesOf("launcher", UI_SKINS.launcher),
  match: facesOf("match", UI_SKINS.match),
};
