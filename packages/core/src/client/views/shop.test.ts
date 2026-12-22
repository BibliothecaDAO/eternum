import { describe, expect, it } from "vitest";
import { nativeOffers } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeFactModels } from "../../../../../contracts/l3/world-native/schema/client.gen";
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
    const starting = { castleLevel: null, veilBossBeaten: false, boonDay: null, blitzSeason: null };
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
        { castleLevel: 2, veilBossBeaten: true, boonDay: 4, blitzSeason: 7 },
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
