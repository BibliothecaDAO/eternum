import { armyFaceMeaning } from "./army-face";
import { TROOP_TYPES, TroopTier, getTroopResourceId } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import {
  compactIconUrl,
  troopPortraitMeaning,
  resourceMeaning,
  iconMeanings,
  iconDefinition,
  iconUrl,
} from "./icon-meaning";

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
it.each(iconMeanings.filter((name) => chrome.has(iconDefinition(name).family)))(
  "draws %s as a Court vector",
  (name) => {
    const svg = decodeURIComponent(iconUrl(name));
    expect(svg).toMatch(/^data:image\/svg\+xml,.*<path [^>]*d="M[^"]+"/);
  },
);
it.each(
  iconMeanings.filter(
    (name) =>
      ["Armies", "Rewards", "Beasts", "Orders", "Aspects", "Brands", "Relics"].includes(iconDefinition(name).family) ||
      (iconDefinition(name).family === "Structures" && !!iconDefinition(name).art) ||
      (name.startsWith("pack-") && iconDefinition(name).family === "Shop"),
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
  expect(troopPortraitMeaning({ category: troop, tier: TroopTier.T1 })).toBe(art);
  expect(iconUrl(id, 128)).toBe(iconUrl(art, 128));
  expect(iconUrl(resourceMeaning(id), 128)).toBe(iconUrl(art, 128));
});
it("uses the architecture silhouette only for compact banks", () => {
  expect(compactIconUrl("bank")).toBe(iconUrl("architecture"));
  expect(iconUrl("bank")).toContain("bank.webp");
});
it.each(TROOP_TYPES)("retains higher tier %s art", (category) => {
  for (const tier of [TroopTier.T2, TroopTier.T3]) {
    const name = resourceMeaning(getTroopResourceId(category, tier));
    expect(troopPortraitMeaning({ category, tier })).toBe(name);
    expect(iconUrl(name)).toBe(`/icons/facets/64/${iconDefinition(name).art}.webp`);
  }
});
