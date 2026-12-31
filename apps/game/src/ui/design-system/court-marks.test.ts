import { isCourtMark } from "../../../scripts/court-icon-guards.mjs";
import { armyFaceMeaning } from "./army-face";
import { compactMarks, marks } from "./court-marks";
import { ResourcesIds, TROOP_TYPES, TroopTier, getTroopResourceId } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import {
  compactIconUrl,
  troopPortraitMeaning,
  resourceMeaning,
  iconMeanings,
  iconDefinition,
  iconUrl,
  isIconSign,
} from "./icon-meaning";

it.each(
  iconMeanings.filter((name) => {
    const entry = iconDefinition(name);
    return entry.token || entry.family === "Brands";
  }),
)("keeps %s clear of both Court mark sets", (name) => {
  expect(marks).not.toHaveProperty(name);
  expect(compactMarks.has(name)).toBe(false);
  expect(compactIconUrl(name)).toBe(iconUrl(name));
});

it("uses the official token files for LORDS and STRK", () => {
  expect(iconUrl("lords")).toBe("/tokens/lords.svg");
  expect(iconUrl(ResourcesIds.Lords)).toBe("/tokens/lords.svg");
  expect(iconUrl("strk")).toBe("/tokens/strk.png");
});

it("inks monochrome signs on paper and preserves token colours", () => {
  expect(isIconSign("lords")).toBe(true);
  expect(isIconSign("arrow-right")).toBe(true);
  expect(isIconSign("strk")).toBe(false);
  expect(isIconSign("brand-usdc")).toBe(false);
});

it.each(iconMeanings.filter(isCourtMark))("draws %s as a Court vector", (name) => {
  const svg = decodeURIComponent(iconUrl(name));
  expect(svg).toMatch(/^data:image\/svg\+xml,.*<path [^>]*d="M[^"]+"/);
});
it.each(
  iconMeanings.filter(
    (name) => !isCourtMark(name) && iconDefinition(name).family !== "Troops" && !name.startsWith("item-"),
  ),
)("keeps the original art for %s", (name) => {
  const entry = iconDefinition(name);
  const url = iconUrl(name, 128);
  expect(url).toBe(
    entry.army
      ? `/images/armies/${entry.army}.webp`
      : entry.token
        ? `/tokens/${entry.token}`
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
