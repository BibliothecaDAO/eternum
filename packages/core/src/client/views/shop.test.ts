import { describe, expect, it } from "vitest";
import { nativeOffers } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeFactModels } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { isShopPackId, ONCE_ONLY_SHOP_PACKS, SHOP_PACK_IDS, SHOP_PACKS, shopPacksOffered } from "./shop";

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
});
