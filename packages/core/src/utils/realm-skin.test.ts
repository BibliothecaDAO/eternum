import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nativeIdentifiers } from "../../../../contracts/l3/world-native/schema/client.gen";
import {
  accountSkins,
  DRAWN_REALM_SKINS,
  equippedRealmSkin,
  holdsRealmSkin,
  realmAspect,
  realmOrderAspect,
  REALM_SKIN_FAMILIES,
  realmShowsWonder,
  realmWornSkinFamily,
  showsWonder,
  wornRealmSkinFamily,
} from "./realm-skin";

const {
  DEFAULT_REALM_SKIN,
  BASE_REALM_SKIN,
  SEASON_ONE_REALM_SKIN,
  WONDER_REALM_SKIN,
  DEVCON_REALM_SKIN,
  GOLDEN_DEVCON_REALM_SKIN,
  STARKNET_REALM_SKIN,
} = REALM_SKIN_FAMILIES;

const realm = (hasWonder: boolean, order = 1, owner = 99n) =>
  ({
    game_id: 1,
    entity_id: 7n,
    owner,
    metadata: { has_wonder: hasWonder, order },
  }) as Parameters<typeof realmShowsWonder>[1];
const holding = (hasWonder: boolean, skins: readonly number[] = [], aspect: number | null = null) => ({
  hasWonder,
  skins,
  aspect,
});
const storeWith = (
  family: number | undefined,
  { devModeOn = false, skins = [], aspect }: { devModeOn?: boolean; skins?: readonly number[]; aspect?: number } = {},
) => ({
  get: (
    model: string,
    key: { game_id?: number; entity_id?: bigint; home?: bigint; account?: bigint; skin?: number },
  ) => {
    if (model === "RealmSkin" && key.game_id === 1 && key.entity_id === 7n && family !== undefined)
      return { game_id: 1, entity_id: 7n, family };
    if (model === "GameRegistry" && key.game_id === 1) return { game_id: 1, dev_mode_on: devModeOn };
    if (model === "HomeAspect" && key.game_id === 1 && key.home === 7n && aspect !== undefined)
      return { game_id: 1, home: 7n, aspect };
    if (model === "AccountSkin" && key.game_id === undefined && key.account === 99n && skins.includes(key.skin!))
      return { account: 99n, skin: key.skin, held: true };
    return undefined;
  },
});

describe("the families a realm holds, as the chain decides them", () => {
  it("matches the contract's vectors for every held skin, Aspect, Wonder, dev unlock and family", () => {
    const fields = readFileSync(
      new URL("../../../../contracts/l3/world-native/tests/fixtures/realm-skin-holds.txt", import.meta.url),
      "utf8",
    )
      .trim()
      .split(/\s+/)
      .map(Number);
    expect(fields).toHaveLength(1920);
    while (fields.length) {
      const [accountHeld, aspect, wonder, devUnlocked, family, held] = fields.splice(0, 6) as [
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      const state = {
        skins: accountHeld === 1 ? [family] : [],
        aspect,
        hasWonder: wonder === 1,
        devUnlocked: devUnlocked === 1,
      };
      expect(holdsRealmSkin(state, family), `${accountHeld} ${aspect} ${wonder} ${devUnlocked} ${family}`).toBe(
        held === 1,
      );
    }
  });

  it("reads the skins an account holds from its own rows, whatever the game", () => {
    const store = storeWith(undefined, { skins: [STARKNET_REALM_SKIN, SEASON_ONE_REALM_SKIN] }) as never;
    expect(accountSkins(store, 99n)).toEqual([SEASON_ONE_REALM_SKIN, STARKNET_REALM_SKIN]);
    expect(accountSkins(store, 98n)).toEqual([]);
  });

  it("reads the army skins an account holds, which no Realm wears", () => {
    const skins = Object.values(nativeIdentifiers.armySkin);
    expect(accountSkins(storeWith(undefined, { skins }) as never, 99n)).toEqual(skins);
    for (const family of skins) {
      const store = storeWith(family, { skins, devModeOn: true, aspect: 2 }) as never;
      expect(realmWornSkinFamily(store, realm(false))).toBe(BASE_REALM_SKIN);
    }
  });
});

describe("the family a realm wears, which the game draws", () => {
  it("wears its Wonder by default when it holds one, else the base skin", () => {
    expect(wornRealmSkinFamily(holding(true), DEFAULT_REALM_SKIN)).toBe(WONDER_REALM_SKIN);
    expect(wornRealmSkinFamily(holding(false), DEFAULT_REALM_SKIN)).toBe(BASE_REALM_SKIN);
  });

  it("wears an account's best skin until its owner chooses, and only a skin the account holds", () => {
    const both = { skins: [DEVCON_REALM_SKIN, GOLDEN_DEVCON_REALM_SKIN] };
    const goldenAlone = { skins: [GOLDEN_DEVCON_REALM_SKIN] };
    const regularAlone = { skins: [DEVCON_REALM_SKIN] };
    const bunker = { skins: [STARKNET_REALM_SKIN] };
    const worn = (family: number, held: { skins: number[] }, owner = 99n) =>
      realmWornSkinFamily(storeWith(family, held) as never, realm(false, 1, owner));
    expect(worn(DEFAULT_REALM_SKIN, both)).toBe(GOLDEN_DEVCON_REALM_SKIN);
    expect(worn(DEVCON_REALM_SKIN, both)).toBe(DEVCON_REALM_SKIN);
    expect(worn(DEVCON_REALM_SKIN, goldenAlone)).toBe(GOLDEN_DEVCON_REALM_SKIN);
    expect(worn(GOLDEN_DEVCON_REALM_SKIN, regularAlone)).toBe(DEVCON_REALM_SKIN);
    expect(worn(STARKNET_REALM_SKIN, bunker)).toBe(STARKNET_REALM_SKIN);
    expect(worn(STARKNET_REALM_SKIN, bunker, 98n)).toBe(BASE_REALM_SKIN);
    expect(
      wornRealmSkinFamily(holding(false, [SEASON_ONE_REALM_SKIN, GOLDEN_DEVCON_REALM_SKIN], 2), DEFAULT_REALM_SKIN),
    ).toBe(SEASON_ONE_REALM_SKIN);
  });

  it("unlocks every drawn skin on dev games when explicitly equipped without overriding default order on prod or dev", () => {
    const ordinary = realm(false, 2, 99n);
    expect(realmWornSkinFamily(storeWith(DEFAULT_REALM_SKIN, { devModeOn: true }) as never, ordinary)).toBe(
      BASE_REALM_SKIN,
    );
    for (const family of DRAWN_REALM_SKINS) {
      expect(realmWornSkinFamily(storeWith(family, { devModeOn: true }) as never, ordinary)).toBe(family);
      expect(realmWornSkinFamily(storeWith(family) as never, ordinary)).toBe(BASE_REALM_SKIN);
    }
  });

  it("wears the family its owner equipped while it holds it and the game draws it, else the default", () => {
    expect(wornRealmSkinFamily(holding(true), BASE_REALM_SKIN)).toBe(BASE_REALM_SKIN);
    expect(wornRealmSkinFamily(holding(false), WONDER_REALM_SKIN)).toBe(BASE_REALM_SKIN);
    expect(wornRealmSkinFamily(holding(true), SEASON_ONE_REALM_SKIN)).toBe(WONDER_REALM_SKIN);
  });

  it("reads the equipped family from the realm's RealmSkin row, the default order without one", () => {
    expect(equippedRealmSkin(storeWith(undefined) as never, realm(true))).toBe(DEFAULT_REALM_SKIN);
    expect(
      [undefined, BASE_REALM_SKIN, WONDER_REALM_SKIN].map((family) =>
        realmShowsWonder(storeWith(family) as never, realm(true)),
      ),
    ).toEqual([true, false, true]);
  });

  it("wears Season 1 while the account holds it and the realm has an Aspect, else the default", () => {
    const held = { skins: [SEASON_ONE_REALM_SKIN] };
    const worn = (family: number, options: { skins?: number[] }, hasWonder = false, order = 1) =>
      realmWornSkinFamily(storeWith(family, options) as never, realm(hasWonder, order));
    expect(worn(DEFAULT_REALM_SKIN, held)).toBe(SEASON_ONE_REALM_SKIN);
    expect(worn(SEASON_ONE_REALM_SKIN, held)).toBe(SEASON_ONE_REALM_SKIN);
    expect(worn(SEASON_ONE_REALM_SKIN, held, false, 0)).toBe(BASE_REALM_SKIN);
    expect(worn(SEASON_ONE_REALM_SKIN, {})).toBe(BASE_REALM_SKIN);
    expect(worn(BASE_REALM_SKIN, held)).toBe(BASE_REALM_SKIN);
    expect(worn(DEFAULT_REALM_SKIN, held, true, 3)).toBe(WONDER_REALM_SKIN);
    expect(showsWonder(holding(true, [SEASON_ONE_REALM_SKIN], 3), SEASON_ONE_REALM_SKIN)).toBe(false);
    expect(showsWonder(holding(true, [], 3), SEASON_ONE_REALM_SKIN)).toBe(true);
    expect(realmShowsWonder(storeWith(SEASON_ONE_REALM_SKIN, held) as never, realm(true, 3))).toBe(false);
    expect(realmShowsWonder(storeWith(SEASON_ONE_REALM_SKIN) as never, realm(true, 3))).toBe(true);
  });

  it("reads HomeAspect ahead of legacy order and falls back to order when HomeAspect is absent", () => {
    const storeWithAspect = (aspect?: number, skins: number[] = []) => storeWith(undefined, { aspect, skins });
    const unaligned = realm(true, 0);
    expect(realmOrderAspect(0, 3)).toBe(3);
    expect(realmOrderAspect(1, 3)).toBe(3);
    expect(realmOrderAspect(1, null)).toBe(1);
    expect(realmOrderAspect(0, null)).toBeNull();
    expect(realmAspect(storeWithAspect(3) as never, unaligned)).toBe(3);
    expect(realmAspect(storeWithAspect(undefined) as never, unaligned)).toBeNull();
    expect(realmAspect(storeWithAspect(undefined) as never, realm(true, 1))).toBe(1);
    expect(realmWornSkinFamily(storeWithAspect(3, [SEASON_ONE_REALM_SKIN]) as never, realm(false, 0))).toBe(
      SEASON_ONE_REALM_SKIN,
    );
  });
});

it("overrides old Realm rows for all homes of the selected account, even after reset", () => {
  let skin: number = DEVCON_REALM_SKIN;
  const store = {
    get: (model: string, key: { account?: bigint; slot?: number }) => {
      if (model === "EquippedSkin" && key.account === 99n && key.slot === 0) return { skin };
      if (model === "RealmSkin") return { family: BASE_REALM_SKIN };
    },
  } as never;
  const read = () =>
    [realm(false), { ...realm(false), game_id: 2, entity_id: 8n }, realm(false, 1, 98n)].map((home) =>
      equippedRealmSkin(store, home),
    );
  expect(read()).toEqual([DEVCON_REALM_SKIN, DEVCON_REALM_SKIN, BASE_REALM_SKIN]);
  skin = DEFAULT_REALM_SKIN;
  expect(read()).toEqual([DEFAULT_REALM_SKIN, DEFAULT_REALM_SKIN, BASE_REALM_SKIN]);
});
