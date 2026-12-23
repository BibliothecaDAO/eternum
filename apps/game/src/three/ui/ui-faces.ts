import { kitPiece } from "../constants/kit-pictures";
import { MIST_TINTS, type UiMist } from "./ui-mist-look";
import { colorOf, type UiInk, type UiInsets, type UiPaint } from "./ui-node";
import { type DiscName, type SkinFace, type SkinState, type SurfaceName, UI_SKIN } from "./ui-skin";
import type { UiRendered } from "./ui-tile";

export type UiFace = Readonly<Record<Exclude<SkinState, "pressed">, UiPaint>>;

export interface UiFaces {
  surface: Readonly<Record<SurfaceName, UiFace>>;
  frame: Readonly<Record<SurfaceName, number>>;
  ends: Readonly<Record<SurfaceName, number>>;
  disc: Readonly<Record<DiscName, UiFace>>;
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

const inkOf = (name: string): UiInk => {
  const letters = UI_SKIN.letters[name];
  if (!letters) throw new Error(`The kit's look has no letters called ${name}`);
  return {
    swaps: [
      [colorOf(UI_SKIN.tone.ink), colorOf(letters.ink)],
      [colorOf(UI_SKIN.tone.muted), colorOf(letters.muted)],
    ],
    edges: letters.edges.map(({ color, radius, y }) => ({ color: colorOf(color), radius, y })),
  };
};

const colourOf = (given: string | undefined) => (given === undefined ? undefined : colorOf(given));

const pictureOf = (piece: string, state: SkinState): UiRendered => {
  const drawn = kitPiece(piece);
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

const lightOf = (name: string | undefined): UiMist | undefined => {
  if (name === undefined) return undefined;
  const tint = MIST_TINTS.find((each) => String(each) === name);
  if (tint === undefined) throw new Error(`The kit has no light called ${name}`);
  return { tint, on: "main" };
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

const inEach = <Name extends string, Given, Told>(given: Readonly<Record<Name, Given>>, told: (given: Given) => Told) =>
  Object.fromEntries(Object.entries<Given>(given).map(([name, each]) => [name, told(each)])) as Record<Name, Told>;

export const KIT_FACES: UiFaces = {
  surface: inEach(UI_SKIN.surface, (face) => faceOf(face, FACE_RADIUS)),
  frame: inEach(UI_SKIN.surface, ({ edge = 0 }) => edge),
  ends: inEach(UI_SKIN.surface, ({ ends = 0 }) => ends),
  disc: inEach(UI_SKIN.disc, (face) => faceOf(face, Infinity)),
};
