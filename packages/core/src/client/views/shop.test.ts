import { describe, expect, it } from "vitest";
import { nativeOffers } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeFactModels } from "../../../../../contracts/l3/world-native/schema/client.gen";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { gameRegistryRow } from "../../test-support/game-registry";
import { dayAtIndex } from "../../utils/days";
import { NativeFactStore } from "../native-fact-store";
import {
  isPackForSale,
  isShopPackId,
  ONCE_ONLY_SHOP_PACKS,
  readPackClaim,
  SHOP_PACK_IDS,
  SHOP_PACKS,
  shopOfferState,
  shopPacksOffered,
} from "./shop";
import { packClaimsIn, realmStandingIn } from "./shop-standing";

const alwaysSold = Object.entries(nativeOffers).filter(([, { moment }]) => moment === "always");

describe("the shop reads the one table of offers", () => {
  it("numbers the offers as the chain's rows do", () => {
    expect(Object.keys(nativeOffers)).toEqual([...nativeFactModels.PackCredit.fields.pack_id.enum]);
  });

  it("sells every offer that is always open, at its row, and none that waits for its moment", () => {
    expect(SHOP_PACK_IDS.map((packId) => [packId, SHOP_PACKS[packId]])).toEqual(alwaysSold);
    expect(isShopPackId("FirstPurchaseGift")).toBe(false);
    expect(isShopPackId("toString")).toBe(false);
  });

  it("offers each pack once a season or again and again, as its row says", () => {
    const named = (repeat: string) =>
      alwaysSold.filter(([, offer]) => offer.repeat === repeat).map(([packId]) => packId);
    expect(ONCE_ONLY_SHOP_PACKS).toEqual(named("season"));
    expect(shopPacksOffered(7, 7)).toEqual(named("always"));
  });

  it("answers for every offer with a price whether it is closed, open or taken", () => {
    const states = (standing: Parameters<typeof shopOfferState>[1], claimed: Parameters<typeof shopOfferState>[2]) =>
      Object.fromEntries(
        Object.keys(nativeOffers)
          .filter(isPackForSale)
          .map((packId) => [packId, shopOfferState(packId, standing, claimed).state]),
      );
    const always = Object.fromEntries(alwaysSold.map(([packId]) => [packId, "open"]));
    const starting = { castleLevel: null, veilBossBeaten: false, boonDay: null, sellsSeasonItems: false };
    expect(states(starting, new Set())).toEqual({
      ...always,
      SwordsShields5: "closed",
      City: "closed",
      Kingdom: "closed",
      Empire: "closed",
      Boss: "closed",
      Boon: "closed",
    });
    expect(
      states(
        { castleLevel: 2, veilBossBeaten: true, boonDay: 4, sellsSeasonItems: true },
        new Set(["Welcome", "City", "Boon:3"]),
      ),
    ).toEqual({
      ...always,
      Welcome: "taken",
      City: "taken",
      Kingdom: "open",
      Empire: "closed",
      Boss: "open",
      Boon: "open",
    });
  });

  it("reads back the claim of a sold offer, the Boon's with its day, and nothing else", () => {
    expect(readPackClaim("City")).toEqual({ packId: "City" });
    expect(readPackClaim("Boon:0")).toEqual({ packId: "Boon", boonDay: 0 });
    for (const claim of ["Boon", "Boon:", "Boon:x", "Boon:1:2", "City:1", "FirstPurchaseGift", "toString", null])
      expect(readPackClaim(claim)).toBeNull();
  });
});

describe("a player's standing at the shop, read from the game's rows", () => {
  const DAY_SECONDS = 100;
  const DAY = 3;
  const [ME, RIVAL] = [0x111n, 0x222n];
  const calendar = { seed: 5n, startMainAt: 100, scheduledEndAt: 10_000, endAt: 10_000, dayUnitSeconds: DAY_SECONDS };
  const NOW = dayAtIndex(calendar, DAY).start;
  const structure = (entity_id: number, owner: bigint, level: number, category = 1) => ({
    model: "Structure",
    key: `1:${entity_id}`,
    value: {
      game_id: 1,
      entity_id,
      owner: `0x${owner.toString(16)}`,
      resources_packed: 0,
      base: {
        category,
        level,
        created_at: 100,
        troop_max_guard_count: 0,
        troop_max_explorer_count: 0,
        starting_troops_granted: true,
      },
      metadata: { realm_id: 1, village_realm: 0, mine_kind: 0, deepest_depth: 0, has_wonder: false, order: 0 },
    },
  });
  const boonClaim = (account: bigint, day: number, claimed: boolean) => ({
    model: "BoonPackClaimed",
    key: `1:${account}:9:${day}`,
    value: { game_id: 1, account: `0x${account.toString(16)}`, pack_id: "Boon", day, claimed },
  });
  const packClaim = (account: bigint, pack_id: string) => ({
    model: "PackClaimed",
    key: `1:${account}:7`,
    value: { game_id: 1, account: `0x${account.toString(16)}`, pack_id, claimed: true },
  });
  const homeAspect = (home: number, aspect: number) => ({
    model: "HomeAspect",
    key: `1:${home}`,
    value: { game_id: 1, home, aspect },
  });
  const boonDay = (aspect: number, boon: string | null) => ({
    model: "BoonDay",
    key: `1:${aspect}:${DAY}`,
    value: { game_id: 1, aspect, day: DAY, boon, banes: [] },
  });
  const gameWith = (rows: Parameters<NativeFactStore["applyFacts"]>[0]) => {
    const store = new NativeFactStore();
    store.applyFacts([
      {
        model: "SliceRules",
        key: "1",
        value: { ...release.definition.rules, game_id: 1, day_unit_seconds: DAY_SECONDS, mode_rules: 0 },
      },
      {
        model: "GameRegistry",
        key: "1",
        value: gameRegistryRow({ scheduled_end_at: "10000", end_at: "10000", seed: "5" }),
      },
      ...rows,
    ]);
    store.setSnapshot({ gameId: 1, actor: "0x111", complete: true, timestamp: NOW });
    return store;
  };

  it("counts the best castle of the player's own Realms and the Boon their Aspect holds, never a rival's", () => {
    const game = gameWith([
      structure(7, ME, 1),
      structure(8, RIVAL, 3),
      homeAspect(7, 1),
      homeAspect(8, 2),
      boonDay(1, null),
      boonDay(2, "Worker"),
    ]);
    expect(realmStandingIn(game, 1, ME, NOW)).toEqual({ castleLevel: 1, boonDay: null });
    expect(realmStandingIn(game, 1, RIVAL, NOW)).toEqual({ castleLevel: 3, boonDay: DAY });
    expect(realmStandingIn(game, 1, 0x333n, NOW)).toEqual({ castleLevel: null, boonDay: null });
  });

  it("holds only the packs the player claimed themselves", () => {
    const game = gameWith([
      packClaim(ME, "City"),
      packClaim(RIVAL, "Kingdom"),
      boonClaim(ME, 2, true),
      boonClaim(ME, 3, false),
      boonClaim(RIVAL, 1, true),
    ]);
    expect([...packClaimsIn(game, 1, ME)].sort()).toEqual(["Boon:2", "City"]);
  });
});
