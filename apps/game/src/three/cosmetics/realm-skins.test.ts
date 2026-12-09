import { DRAWN_REALM_SKINS, REALM_SKIN_FAMILIES, showsWonder } from "@bibliothecadao/eternum";
import { RealmLevels } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";

import {
  GOLDEN_DEVCON_HOLDERS,
  REGULAR_DEVCON_HOLDERS,
} from "../../../../../contracts/l3/world-native/schema/devcon-holders.gen";
import { entryRealmPainting, realmPaintingKind } from "@/ui/design-system/home-icons";
import { words } from "@/ui/design-system/kit/words";
import {
  BASE_WARDROBE_FAMILY,
  REALM_RANKS,
  REALM_SKINS,
  WARDROBE_SKIN_FAMILIES,
  realmSkinIcon,
  wardrobeFamilySkin,
  wardrobeFamilyStanding,
  wornRealmSkin,
  wornWardrobeFamily,
  type RealmSkinFacts,
} from "./realm-skins";

const NOTHING: RealmSkinFacts = {
  sealHeld: false,
  aspect: null,
  hasWonder: false,
  equipped: REALM_SKIN_FAMILIES.DEFAULT_REALM_SKIN,
};
const skin = (id: string) => REALM_SKINS.find((each) => each.id === id)!;
const family = (id: string) => WARDROBE_SKIN_FAMILIES.find((each) => each.id === id)!;

describe("the realm skin catalog", () => {
  it("lists every family the page names, each with a skin and an exhaustive wardrobe entry", () => {
    expect(new Set(REALM_SKINS.map((each) => each.family))).toEqual(new Set(Object.keys(words.cosmetics.families)));
    expect(WARDROBE_SKIN_FAMILIES.map((each) => each.code).sort()).toEqual([...DRAWN_REALM_SKINS].sort());
    expect(WARDROBE_SKIN_FAMILIES.map((each) => each.id)).toEqual([
      "season-1",
      "devcon-golden",
      "devcon",
      "starknet",
      "base",
      "wonder",
    ]);
  });

  it("gives every skin in the catalog a painting at every rank and draws every Season 1 Aspect", () => {
    expect(REALM_RANKS.map((rank) => realmSkinIcon(wardrobeFamilySkin(BASE_WARDROBE_FAMILY, null), rank))).toEqual([
      "realm-0",
      "realm-1",
      "realm-2",
      "realm-3",
    ]);
    expect(realmSkinIcon(skin("devcon-golden"), RealmLevels.Empire)).toBe("devcon-golden-realm-3");
    expect(realmSkinIcon(skin("season-1-havoc"), RealmLevels.City)).toBe("season-1-havoc-realm-1");
    expect(realmSkinIcon(skin("wonder-prowess"), RealmLevels.Settlement)).toBe("wonder-prowess-realm-0");
    expect(realmSkinIcon(skin("wonder-luminary"), RealmLevels.City)).toBe("wonder-luminary-realm-1");
    expect(realmSkinIcon(skin("wonder-havoc"), RealmLevels.Kingdom)).toBe("wonder-havoc-realm-2");
    expect(realmSkinIcon(skin("wonder-insight"), RealmLevels.Empire)).toBe("wonder-insight-realm-3");
    for (const each of REALM_SKINS) {
      for (const rank of REALM_RANKS) {
        expect(realmSkinIcon(each, rank), `${each.id} @ ${rank}`).toBeTruthy();
      }
    }
    const drawnCodes = new Set<number>(DRAWN_REALM_SKINS);
    for (const each of REALM_SKINS) {
      if (drawnCodes.has(each.code)) {
        for (const rank of REALM_RANKS) expect(realmSkinIcon(each, rank)).toBeTruthy();
      }
    }
  });

  it("resolves Aspect-matched wardrobe families to the chosen Aspect and flat families directly", () => {
    expect(wardrobeFamilySkin(family("season-1"), 3).id).toBe("season-1-havoc");
    expect(wardrobeFamilySkin(family("season-1"), null).id).toBe("season-1-prowess");
    expect(wardrobeFamilySkin(family("wonder"), 4).id).toBe("wonder-insight");
    expect(wardrobeFamilySkin(family("devcon-golden"), 2).id).toBe("devcon-golden");
    expect(wardrobeFamilySkin(family("devcon"), 2).id).toBe("devcon");
    expect(wardrobeFamilySkin(family("base"), 2).id).toBe("base");
  });
});

describe("a wardrobe family's standing, from the facts alone", () => {
  it("always owns Base, unlocks Season 1 with Seal, Devcon by holding, Wonder on an Aspect Wonder realm, and all in dev", () => {
    expect(wardrobeFamilyStanding(family("base"), NOTHING)).toBe("owned");
    const everythingElse: RealmSkinFacts = { ...NOTHING, sealHeld: true, aspect: 1, hasWonder: true };
    expect(wardrobeFamilyStanding(family("devcon"), everythingElse)).toBe("event");
    expect(wardrobeFamilyStanding(family("devcon-golden"), everythingElse)).toBe("event");
    expect(wardrobeFamilyStanding(family("season-1"), NOTHING)).toBe("pass");
    expect(wardrobeFamilyStanding(family("season-1"), { ...NOTHING, sealHeld: true })).toBe("owned");

    expect(wardrobeFamilyStanding(family("devcon"), { ...NOTHING, devconHeld: true })).toBe("owned");
    expect(wardrobeFamilyStanding(family("devcon-golden"), { ...NOTHING, devconHeld: true })).toBe("event");
    expect(wardrobeFamilyStanding(family("devcon"), { ...NOTHING, goldenDevconHeld: true })).toBe("owned");
    expect(wardrobeFamilyStanding(family("devcon-golden"), { ...NOTHING, goldenDevconHeld: true })).toBe("owned");

    expect(wardrobeFamilyStanding(family("wonder"), { ...NOTHING, hasWonder: true })).toBe("wonder");
    expect(wardrobeFamilyStanding(family("wonder"), { ...NOTHING, aspect: 4 })).toBe("wonder");
    expect(wardrobeFamilyStanding(family("wonder"), { ...NOTHING, aspect: 4, hasWonder: true })).toBe("owned");

    const devUnlocked: RealmSkinFacts = { ...NOTHING, aspect: 2, devUnlocked: true };
    for (const each of WARDROBE_SKIN_FAMILIES) {
      expect(wardrobeFamilyStanding(each, devUnlocked)).toBe("owned");
    }
  });
});

describe("the skin a realm wears", () => {
  const wonderRealm: RealmSkinFacts = { ...NOTHING, sealHeld: true, aspect: 3, hasWonder: true };

  it("wears the highest held family while its owner equips nothing and maps to the wardrobe family", () => {
    expect(wornRealmSkin(NOTHING)?.id).toBe("base");
    expect(wornWardrobeFamily(NOTHING).id).toBe("base");
    expect(wornRealmSkin({ ...NOTHING, sealHeld: true, aspect: 3 })?.id).toBe("season-1-havoc");
    expect(wornWardrobeFamily({ ...NOTHING, sealHeld: true, aspect: 3 }).id).toBe("season-1");
    expect(wornRealmSkin(wonderRealm)?.id).toBe("wonder-havoc");
    expect(wornWardrobeFamily(wonderRealm).id).toBe("wonder");
  });

  it("wears the family its owner equipped while the realm holds it and the game can draw it", () => {
    expect(wornRealmSkin({ ...wonderRealm, equipped: REALM_SKIN_FAMILIES.BASE_REALM_SKIN })?.id).toBe("base");
    expect(wornRealmSkin({ ...wonderRealm, equipped: REALM_SKIN_FAMILIES.SEASON_ONE_REALM_SKIN })?.id).toBe(
      "season-1-havoc",
    );
    const lostTheSeal = { ...wonderRealm, sealHeld: false, equipped: REALM_SKIN_FAMILIES.SEASON_ONE_REALM_SKIN };
    expect(wornRealmSkin(lostTheSeal)?.id).toBe("wonder-havoc");
    expect(wornRealmSkin({ ...NOTHING, devconHeld: true }).id).toBe("devcon");
    expect(wornRealmSkin({ ...NOTHING, goldenDevconHeld: true }).id).toBe("devcon-golden");
    expect(
      wornRealmSkin({
        ...NOTHING,
        goldenDevconHeld: true,
        equipped: REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN,
      }).id,
    ).toBe("devcon");
    expect(wornRealmSkin({ ...NOTHING, aspect: 3, devUnlocked: true }).id).toBe("base");
    expect(
      wornRealmSkin({
        ...NOTHING,
        aspect: 3,
        devUnlocked: true,
        equipped: REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN,
      }).id,
    ).toBe("devcon-golden");
    expect(
      wornRealmSkin({
        ...NOTHING,
        aspect: 3,
        devUnlocked: true,
        equipped: REALM_SKIN_FAMILIES.WONDER_REALM_SKIN,
      }).id,
    ).toBe("wonder-havoc");
    expect(realmPaintingKind(REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN, 1)).toBe("devcon");
    expect(realmPaintingKind(REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN, 1)).toBe("devcon-golden");
    expect(entryRealmPainting({ address: REGULAR_DEVCON_HOLDERS[0], order: 1 }).painting).toBe("devcon");
    expect(entryRealmPainting({ address: GOLDEN_DEVCON_HOLDERS[0], order: 1 }).painting).toBe("devcon-golden");
    expect(
      entryRealmPainting({ address: "0x99", order: 1, realm_skin: REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN }, false)
        .painting,
    ).toBe("realm");
    expect(
      entryRealmPainting({ address: "0x99", order: 1, realm_skin: REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN }, true)
        .painting,
    ).toBe("devcon-golden");
  });
});

describe("the skin the page shows worn, against how the game draws the realm", () => {
  it("shows the Wonder skin worn exactly when the game draws the realm with its Wonder", () => {
    for (const sealHeld of [false, true])
      for (const aspect of [1, 2, 3, 4] as const)
        for (const hasWonder of [false, true])
          for (const equipped of Object.values(REALM_SKIN_FAMILIES)) {
            const worn = wornRealmSkin({ sealHeld, aspect, hasWonder, equipped });
            expect(worn?.family === "wonder", `${sealHeld} ${aspect} ${hasWonder} ${equipped}`).toBe(
              showsWonder({ hasWonder, sealHeld, aspect }, equipped),
            );
          }
  });

  it("falls back to the base skin for a Wonder realm without an Aspect", () => {
    const worn = wornRealmSkin({ ...NOTHING, hasWonder: true });
    expect(worn.id).toBe("base");
    expect(worn.aspect).toBeUndefined();
  });
});
