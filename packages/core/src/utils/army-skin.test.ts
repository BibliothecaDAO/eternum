import { ASPECT_KNIGHT_SKINS, aspects, GIFT_ARCHER_SKIN, TROOP_SKINS, TroopType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { homeTroopSkin, wornTroopSkin } from "./army-skin";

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

  it("is read from an army's home: its owner and its Aspect", () => {
    const rows: Record<string, unknown> = {
      Structure: { game_id: 1, entity_id: 7n, owner: OWNER, metadata: { order: 0 } },
      HomeAspect: { aspect: 3 },
    };
    const store = {
      get: (model: string, key: { entity_id?: bigint; home?: bigint; account?: bigint }) =>
        model === "AccountSkin"
          ? { held: key.account === OWNER }
          : (key.entity_id ?? key.home) === 7n
            ? rows[model]
            : undefined,
    } as never;
    const skinAt = (home: bigint) => homeTroopSkin(store, { game_id: 1, home, troop: TroopType.Knight });
    expect([7n, 8n].map(skinAt)).toEqual([ASPECT_KNIGHT_SKINS[3], undefined]);
  });
});

it("updates every deployed Knight of one account and keeps a reset distinct from no selection", () => {
  const skins = Object.values(ASPECT_KNIGHT_SKINS);
  let selected: number = ASPECT_KNIGHT_SKINS[2].skin;
  const store = {
    get: (model: string, key: { account?: bigint; slot?: number; skin?: number }) => {
      if (model === "EquippedSkin" && key.account === OWNER && key.slot === 1) return { skin: selected };
      if (model === "AccountSkin") return { held: skins.some(({ skin }) => skin === key.skin) };
    },
  } as never;
  const read = () =>
    [OWNER, OWNER, 98n].map((owner, index) =>
      wornTroopSkin(store, { owner, troop: TroopType.Knight, aspect: index === 0 ? 1 : 3 }),
    );
  expect(read()).toEqual([skins[1], skins[1], skins[2]]);
  selected = ASPECT_KNIGHT_SKINS[4].skin;
  expect(read()).toEqual([skins[3], skins[3], skins[2]]);
  selected = 0;
  expect(read()).toEqual([undefined, undefined, skins[2]]);
});
