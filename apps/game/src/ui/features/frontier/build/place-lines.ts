import type { HudLook } from "@/three/ui/hud-look";
import { image, row, text, type UiBox } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { isPlace, type PlaceRules } from "@bibliothecadao/eternum";
import { nativeResearchConstants as neighbours } from "@bibliothecadao/eternum/game-client";
import { type BuildingType, buildingName } from "@bibliothecadao/types";
import { buildingIcon } from "./building-names";

interface Taste {
  name: string;
  icon?: IconMeaning;
}

export interface PlaceTastes {
  likes: Taste[];
  dislikes: Taste[];
}

const MARK = 16;
const NEIGHBOUR = 22;

export const placeTastes = (rules: PlaceRules, place: BuildingType): PlaceTastes | undefined => {
  if (!isPlace(rules, place)) return undefined;
  const named = (liked: boolean) =>
    rules.likings
      .filter((row) => row.place === place && row.liked === liked)
      .map((row) => neighbourTaste(row.neighbour));
  return { likes: named(true), dislikes: named(false) };
};

const neighbourTaste = (neighbour: number): Taste => {
  if (neighbour === neighbours.CASTLE_NEIGHBOUR) return { name: words.places.castle, icon: "realm" };
  if (neighbour === neighbours.EDGE_NEIGHBOUR) return { name: words.places.outerWall };
  return { name: buildingName(neighbour, true), icon: buildingIcon(neighbour) };
};

export const tastesRow = ({ likes, dislikes }: PlaceTastes, look: HudLook): UiBox =>
  row(
    [
      likes.length > 0 && tasteGroup("likes", "health", likes, look),
      dislikes.length > 0 && tasteGroup("dislikes", "close", dislikes, look),
    ],
    { gap: 12, align: "center" },
  );

const tasteGroup = (
  taste: "likes" | "dislikes",
  mark: IconMeaning,
  neighbours: readonly Taste[],
  { type, tone }: HudLook,
): UiBox => {
  const said = words.places[taste](neighbours.map(({ name }) => name));
  return row(
    [
      image(iconUrl(mark), MARK),
      ...neighbours.map(({ name, icon }) =>
        icon ? image(iconUrl(icon), NEIGHBOUR) : text(name, type.label, tone.ink, { lines: 1 }),
      ),
    ],
    {
      gap: 4,
      align: "center",
      element: { tag: "span", label: said, tip: said, attributes: { role: "img", "data-place-taste": taste } },
    },
  );
};
