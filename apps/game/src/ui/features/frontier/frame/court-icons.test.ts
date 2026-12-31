import { TROOP_TYPES, TroopTier, getTroopResourceId } from "@bibliothecadao/types";
import { armyFaceMeaning } from "@/ui/design-system/army-face";
import { expect, it } from "vitest";
import { resourceMeaning, iconMeanings, iconDefinition, iconUrl } from "@/ui/design-system/icon-meaning";
import { courtIcon } from "./court-icons";

it.each(
  iconMeanings.filter((name) =>
    [
      "Controls",
      "Places",
      "Statuses",
      "Actions",
      "Shell",
      "Resources",
      "Minimap",
      "Research",
      "HUD",
      "Combat",
      "Banes",
      "Quests",
      "Triumphs",
    ].includes(iconDefinition(name).family),
  ),
)("draws %s as a Court vector", (name) => {
  const svg = decodeURIComponent(courtIcon(name));
  expect(svg).toMatch(/^data:image\/svg\+xml,.*<path [^>]*d="M[^"]+"/);
});
it.each(
  iconMeanings.filter((name) =>
    ["Armies", "Rewards", "Beasts", "Orders", "Aspects", "Brands", "Relics"].includes(iconDefinition(name).family),
  ),
)("keeps the original art for %s", (name) => {
  expect(courtIcon(name, 128)).toBe(iconUrl(name, 128));
});

it.each(TROOP_TYPES)("shows %s resources with the plain army portrait", (troop) => {
  const art = armyFaceMeaning({ troop, order: null, aspect: null, skin: undefined });
  expect(courtIcon(resourceMeaning(getTroopResourceId(troop, TroopTier.T1)), 128)).toBe(iconUrl(art, 128));
});
