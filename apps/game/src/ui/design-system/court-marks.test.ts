const chrome = new Set([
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
]);
import { TROOP_TYPES, TroopTier, getTroopResourceId } from "@bibliothecadao/types";
import { armyFaceMeaning } from "./icon-meaning";
import { expect, it } from "vitest";
import { resourceMeaning, iconMeanings, iconDefinition, iconUrl } from "./icon-meaning";

it.each(iconMeanings.filter((name) => chrome.has(iconDefinition(name).family)))(
  "draws %s as a Court vector",
  (name) => {
    const svg = decodeURIComponent(iconUrl(name));
    expect(svg).toMatch(/^data:image\/svg\+xml,.*<path [^>]*d="M[^"]+"/);
  },
);
it.each(
  iconMeanings.filter((name) =>
    ["Armies", "Rewards", "Beasts", "Orders", "Aspects", "Brands", "Relics"].includes(iconDefinition(name).family),
  ),
)("keeps the original art for %s", (name) => {
  const entry = iconDefinition(name);
  const url = iconUrl(name, 128);
  expect(url).toBe(
    entry.army
      ? `/images/armies/${entry.army}.webp`
      : entry.token
        ? `/tokens/${entry.token}.svg`
        : entry.rewardChest
          ? `/images/blitz-chests/${entry.rewardChest}.webp`
          : `/icons/facets/128/${entry.art}.webp`,
  );
});

it.each(TROOP_TYPES)("shows %s resources with the plain army portrait", (troop) => {
  const art = armyFaceMeaning({ troop, order: null, aspect: null, skin: undefined });
  const id = getTroopResourceId(troop, TroopTier.T1);
  expect(iconUrl(id, 128)).toBe(iconUrl(art, 128));
  expect(iconUrl(resourceMeaning(id), 128)).toBe(iconUrl(art, 128));
});
