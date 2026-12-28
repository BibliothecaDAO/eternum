import type { UiLook } from "../ui-look";
import { column, image, stack, type UiBox, type UiElement } from "../ui-node";
import type { BadgeOptions } from "./badge";
import { type PlacePieceSize, placePieceOf } from "./place-piece";

import { barDivider } from "./bar-divider";
import { plateOf } from "./plate";

const PIECE = { height: 66, icon: 34, iconTop: 6, wordFoot: 24 } as const;
const STACKED_PIECE = { height: 58, icon: 30, iconTop: 4, wordFoot: 21 } as const;
const ARROW = 11;

export interface FootPlace {
  key: string;
  word: string;
  iconUrl: string;
  portrait?: boolean;
  count?: BadgeOptions;
  arrowUrl?: string;
  chosen: boolean;
  spoken: string;
  press?: () => void;
  attributes: Readonly<Record<string, string>>;
}

export interface PlaceFootOptions {
  switching: { places: readonly FootPlace[]; element: UiElement };
  places: readonly FootPlace[];
  stacked?: boolean;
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

const joined = (stones: readonly Sized[], element?: UiElement): Sized => {
  const height = Math.max(...stones.map((box) => box.height));
  let width = 0;
  const placed = stones.map((box) => {
    const offset = [width, (height - box.height) / 2] as const;
    width += box.width;
    return { ...box, offset };
  });
  return { ...stack(placed, { width, height, element }), width, height };
};

export const placeFootOf = (look: UiLook) => {
  const plate = plateOf(look);
  const placePiece = placePieceOf(look);

  const stoneOf = (place: FootPlace, size: PlacePieceSize): Sized => {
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
        place.portrait ? { ...size, icon: 56, iconTop: -13 } : size,
      ),
      width,
      height,
    };
  };

  const inAColumn = ({ switching, places, element }: PlaceFootOptions, width: number): UiBox => {
    const stones = (of: readonly FootPlace[]) => of.map((place) => stoneOf(place, { ...STACKED_PIECE, width }));
    return plate(
      column([column(stones(switching.places), { element: switching.element }), ...stones(places)], { width, element }),
      { face: "panel" },
    );
  };

  return (
    { switching, places: others, stacked = false, element }: PlaceFootOptions,
    { width: room }: { width: number },
  ): UiBox => {
    const places = [...switching.places, ...others];
    if (stacked) return inAColumn({ switching, places: others, element }, room);
    const size = { ...PIECE, width: room / places.length };
    const stones = places.map((place) => stoneOf(place, size));
    const switched = joined(stones.slice(0, switching.places.length), switching.element);
    const rail = joined([switched, ...stones.slice(switching.places.length)], element);
    const lines = places
      .slice(1)
      .map((_, index) => barDivider(look.tone.gold, (index + 1) * size.width, size.height / 2, size.height / 2 - 9));
    return plate(stack([rail, ...lines], { width: room, height: size.height }), { face: "panel" });
  };
};
