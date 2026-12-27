import type { UiLook } from "../ui-look";
import { image, stack, type UiBox, type UiElement } from "../ui-node";
import type { BadgeOptions } from "./badge";
import { placePieceOf } from "./place-piece";

const GAP = -1;
const PIECE = { height: 58, icon: 36, iconTop: 1, wordFoot: 21 } as const;
const ARROW = 11;

export interface FootPlace {
  key: string;
  word: string;
  iconUrl: string;
  count?: BadgeOptions;
  arrowUrl?: string;
  chosen: boolean;
  spoken: string;
  press?: () => void;
  attributes: Readonly<Record<string, string>>;
}

export interface PlaceFootOptions {
  switching: { places: readonly FootPlace[]; element: UiElement };
  before: readonly FootPlace[];
  after: readonly FootPlace[];
  element: UiElement;
}

type Sized = UiBox & { width: number; height: number };

export const footButton = ({
  spoken,
  press,
  chosen = false,
  attributes,
}: Pick<FootPlace, "spoken" | "press" | "attributes"> & { chosen?: boolean }): UiElement => ({
  tag: "button",
  label: spoken,
  press,
  voice: "tab",
  attributes: {
    ...attributes,
    ...(chosen && { "aria-current": "page" }),
    ...(press === undefined && { disabled: "" }),
  },
});

const widthOfEach = (count: number, room: number): number => (room - GAP * (count - 1)) / count;

const joined = (stones: readonly Sized[], element?: UiElement): Sized => {
  const height = Math.max(...stones.map((box) => box.height));
  let width = 0;
  const placed = stones.map((box, index) => {
    if (index > 0) width += GAP;
    const offset = [width, (height - box.height) / 2] as const;
    width += box.width;
    return { ...box, offset };
  });
  return { ...stack(placed, { width, height, element }), width, height };
};

export const placeFootOf = (look: UiLook) => {
  const { placePiece } = placePieceOf(look);

  const stoneOf = (place: FootPlace, size: typeof PIECE & { width: number }): Sized => {
    const { width, height } = size;
    const { arrowUrl, press } = place;
    const arrow = arrowUrl === undefined ? undefined : image(arrowUrl, ARROW);
    return {
      ...placePiece(
        {
          ...place,
          beside: arrow,
          faint: press === undefined,
          element: footButton(place),
        },
        size,
      ),
      width,
      height,
    };
  };

  return ({ switching, before, after, element }: PlaceFootOptions, { width: room }: { width: number }): UiBox => {
    const places = [...switching.places, ...before, ...after];
    const size = { ...PIECE, width: widthOfEach(places.length, room) };
    const stones = places.map((place) => stoneOf(place, size));
    const switched = joined(stones.slice(0, switching.places.length), switching.element);
    return joined([switched, ...stones.slice(switching.places.length)], element);
  };
};
