import { ASPECT_KNIGHT_SKINS, aspects, GIFT_ARCHER_SKIN, TROOP_SKINS, TroopType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { wornTroopSkin } from "./army-skin";

const OWNER = 99n;

const holding = (skins: readonly number[]) =>
  ({
    get: (model: string, key: { account?: bigint; skin?: number }) =>
      model === "AccountSkin" && key.account === OWNER && skins.includes(key.skin!) ? { held: true } : undefined,
  }) as never;

const everySkin = holding(TROOP_SKINS.map(({ skin }) => skin));

describe("the skin an army wears", () => {
  it("is the Knight skin of its Realm's Aspect, for an owner who holds it", () => {
    for (const { id: aspect } of aspects) {
      const own = ASPECT_KNIGHT_SKINS[aspect];
      const army = { owner: OWNER, troop: TroopType.Knight, aspect };
      expect(wornTroopSkin(everySkin, army)).toBe(own);
      expect(wornTroopSkin(holding([own.skin]), army)).toBe(own);
      const others = TROOP_SKINS.filter(({ skin }) => skin !== own.skin).map(({ skin }) => skin);
      expect(wornTroopSkin(holding(others), army)).toBeUndefined();
    }
    expect(wornTroopSkin(everySkin, { owner: OWNER, troop: TroopType.Knight, aspect: null })).toBeUndefined();
  });

  it("is the gift for an Archer of any Realm, and nothing for a Scout", () => {
    for (const aspect of [null, ...aspects.map(({ id }) => id)]) {
      expect(wornTroopSkin(everySkin, { owner: OWNER, troop: TroopType.Archer, aspect })).toBe(GIFT_ARCHER_SKIN);
      expect(wornTroopSkin(everySkin, { owner: OWNER, troop: TroopType.Paladin, aspect })).toBeUndefined();
    }
  });

  it("is read from the army's own owner", () => {
    const wornBy = (owner: bigint) => wornTroopSkin(everySkin, { owner, troop: TroopType.Archer, aspect: 1 });
    expect([OWNER, 98n].map(wornBy)).toEqual([GIFT_ARCHER_SKIN, undefined]);
  });
});
