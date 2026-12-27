import { SHOP_PACKS, isPackForSale } from "@bibliothecadao/eternum/game-client";
import { armyFaceMeaning } from "./army-face";
import { describe, expect, it } from "vitest";
import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import {
  ASPECT_KNIGHT_SKINS,
  aspectName,
  aspects,
  BuildingType,
  deepSites,
  ordersOfAspect,
  ResourcesIds,
  StructureType,
  TroopTier,
  TROOP_SKINS,
  TroopType,
  getTroopResourceId,
} from "@bibliothecadao/types";
import { guardSiteWith } from "@/testing/frontier/site-guards";
import { campBeside, SITE } from "@/ui/features/frontier/sites/site-fixture";
import { nativeStoryVariants } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { GAME_FAMILIES } from "../../../../../config/source/common/native-preset-modes";
import {
  beastMeaning,
  buildingMeaning,
  DEEP_SITE_MEANINGS,
  deepSiteMeaning,
  readStructureMeaning,
  readTroopMeaning,
  realmMarkerMeaning,
  RELIC_KINDS,
  relicMeaning,
  shopPackArt,
  shopPackMeaning,
  storyMeaning,
  structureMeaning,
  troopMeaning,
  troopSkinMeaning,
  troopTypeMeaning,
  type RelicKind,
} from "./domain-icon-meaning";
import { realmSkinPainting } from "./home-icons";
import { iconDefinition, resourceMeaning } from "./icon-meaning";

it("gives every pack its own shelf painting and a product or realm meaning", () => {
  const packs = Object.keys(SHOP_PACKS).filter(isPackForSale);
  expect(new Set(packs.map(shopPackArt)).size).toBe(packs.length);
  for (const pack of packs) expect(iconDefinition(shopPackMeaning(pack)).art).toMatch(/^(pack-|item-|realm-)/);
});

describe("story icon meanings", () => {
  it("paints every story the game can emit, and refuses one it cannot", () => {
    for (const story of [...nativeStoryVariants, "BattleEvent", "RaidEvent"])
      expect(iconDefinition(storyMeaning(story)).label, story).toBeTruthy();
    expect(() => storyMeaning("Unknown")).toThrow("Unknown story icon: Unknown");
  });
});

describe("guard and site icon meanings", () => {
  it("keeps Blitz camps as sites and Frontier camps as Trolls in every category caller", () => {
    expect(structureMeaning(StructureType.Camp, "blitz", "troll")).toBe("camp");
    expect(structureMeaning(StructureType.Camp, "frontier")).toBe("beast-troll");
    expect(structureMeaning(StructureType.Beasts, "frontier")).toBe("beasts");
    expect(structureMeaning(StructureType.Beasts, "frontier", "wraith")).toBe("beast-wraith");
    expect(structureMeaning(StructureType.Rift, "frontier")).toBe("beast-dark-fey");
    for (const species of ["ammit", "wyvern", "hydra"] as const)
      expect(structureMeaning(StructureType.Ruin, "frontier", species)).toBe(beastMeaning(species));
  });

  it("rejects encounter IDs that cannot be represented by the numeric reader", () => {
    const { store } = campBeside("Beasts");
    const structure = store.require("Structure", { game_id: 1, entity_id: SITE });
    expect(() => readStructureMeaning(store, { ...structure, entity_id: 9007199254740993n })).toThrow(
      "Native integer cannot be represented as a JavaScript number: 9007199254740993",
    );
  });

  it("reads a beast from its guard's kind, unaffected by casualties, and ignores it in Blitz", () => {
    const { store } = campBeside("Beasts");
    const game = store.require("GameRegistry", { game_id: 1 });
    const structure = store.require("Structure", { game_id: 1, entity_id: SITE });
    for (const [category, expected] of [
      [TroopType.Knight, "beast-cyclops"],
      [TroopType.Archer, "beast-wraith"],
    ] as const) {
      guardSiteWith(store, { category });
      expect(readStructureMeaning(store, structure)).toBe(expected);
      guardSiteWith(store, { count: 1n });
      expect(readStructureMeaning(store, structure)).toBe(expected);
    }
    store.applyFacts([{ model: "Guard", key: "0x73", value: null }]);
    expect(readStructureMeaning(store, structure)).toBe("beasts");
    store.applyFacts([{ model: "GameRegistry", key: "0x3", value: { ...game, family: GAME_FAMILIES.blitz } }]);
    expect(readStructureMeaning(store, structure)).toBe("beasts");
    expect(
      readStructureMeaning(store, { ...structure, base: { ...structure.base, category: StructureType.Camp } }),
    ).toBe("camp");
  });
});

describe("a building's painting", () => {
  it("paints each building one way everywhere: its own painting, else what it makes, Frontier's barracks as Barracks", () => {
    expect(buildingMeaning(BuildingType.WorkersHut)).toBe("workers-hut");
    expect(buildingMeaning(BuildingType.Storehouse)).toBe("storehouse");
    expect(buildingMeaning(BuildingType.ResourceDonkey)).toBe(resourceMeaning(ResourcesIds.Donkey));
    expect(buildingMeaning(BuildingType.ResourceKnightT1)).toBe(resourceMeaning(ResourcesIds.Knight));
    expect(buildingMeaning(BuildingType.ResourceKnightT1, true)).toBe("barracks");
    expect(() => buildingMeaning(BuildingType.None)).toThrow("has no painting");
  });
});

it("keeps the research painting for historical tier purchases and current skill-point spending", () => {
  expect(storyMeaning("TierBought")).toBe("research");
  expect(storyMeaning("SkillPointSpent")).toBe("research");
});

it("reads native Aspect Wonder identity at each level, falling back to base realms when unaligned", () => {
  const { store, structure } = campBeside();
  for (const level of [0, 1, 2, 3]) {
    for (const realm_id of [0, 711]) {
      const home = {
        ...structure,
        base: { ...structure.base, category: StructureType.Realm, level },
        metadata: { ...structure.metadata, realm_id, order: 0, has_wonder: false },
      };
      expect(readStructureMeaning(store, home)).toBe(`realm-${level}`);
      expect(readStructureMeaning(store, { ...home, metadata: { ...home.metadata, has_wonder: true } })).toBe(
        `realm-${level}`,
      );
      for (const aspect of aspects) {
        const slug = aspectName(aspect.id).toLowerCase();
        const order = ordersOfAspect(aspect.id)[0]!.orderId;
        const wonderHome = { ...home, metadata: { ...home.metadata, order, has_wonder: true } };
        const expected = `wonder-${slug}-realm-${level}`;
        expect(readStructureMeaning(store, wonderHome)).toBe(expected);
        expect(realmMarkerMeaning(level, true, realmSkinPainting(store, wonderHome))).toBe(expected);
      }
    }
  }
  store.applyFacts([
    { model: "HomeAspect", key: "0xa5c3", value: { game_id: structure.game_id, home: structure.entity_id, aspect: 3 } },
  ]);
  const homeAspectWonder = {
    ...structure,
    base: { ...structure.base, category: StructureType.Realm, level: 0 },
    metadata: { ...structure.metadata, order: 0, has_wonder: true },
  };
  expect(readStructureMeaning(store, homeAspectWonder)).toBe("wonder-havoc-realm-0");
  expect(realmMarkerMeaning(0, true, realmSkinPainting(store, homeAspectWonder))).toBe("wonder-havoc-realm-0");
});

it("reads Season 1 Aspect paintings at each rank when the owner holds the skin and respects Base equip overrides", () => {
  const { store, structure } = campBeside();
  store.applyFacts([
    {
      model: "AccountSkin",
      key: "0x5ea1",
      value: { account: structure.owner, skin: REALM_SKIN_FAMILIES.SEASON_ONE_REALM_SKIN, held: true },
    },
  ]);
  for (const aspect of aspects) {
    const slug = aspectName(aspect.id).toLowerCase();
    const order = ordersOfAspect(aspect.id)[0]!.orderId;
    for (const level of [0, 1, 2, 3]) {
      const home = {
        ...structure,
        base: { ...structure.base, category: StructureType.Realm, level },
        metadata: { ...structure.metadata, order, has_wonder: false },
      };
      const expected = `season-1-${slug}-realm-${level}`;
      expect(readStructureMeaning(store, home)).toBe(expected);
      expect(realmMarkerMeaning(level, false, realmSkinPainting(store, home))).toBe(expected);
    }
  }
  store.applyFacts([
    {
      model: "RealmSkin",
      key: "0x5a10",
      value: {
        game_id: structure.game_id,
        entity_id: structure.entity_id,
        family: REALM_SKIN_FAMILIES.BASE_REALM_SKIN,
      },
    },
  ]);
  const overridden = {
    ...structure,
    base: { ...structure.base, category: StructureType.Realm, level: 2 },
    metadata: { ...structure.metadata, order: ordersOfAspect(aspects[0].id)[0]!.orderId, has_wonder: false },
  };
  expect(readStructureMeaning(store, overridden)).toBe("realm-2");
  expect(realmMarkerMeaning(2, false, realmSkinPainting(store, overridden))).toBe("map-realm-2");
});

describe("Deep site icon meanings", () => {
  it("maps every catalog Deep site kind to its single-source icon and rejects unknown kinds", () => {
    const { store, structure } = campBeside();
    for (const site of deepSites) {
      expect(deepSiteMeaning(site.id)).toBe(DEEP_SITE_MEANINGS[site.family]);
      expect(iconDefinition(deepSiteMeaning(site.id)).label).toBeTruthy();
      store.applyFacts([
        {
          model: "DeepSite",
          key: `0xd5${site.id}`,
          value: { game_id: 1, entity_id: BigInt(900 + site.id), kind: site.id, ring: 0, day: 0n, aspect: 0 },
        },
      ]);
      expect(
        readStructureMeaning(store, {
          ...structure,
          entity_id: BigInt(900 + site.id),
          base: { ...structure.base, category: StructureType.DeepSite },
        }),
      ).toBe(DEEP_SITE_MEANINGS[site.family]);
    }
    expect(() => deepSiteMeaning(99)).toThrow("Unknown Deep site kind 99");
  });
});

describe("Season 1 relic and item icon meanings", () => {
  it("maps every army relic kind to a distinct Relics painting and places Ancient Seal beside Ancient Fragment in Resources", () => {
    expect(RELIC_KINDS.length).toBeGreaterThan(0);
    const resolved = RELIC_KINDS.map((kind) => relicMeaning(kind));
    expect(new Set(resolved).size).toBe(RELIC_KINDS.length);
    for (const meaning of resolved) expect(iconDefinition(meaning).family).toBe("Relics");
    expect(() => relicMeaning("Invalid" as RelicKind)).toThrow("Unknown icon meaning");
    expect(iconDefinition("final-seal")).toMatchObject({ art: "final-seal", family: "Resources" });
    expect(iconDefinition(resourceMeaning(ResourcesIds.AncientFragment))).toMatchObject({
      art: "fragment",
      family: "Resources",
    });
  });

  it("maps every TroopType through one canonical unit-icon table aligned with troopMeaning and resources", () => {
    const types = Object.values(TroopType);
    const resolved = types.map((type) => troopTypeMeaning(type));
    expect(new Set(resolved).size).toBe(types.length);
    for (const type of types) {
      const meaning = troopTypeMeaning(type);
      expect(meaning).not.toBe("troops");
      expect(meaning).toBe(troopMeaning({ category: type, tier: TroopTier.T1 }));
      expect(meaning).toBe(resourceMeaning(getTroopResourceId(type, TroopTier.T1)));
      expect(iconDefinition(meaning)).toBeDefined();
    }
  });
});

describe("the picture of a troop's skin", () => {
  it("is each skin's own", () => {
    const pictures = TROOP_SKINS.map(troopSkinMeaning);
    expect(pictures).toEqual(TROOP_SKINS.map(({ paint }) => `troop-skin-${paint}`));
  });

  it("is what an army wears on every card, the plain troop's when its owner holds none", () => {
    const store = (held: boolean) =>
      ({
        get: (model: string) =>
          ({
            Structure: { game_id: 1, entity_id: 7n, owner: 9n, metadata: { order: 2 } },
            HomeAspect: { aspect: 2 },
            AccountSkin: { held },
          })[model],
      }) as never;
    const army = { game_id: 1, home: 7n, troops: { category: TroopType.Knight, tier: TroopTier.T1 } };
    expect([true, false].map((held) => readTroopMeaning(store(held), army))).toEqual([
      armyFaceMeaning({ troop: TroopType.Knight, order: 2, aspect: 2, skin: ASPECT_KNIGHT_SKINS[2] }),
      armyFaceMeaning({ troop: TroopType.Knight, order: 2, aspect: 2, skin: undefined }),
    ]);
  });
});
