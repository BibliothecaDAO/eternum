import { guardSiteWith } from "@/testing/frontier/site-guards";
import { deepSitesInLab } from "@/testing/frontier/deep-test-read";
import { deepArmyBattleScenario, deepBattleTargetScenario, RIVAL_DEEP_ARMY } from "@/lab/game/battle-target-scenario";
import { HELD_SITE } from "@/lab/game/deep-scenario";
import { layerSitesScenario } from "@/lab/game/layer-sites-scenario";
import { chainOf } from "@/testing/frontier/facts";
import { nativeOathConstants as oaths, nativeRingConstants } from "@bibliothecadao/eternum/game-client";
import { realmSlotKey, resolveExplorerCombatTroops } from "@bibliothecadao/eternum/troop-stamina";
import { afterEach, describe, expect, it } from "vitest";
import { setBlockTimestampSource } from "@bibliothecadao/eternum";
import {
  BEASTS,
  BiomeType,
  BiomeTypeToId,
  deepSites,
  layerName,
  ResourcesIds,
  TroopTier,
  TroopType,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { nativeTilePackingConstants } from "../../../../../../../contracts/l3/world-native/schema/client.gen";
import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";
import { readDeepSiteFight, readArmyCard, readSiteCard } from "./site-card-plan";
import { attackTargetName } from "./site-marks";
import {
  blightglowRift,
  campBeside as campOffMap,
  otherArmyAt,
  placeSite,
  relicEffectFact,
  reloadSiteFacts,
} from "./site-fixture";

const campBeside = (...args: Parameters<typeof campOffMap>) => {
  const fixture = campOffMap(...args);
  placeSite(fixture.store);
  return fixture;
};

afterEach(() => setBlockTimestampSource(null));

describe("Frontier's tile card", () => {
  it("shows a camp's guard as troops and tier, its labor payout, and the exact fight from the army beside it", () => {
    const { store, site, structure, attack } = campBeside();
    const plan = readSiteCard(store, site, structure, attack({ col: 41, row: 2, alt: false }));
    expect(plan.name).toBe(BEASTS.golem.name);
    expect(plan.beast?.beast).toBe("golem");
    expect(plan.guard).toEqual({ type: TroopType.Knight, tier: TroopTier.T1, count: 1_100 });
    expect(plan.payout).toEqual({ resourceId: ResourcesIds.Labor, amount: 825, fits: 825 });
    expect(plan.attackStamina).toBe(release.definition.rules.troop_stamina_config.stamina_attack_req);
    expect(plan.fight).toEqual({ troopsLost: 726, guardLeft: 0, attacks: 1 });
  });

  it("projects the battle forecast at readyAt when short of stamina, and refuses when stamina cannot regenerate", () => {
    const { store, site, structure, attack } = campBeside("Camp", true, 0n);
    const plan = readSiteCard(store, site, structure, attack({ col: 41, row: 2, alt: false }));
    expect(plan.fight).toEqual({ troopsLost: 726, guardLeft: 0, attacks: 1 });
    expect(plan.blocked).toBeUndefined();
    expect(plan.attackStamina).toBe(release.definition.rules.troop_stamina_config.stamina_attack_req);

    const rules = store.require("SliceRules", { game_id: 1 });
    store.applyFacts([
      {
        model: "SliceRules",
        key: store.wireKeyOf("SliceRules", { game_id: 1 })!,
        value: {
          ...rules,
          troop_stamina_config: { ...rules.troop_stamina_config, stamina_gain_per_tick: 0 },
        },
      },
    ]);
    const unregenable = readSiteCard(store, site, structure, attack({ col: 41, row: 2, alt: false }));
    expect(unregenable.fight).toEqual({ refused: true });
  });

  it("forecasts an army out of reach as it would attack from beside the site, and none with no army selected", () => {
    const { store, site, structure, attack } = campBeside();
    const beside = readSiteCard(store, site, structure, attack({ col: 41, row: 2, alt: false }));
    const far = readSiteCard(store, site, structure, attack({ col: 44, row: 2, alt: false }));
    expect(beside.inReach).toBe(true);
    expect(far.inReach).toBe(false);
    // The same army, stamina and biome: the attack its Move leads to is the one beside the site.
    expect(far.fight).toEqual({ troopsLost: 726, guardLeft: 0, attacks: 1 });
    const armyless = readSiteCard(store, site, structure, null);
    expect(armyless.fight).toBeUndefined();
    expect(armyless.inReach).toBe(false);
  });

  it("distinguishes an unknown guard from an empty slot after the snapshot completes", () => {
    const { store, site, structure, attack } = campBeside("Camp", false);
    const army = attack({ col: 41, row: 2, alt: false });
    store.setSnapshot({ gameId: 1, complete: false, actor: "0x111", timestamp: 350 });
    expect(readSiteCard(store, site, structure, army)).toMatchObject({
      guard: undefined,
      fight: undefined,
    });
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
    expect(readSiteCard(store, site, structure, army)).toMatchObject({
      guard: null,
      fight: undefined,
    });
  });

  it("names a ruin by the beast its depth calls for, and pays no resource", () => {
    setBlockTimestampSource(() => 350);
    const { store, site, structure } = campBeside("Ruin");
    const plan = readSiteCard(store, site, structure, null);
    expect(plan.name).toBe(BEASTS.wyvern.name);
    expect(plan.payout).toBeNull();
    expect(plan.ruinDepth).toBe(layerName(0));
    const rift = campBeside("Rift");
    expect(readSiteCard(rift.store, rift.site, rift.structure, null).payout).toEqual({
      resourceId: ResourcesIds.Essence,
      amount: 825,
      fits: 825,
    });
  });
});

it("shows only the camp reward that fits in the home labor store", () => {
  const { store, site, structure, attack } = campBeside();
  const home = attack({ col: 41, row: 2, alt: false }).army.owner;
  const limit = BigInt(store.require("BoardRules", { game_id: 1 }).settlement_resource_cap) * RESOURCE_PRECISION_BIGINT;
  store.applyFacts([
    {
      model: "ResourceBalance",
      key: "0x79",
      value: {
        game_id: 1,
        entity_id: home,
        resource_type: ResourcesIds.Labor,
        balance: String(limit - 10n * RESOURCE_PRECISION_BIGINT),
      },
    },
  ] as never);
  const plan = readSiteCard(store, site, structure, attack({ col: 41, row: 2, alt: false }));
  expect(plan.payout).toEqual({ resourceId: ResourcesIds.Labor, amount: 825, fits: 10 });
});

it("forecasts an attack on a rival army in the open and refuses a same-Aspect ally, near or far", () => {
  const { store, attack } = campBeside();
  const other = otherArmyAt(store, 42, 2);
  store.applyFacts([
    {
      model: "TileOpt",
      key: "0x4212",
      value: {
        game_id: 1,
        col: 42,
        row: 2,
        alt: false,
        data: BigInt(BiomeTypeToId[BiomeType.Grassland]) * BigInt(nativeTilePackingConstants.BIOME_SCALE),
      },
    },
    { model: "HomeAspect", key: "0xa701", value: { game_id: 1, home: 7n, aspect: 1 } },
    { model: "HomeAspect", key: "0xa901", value: { game_id: 1, home: 9n, aspect: 2 } },
  ]);
  const rival = readArmyCard(store, other, attack({ col: 41, row: 2, alt: false }));
  expect(rival.guard).toEqual({ type: TroopType.Knight, tier: TroopTier.T1, count: 300 });
  expect(rival.blocked).toBeUndefined();
  expect(rival.inReach).toBe(true);
  expect(rival.fight).toMatchObject({ troopsLost: expect.any(Number), guardLeft: expect.any(Number) });
  expect(readArmyCard(store, other, attack({ col: 44, row: 2, alt: false }))).toMatchObject({
    blocked: undefined,
    inReach: false,
  });

  store.applyFacts([{ model: "HomeAspect", key: "0xa901", value: { game_id: 1, home: 9n, aspect: 1 } }]);
  expect(readArmyCard(store, other, attack({ col: 41, row: 2, alt: false }))).toMatchObject({
    fight: { refused: true },
    blocked: "allied",
    inReach: true,
  });
  expect(readArmyCard(store, other, attack({ col: 44, row: 2, alt: false }))).toMatchObject({
    fight: { refused: true },
    blocked: "allied",
  });
});

it("forecasts the deep-army-battle lab scenario through one complete battle without guard protection", () => {
  const scenario = deepArmyBattleScenario();
  const { store, startsAt } = scenario;
  setBlockTimestampSource(() => startsAt);
  const own = () => store.require("ExplorerTroops", { game_id: 1, explorer_id: 201n });
  const rival = () => store.require("ExplorerTroops", { game_id: 1, explorer_id: RIVAL_DEEP_ARMY });

  const first = readArmyCard(store, rival(), { army: own(), timestamp: startsAt });
  expect(first).toMatchObject({ inReach: true, blocked: undefined, fight: { troopsLost: 554, guardLeft: 0 } });

  store.applyFacts(
    scenario
      .answer(
        { kind: "Battle", fields: { attacker_id: "201", defender_id: String(RIVAL_DEEP_ARMY) }, span: [] },
        store,
        startsAt,
      )
      .filter(({ model }) => model !== "BattleEvent") as never,
  );
  expect(own().troops.count).toBe(446n * RESOURCE_PRECISION_BIGINT);
  expect(rival().troops.count).toBe(0n);
});

it("says a straggler takes half of its own first troops off the standing Deep Shadow, and nothing once that is beaten", () => {
  const chain = chainOf(layerSitesScenario(0.5));
  const worthOf = (entity_id: bigint, atDawn?: bigint) => {
    const site = chain.require("ExpeditionSite", { game_id: 1, entity_id });
    const structure = chain.require("Structure", { game_id: 1, entity_id });
    return readSiteCard(chain, atDawn === undefined ? site : { ...site, initial_guard_count: atDawn }, structure, null)
      .straggler;
  };
  expect(worthOf(970n, 1_001n * RESOURCE_PRECISION_BIGINT)).toEqual({
    shadowCut: 500,
    sitesPerRelic: nativeRingConstants.STRAGGLERS_PER_RELIC,
  });
  expect(worthOf(960n)).toBeUndefined();

  const [standing] = chain.inGame("DeepShadow", 1);
  chain.applyFacts([
    { model: "DeepShadow", key: chain.wireKeyOf("DeepShadow", standing)!, value: { ...standing, beaten: true } },
  ]);
  expect(worthOf(970n)).toEqual({ shadowCut: undefined, sitesPerRelic: nativeRingConstants.STRAGGLERS_PER_RELIC });
});

it("says a band holds an Oath, as the contract offers a pick on its clear, and a herd of the same size none", () => {
  const { store, site, structure, attack } = campBeside("Beasts");
  const own = attack({ col: 41, row: 2, alt: false });
  expect(readSiteCard(store, site, structure, own)).toMatchObject({ holdsOath: false, name: BEASTS.cyclops.name });
  guardSiteWith(store, { category: "Archer" });
  expect(readSiteCard(store, site, structure, own)).toMatchObject({
    holdsOath: true,
    payout: null,
    name: BEASTS.wraith.name,
  });
});

it("names a beasts site by its kind alone, with no pay and no Oath, until its guard arrives", () => {
  const { store, site, structure, attack } = campBeside("Beasts", false);
  const own = attack({ col: 41, row: 2, alt: false });
  expect(readSiteCard(store, site, structure, own)).toMatchObject({
    name: attackTargetName("Beasts"),
    beast: undefined,
    payout: undefined,
    holdsOath: false,
  });
});

it("shows a herd's wheat from initial guards as its resource payout", () => {
  const { store, site, structure, attack } = campBeside("Beasts");
  const own = attack({ col: 41, row: 2, alt: false });
  const limit = BigInt(store.require("BoardRules", { game_id: 1 }).settlement_resource_cap) * RESOURCE_PRECISION_BIGINT;
  store.applyFacts([
    {
      model: "ResourceBalance",
      key: store.wireKeyOf("ResourceBalance", {
        game_id: 1,
        entity_id: own.army.owner,
        resource_type: ResourcesIds.Wheat,
      })!,
      value: {
        game_id: 1,
        entity_id: own.army.owner,
        resource_type: ResourcesIds.Wheat,
        balance: limit - 10_000_000_000n,
      },
    },
  ]);
  const plan = readSiteCard(store, site, structure, own);
  expect(plan.payout).toEqual({ resourceId: ResourcesIds.Wheat, amount: 750, fits: 10 });
});

describe("the recorded Blightglow Rift under Frontier's current combat rules", () => {
  const card = (troops: bigint, guardStamina: bigint, armyStamina = 100n) => {
    const { store, site, structure, attack } = blightglowRift({ troops, guardStamina, armyStamina });
    return readSiteCard(store, site, structure, attack({ col: 41, row: 2, alt: false }));
  };

  it("forecasts the rested guard with the same formula as a field army", () => {
    const plan = card(794n, 120n);
    expect(plan.guard).toEqual({ type: TroopType.Archer, tier: TroopTier.T1, count: 1_400 });
    expect(plan.attackStamina).toBe(release.definition.rules.troop_stamina_config.stamina_attack_req);
    expect(plan.fight).toEqual({ troopsLost: 794, guardLeft: 868 });
  });

  it("keeps the guard's damage at full strength with an exhausted defender", () => {
    expect(card(793n, 0n).fight).toEqual({ troopsLost: 793, guardLeft: 869 });
  });

  it("projects the battle forecast when below attack stamina and matches the fight once ready", () => {
    const cost = BigInt(release.definition.rules.troop_stamina_config.stamina_attack_req);
    const short = card(794n, 120n, cost - 1n);
    expect(short.fight).toEqual({ troopsLost: 794, guardLeft: 868, assumesRefill: true });
    expect(card(794n, 120n, cost).fight).toEqual({ troopsLost: 794, guardLeft: 868 });
  });
});

it("forecasts Blade and Ward at the attack second and drops them exactly at expiry", () => {
  const { store, site, structure, attack } = campBeside();
  const action = attack({ col: 41, row: 2, alt: false });
  const read = (timestamp: number) => readSiteCard(store, site, structure, { ...action, timestamp });
  expect(read(350)).toMatchObject({ fight: { troopsLost: 726, guardLeft: 0 }, payout: { amount: 825 } });
  store.applyFacts([relicEffectFact("Blade"), relicEffectFact("Ward")]);
  expect(read(379)).toMatchObject({
    fight: { troopsLost: 654, guardLeft: 0 },
    payout: { amount: 825 },
  });
  expect(read(380)).toMatchObject({ fight: { troopsLost: 726, guardLeft: 0 }, payout: { amount: 825 } });
  expect(action.army.troops.boosts.incr_damage_dealt_percent_num).toBe(0);
  expect(action.army.troops.boosts.decr_damage_gotten_percent_num).toBe(0);
});

it("clips a camp's pay to what its home can still store", () => {
  const { store, site, structure, attack } = campBeside();
  const action = attack({ col: 41, row: 2, alt: false });
  const limit = BigInt(store.require("BoardRules", { game_id: 1 }).settlement_resource_cap) * RESOURCE_PRECISION_BIGINT;
  const keys = { game_id: 1, entity_id: action.army.owner, resource_type: ResourcesIds.Labor };
  store.applyFacts([
    { model: "ResourceBalance", key: "0x79", value: { ...keys, balance: limit - 500n * RESOURCE_PRECISION_BIGINT } },
  ]);
  expect(readSiteCard(store, site, structure, action).payout).toEqual({
    resourceId: ResourcesIds.Labor,
    amount: 825,
    fits: 500,
  });
});

it("pays Rage's share more on a camp the attacker clears", () => {
  const holdRage = (store: ReturnType<typeof campBeside>["store"]) => {
    const key = { game_id: 1, explorer_id: 201n };
    const progress = store.require("ArmyProgress", key);
    store.applyFacts([
      {
        model: "ArmyProgress",
        key: store.wireKeyOf("ArmyProgress", key)!,
        value: { ...progress, oaths: 1 << (oaths.RAGE - 1) },
      },
    ]);
  };
  const { store, site, structure, attack } = campBeside();
  const action = attack({ col: 41, row: 2, alt: false });
  expect(readSiteCard(store, site, structure, action).payout).toMatchObject({ amount: 825 });
  holdRage(store);
  expect(readSiteCard(store, site, structure, action).payout).toMatchObject({
    resourceId: ResourcesIds.Labor,
    amount: 1_031.25,
  });
});

it("doubles the payout with Perfection only when no troops fall", () => {
  const { store, site, structure, attack } = campBeside();
  const action = attack({ col: 41, row: 2, alt: false });
  const armyKey = { game_id: 1, explorer_id: 201n };
  store.applyFacts([
    {
      model: "ArmyProgress",
      key: store.wireKeyOf("ArmyProgress", armyKey)!,
      value: { ...store.require("ArmyProgress", armyKey), oaths: 1 << (oaths.PERFECTION - 1) },
    },
  ]);
  expect(readSiteCard(store, site, structure, action)).toMatchObject({
    fight: { troopsLost: 726, guardLeft: 0 },
    payout: { amount: 825 },
  });
  const guardKey = { game_id: 1, structure_id: structure.entity_id, slot: 0 };
  const guard = store.require("Guard", guardKey);
  store.applyFacts([
    {
      model: "Guard",
      key: store.wireKeyOf("Guard", guardKey)!,
      value: { ...guard, troops: { ...guard.troops, count: 10n * RESOURCE_PRECISION_BIGINT } },
    },
  ]);
  expect(readSiteCard(store, site, structure, action)).toMatchObject({
    fight: { troopsLost: 5, guardLeft: 0 },
    payout: { amount: 825 },
  });
  const archers = store.require("ExplorerTroops", armyKey);
  store.applyFacts([
    {
      model: "ExplorerTroops",
      key: store.wireKeyOf("ExplorerTroops", armyKey)!,
      value: { ...archers, troops: { ...archers.troops, category: "Archer" } },
    },
  ]);
  expect(readSiteCard(store, site, structure, attack({ col: 41, row: 2, alt: false }))).toMatchObject({
    fight: { troopsLost: 0, guardLeft: 0 },
    payout: { amount: 1650 },
  });
});

it("keeps the forecast and eligible rewards unknown until missing effects are known absent", () => {
  const { store, site, structure, attack } = campBeside();
  const action = attack({ col: 41, row: 2, alt: false });
  store.setSnapshot({ gameId: 1, complete: false, actor: "0x111", timestamp: 350 });
  expect(readSiteCard(store, site, structure, action)).toMatchObject({
    fight: undefined,
    payout: undefined,
  });
  store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
  expect(readSiteCard(store, site, structure, action)).toMatchObject({
    fight: { troopsLost: 726, guardLeft: 0 },
    payout: { amount: 825 },
  });
});

it("applies active relics to a slot army without modifying stored troop boosts", () => {
  const { store, attack } = campBeside();
  const { army } = attack({ col: 41, row: 2, alt: false });
  const slotKeys = realmSlotKey(army, 0);
  const slotArmy = { ...army, troops: { ...army.troops, stamina: { Slot: 0 } } };
  store.applyFacts([
    { model: "ExplorerTroops", key: store.wireKeyOf("ExplorerTroops", army)!, value: slotArmy },
    {
      model: "RealmSlot",
      key: store.wireKeyOf("RealmSlot", slotKeys)!,
      value: {
        ...slotKeys,
        explorer_id: army.explorer_id,
        stamina: { amount: 100n, settled_at: 350n, remainder: 0 },
        day: 0,
        refills: 0,
        oaths: 0,
      },
    },
    relicEffectFact("Blade"),
    relicEffectFact("Ward"),
  ]);
  const current = store.require("ExplorerTroops", army);
  expect(resolveExplorerCombatTroops(store, current, 379)?.boosts).toMatchObject({
    incr_damage_dealt_percent_num: 1000,
    decr_damage_gotten_percent_num: 500,
  });
  expect(resolveExplorerCombatTroops(store, current, 380)?.boosts).toMatchObject({
    incr_damage_dealt_percent_num: 0,
    decr_damage_gotten_percent_num: 0,
  });
  expect(current.troops.boosts.incr_damage_dealt_percent_num).toBe(0);
});

it("keeps the exact forecast through a last-target update and a fresh snapshot", () => {
  const { store, site, structure, attack } = campBeside();
  const key = { game_id: 1, explorer_id: 201n };
  const combat = store.require("ArmyCombat", key);
  const wireKey = store.wireKeyOf("ArmyCombat", key)!;
  const army = attack({ col: 41, row: 2, alt: false });
  store.applyFacts([{ model: "ArmyCombat", key: wireKey, value: { ...combat, last_target: 0n } }]);
  expect(readSiteCard(store, site, structure, army).fight).toEqual({ troopsLost: 726, guardLeft: 0, attacks: 1 });
  store.applyFacts([{ model: "ArmyCombat", key: wireKey, value: { ...combat, last_target: site.entity_id } }]);
  expect(readSiteCard(store, site, structure, army).fight).toEqual({ troopsLost: 726, guardLeft: 0, attacks: 1 });
  const restored = reloadSiteFacts(store);
  restored.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
  expect(readSiteCard(restored, site, structure, army).fight).toEqual({ troopsLost: 726, guardLeft: 0, attacks: 1 });
});

it("forecasts a Knight garrison exactly as a beast of the same troops", () => {
  const { store, startsAt } = deepBattleTargetScenario();
  setBlockTimestampSource(() => startsAt);
  const key = { game_id: 1, explorer_id: 201n };
  const army = store.require("ExplorerTroops", key);
  const attack = { army, timestamp: startsAt };
  const heldKind = deepSites.find(({ key }) => key === HELD_SITE)!.id;
  const held = () => deepSitesInLab(store, startsAt, 1).find(({ kind }) => kind === heldKind)!;
  expect(readDeepSiteFight(store, held(), attack)?.result).toEqual({ troopsLost: 554, guardLeft: 0 });
  const site = held();
  const garrison = store.require("GarrisonSlot", { game_id: 1, structure_id: site.id, slot: site.garrisons[0]!.slot });
  const deepSite = store.require("DeepSite", { game_id: 1, entity_id: site.id });
  const owner = store.require("Structure", { game_id: 1, entity_id: site.id });
  store.applyFacts([
    { model: "GarrisonSlot", key: store.wireKeyOf("GarrisonSlot", garrison)!, value: null },
    { model: "Guard", key: store.wireKeyOf("Guard", garrison)!, value: null },
    { model: "DeepSite", key: store.wireKeyOf("DeepSite", deepSite)!, value: { ...deepSite, aspect: 0 } },
    { model: "Structure", key: store.wireKeyOf("Structure", owner)!, value: { ...owner, owner: 0n } },
    {
      model: "Guard",
      key: "0x100",
      value: {
        game_id: 1,
        structure_id: site.id,
        slot: 0,
        destroyed_tick: 0,
        oaths: 0,
        troops: { ...army.troops, category: "Knight" },
      },
    },
  ]);
  expect(readDeepSiteFight(store, held(), attack)?.result).toEqual({ troopsLost: 554, guardLeft: 0 });
  const combat = store.require("ArmyCombat", key);
  store.applyFacts([
    { model: "ArmyCombat", key: store.wireKeyOf("ArmyCombat", key)!, value: { ...combat, last_target: site.id } },
  ]);
  expect(readDeepSiteFight(store, held(), attack)?.result).toEqual({ troopsLost: 554, guardLeft: 0 });
});
