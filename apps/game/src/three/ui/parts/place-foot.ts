import { sizeWithin } from "../ui-layout";
import type { UiLook } from "../ui-look";
import { image, row, stack, type UiBox, type UiElement } from "../ui-node";
import type { BadgeOptions } from "./badge";
import { type PlaceWay, placePieceOf } from "./place-piece";

const GAP = -1;
const GROUP_GAP = 8;
const PHONE = { height: 58, icon: 36, iconTop: 1, wordFoot: 21 } as const;
const COMPUTER = { height: 72, icon: 46, iconTop: 2, wordFoot: 23 } as const;
const COMPUTER_PIECE = 100;
const HELD = { height: 72, room: 0 } as const;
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
  held?: ((room: number) => UiBox) | null;
  element: UiElement;
}

type Sized = UiBox & { width: number; height: number };

const footButton = ({ spoken, press, chosen, attributes }: FootPlace): UiElement => ({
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

const waysOf = (count: number): PlaceWay[] => {
  const middle = (count - 1) / 2;
  return Array.from({ length: count }, (_, index) => (index < middle ? "left" : index > middle ? "right" : "middle"));
};

const widthOfEach = (count: number, room: number): number => (room - GAP * (count - 1)) / count;

const joined = (stones: readonly Sized[], element?: UiElement, gap = GAP): Sized => {
  const height = Math.max(...stones.map((box) => box.height));
  let width = 0;
  const placed = stones.map((box, index) => {
    if (index > 0) width += gap;
    const offset = [width, (height - box.height) / 2] as const;
    width += box.width;
    return { ...box, offset };
  });
  return { ...stack(placed, { width, height, element }), width, height };
};

export const placeFootOf = (look: UiLook) => {
  const { placePiece, piece } = placePieceOf(look);

  const stoneOf = (
    place: FootPlace,
    way: PlaceWay,
    size: (typeof PHONE | typeof COMPUTER) & { width: number },
  ): Sized => {
    const { width, height, icon } = size;
    const { arrowUrl, press } = place;
    const arrow = arrowUrl === undefined ? undefined : image(arrowUrl, ARROW);
    return {
      ...placePiece(
        {
          ...place,
          way,
          countAt: [icon - 6, -3],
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

  const heldStone = (held: UiBox): Sized => {
    const inside = sizeWithin(held, Infinity);
    const height = Math.max(HELD.height, inside.height + HELD.room);
    const { width } = inside;
    const centred = row([held], { width, height, align: "center", justify: "center" });
    return { ...piece([centred], { way: "middle" }, { width, height }), width, height };
  };

  return (
    { switching, before, after, held, element }: PlaceFootOptions,
    { phone, width: room }: { phone: boolean; width: number },
  ): UiBox => {
    const [first, last] = [switching.places.length, switching.places.length + before.length];
    const places = [...switching.places, ...before, ...after];
    const ways: PlaceWay[] = phone
      ? waysOf(places.length)
      : places.map((_, index) => (index < last ? "left" : "right"));
    const size = phone ? { ...PHONE, width: widthOfEach(ways.length, room) } : { ...COMPUTER, width: COMPUTER_PIECE };
    const stones = places.map((place, index) => stoneOf(place, ways[index]!, size));
    const switched = joined(stones.slice(0, first), switching.element);
    if (!held) return joined([switched, ...stones.slice(first)], element);
    const sides = [joined([switched, ...stones.slice(first, last)]), joined(stones.slice(last))] as const;
    const left = room - sides[0].width - sides[1].width - 2 * GROUP_GAP;
    return joined([sides[0], heldStone(held(left)), sides[1]], element, GROUP_GAP);
  };
};
