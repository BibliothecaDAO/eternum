import { expect, it } from "vitest";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { aspectName, type AspectId } from "@bibliothecadao/types";
import { planDeepAttacks, readDeepEvent } from "./deep-attacks";
import { ARMIES_TICK_SECONDS, GAME_ID, PLAYER_ACCOUNT, TODAY, siteSnapshot, snapshot } from "./fixtures/shard-world";

const GUARD_HOLDER = "0x7e1";
const TEAMMATE = "0xbeef";
const GUARD_HOME = 6;
const TEAMMATE_HOME = 9;

function heldSiteWorld() {
  const timestamp = Math.floor(Date.now() / 1000);
  const bar = { amount: 120, settledAt: timestamp, day: TODAY };
  const facts = siteSnapshot(
    snapshot(bar, bar, null, [], null),
    { troops: 800, aspect: 2, lore: true, lastTick: Math.floor(timestamp / ARMIES_TICK_SECONDS) },
    timestamp,
  );
  const store = new NativeFactStore();
  store.applyFacts(facts.models.flatMap(({ model, rows }) => rows.map((row) => ({ model, ...row }))));
  const guardRealm = store.require("Structure", { game_id: GAME_ID, entity_id: GUARD_HOME });
  store.applyFacts([
    {
      model: "Structure",
      key: `0x${TEAMMATE_HOME.toString(16)}`,
      value: { ...guardRealm, entity_id: TEAMMATE_HOME, owner: TEAMMATE },
    },
    {
      model: "HomeAspect",
      key: `0x${TEAMMATE_HOME.toString(16)}`,
      value: { game_id: GAME_ID, home: TEAMMATE_HOME, aspect: 2 },
    },
  ]);
  store.setSnapshot({ gameId: GAME_ID, actor: PLAYER_ACCOUNT, complete: true, timestamp });
  const site = [...store.inGame("DeepSite", GAME_ID)].find((row) => row.aspect === 2)!;
  return { store, timestamp, site };
}

const guardFight = (siteId: bigint, timestamp: number, after: number, defender = GUARD_HOLDER) => ({
  game_id: GAME_ID,
  attacker_id: 7,
  defender_id: String(siteId),
  attacker_owner: 5,
  defender_owner: GUARD_HOME,
  winner_id: 0,
  attacker: { player: PLAYER_ACCOUNT, after: 10 },
  defender: { player: defender, after },
  timestamp,
});

const siteCapture = (siteId: bigint, timestamp: number) => ({
  game_id: GAME_ID,
  entity_id: String(siteId),
  owner: PLAYER_ACCOUNT,
  timestamp,
  story: { StructureCapturedStory: { previous_owner: GUARD_HOLDER, new_owner: PLAYER_ACCOUNT } },
});

const plan = (store: NativeFactStore, model: string, value: Record<string, unknown>) =>
  planDeepAttacks(store, [readDeepEvent(model, value)!]).map(({ kind, account, takerAspect }) => ({
    kind,
    account,
    takerAspect,
  }));

it("tells the guard holder their guard was attacked and every other member of their Aspect that the site is", () => {
  const { store, timestamp, site } = heldSiteWorld();
  expect(plan(store, "BattleEvent", guardFight(site.entity_id, timestamp, 400))).toEqual([
    { kind: "guard-attacked", account: GUARD_HOLDER, takerAspect: null },
    { kind: "aspect-site-attacked", account: TEAMMATE, takerAspect: null },
  ]);
});

it("tells the guard holder their guard fell when its troops are gone", () => {
  const { store, timestamp, site } = heldSiteWorld();
  expect(plan(store, "BattleEvent", guardFight(site.entity_id, timestamp, 0))[0]).toEqual({
    kind: "guard-fell",
    account: GUARD_HOLDER,
    takerAspect: null,
  });
});

it("names the site and the place on the map the alert opens", () => {
  const { store, timestamp, site } = heldSiteWorld();
  const [attack] = planDeepAttacks(store, [readDeepEvent("BattleEvent", guardFight(site.entity_id, timestamp, 400))!]);
  expect(attack).toMatchObject({ gameId: GAME_ID, siteId: String(site.entity_id), at: timestamp * 1000 });
  expect(attack!.siteName.length).toBeGreaterThan(0);
  expect(Number.isInteger(attack!.col) && Number.isInteger(attack!.row)).toBe(true);
});

it("tells every member of the Aspect that lost a site which Aspect took it", () => {
  const { store, timestamp, site } = heldSiteWorld();
  const taker = aspectName(1 as AspectId);
  expect(plan(store, "StoryEvent", siteCapture(site.entity_id, timestamp))).toEqual([
    { kind: "site-lost", account: GUARD_HOLDER, takerAspect: taker },
    { kind: "site-lost", account: TEAMMATE, takerAspect: taker },
  ]);
});

it("tells nobody of a fight against a beast or away from a Deep site", () => {
  const { store, timestamp, site } = heldSiteWorld();
  expect(readDeepEvent("BattleEvent", guardFight(site.entity_id, timestamp, 400, "0x0"))).toBeNull();
  expect(plan(store, "BattleEvent", guardFight(424242n, timestamp, 400))).toEqual([]);
});
