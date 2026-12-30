import { DAYS_PER_BAG, seasonSeconds } from "@bibliothecadao/eternum";
import { deepCenter, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { aspects, ordersOfAspect, type AspectId, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { deepScenario } from "./deep-scenario";
import { boonDayFacts } from "./boon-scenario";
import { spireScenario } from "./spire-scenario";
import { LAB_LINKED_WALLET, wire, type LabScenario } from "@/testing/frontier/facts";
import { labQuestRulesFact } from "./quest-scenario";
import type { GameSyncFact } from "@bibliothecadao/eternum/game-sync";
import { frontierSeasonOnePreset } from "../../../../../config/source/frontier/season-one";

/** Confirmed race facts on the shared Deep; the production Season surface reads the same snapshot after reconnect. */
export function raceScenario(finished = false): LabScenario {
  const scenario = deepScenario();
  const { store, startsAt } = scenario;
  const game = store.require("GameRegistry", { game_id: 1 });
  const homes = [...store.inGame("HomeAspect", 1)].filter((row) => row.aspect === 1);
  const center = deepCenter(store.require("SettlementRules", { game_id: 1 }).spacing);
  const rules = raceGoal();
  const heights = [52_000, finished ? rules.height : 64_000, 28_000, 9_000];
  const facts: GameSyncFact[] = [
    raceGoalFact(),
    {
      model: "AspectMembers",
      key: store.wireKeyOf("AspectMembers", { game_id: 1, aspect: 1 }) ?? "0xa501",
      value: { game_id: 1, aspect: 1, members: homes.length },
    },
    labQuestRulesFact("0xa505"),
    {
      model: "AltarMinutes",
      key: "0xa502",
      value: { game_id: 1, aspect: 1, traveller: 300, hunter: 600, worker: 0, warrior: 0 },
    },
    ...boonDayFacts(store, 1, 1, { boon: "Traveller" }),
  ];
  aspects.forEach((aspect, index) => {
    facts.push({
      model: "AspectHyperstructure",
      key: `0xa51${aspect.id}`,
      value: wire({ game_id: 1, aspect: aspect.id, height: heights[index]! }),
    });
  });
  homes.forEach((home, index) =>
    facts.push({
      model: "RaceMember",
      key: `0xa54${index}`,
      value: wire({
        game_id: 1,
        entity_id: home.home,
        glory: BigInt(index === 0 ? 1250 : 3750) * RESOURCE_PRECISION_BIGINT,
        contribution: BigInt(index === 0 ? 13_000 : 39_000) * RESOURCE_PRECISION_BIGINT,
      }),
    }),
  );
  const slice = store.require("SliceRules", { game_id: 1 });
  const end =
    game.start_main_at + BigInt(seasonSeconds(Number(rules.season_days) / DAYS_PER_BAG, slice.day_unit_seconds));
  const tick = slice.tick_config.armies_tick_in_seconds;
  const ended_at = finished ? (BigInt(startsAt) / tick + 1n) * tick : end;
  const now = finished ? Number(ended_at) + 1 : startsAt;
  facts.push({
    model: "GameRegistry",
    key: store.wireKeyOf("GameRegistry", { game_id: 1 })!,
    value: wire({ ...game, scheduled_end_at: end, end_at: ended_at }),
  });
  if (finished)
    facts.push({
      model: "RaceResult",
      key: "0xa550",
      value: wire({ game_id: 1, winner: 2, ended_at, scheduled_end_at: end }),
    });
  facts.push(...rivalMembers(store.require("Structure", { game_id: 1, entity_id: homes[0]!.home })));
  store.applyFacts(facts);
  return {
    ...scenario,
    startsAt: now,
    opensOn: { col: center.col, row: center.row },
    scoped: true,
    wallet: LAB_LINKED_WALLET,
    history: battleHistory(now, center),
  };
}

const FINISH_WRITTEN_AFTER_MS = 30_000;

export function finishingRaceScenario(aspect: AspectId): LabScenario {
  const scenario = raceScenario();
  const { store } = scenario;
  const game = store.require("GameRegistry", { game_id: 1 });
  const winner = { game_id: 1, aspect };
  const site = spireScenario().opensOn;
  const ended_at = BigInt(scenario.startsAt + FINISH_WRITTEN_AFTER_MS / 1000);
  const finish = () =>
    window.__labChain?.writeBlock([
      {
        model: "AspectHyperstructure",
        key: store.wireKeyOf("AspectHyperstructure", winner)!,
        value: wire({ ...winner, height: raceGoal().height }),
      },
      {
        model: "GameRegistry",
        key: store.wireKeyOf("GameRegistry", { game_id: 1 })!,
        value: wire({ ...game, end_at: ended_at }),
      },
      {
        model: "RaceResult",
        key: "0xa550",
        value: wire({ game_id: 1, winner: aspect, ended_at, scheduled_end_at: game.scheduled_end_at }),
      },
    ]);
  return {
    ...scenario,
    opensOn: { col: site.col + 3, row: site.row - 2 },
    startDevice: () => void window.setTimeout(finish, FINISH_WRITTEN_AFTER_MS),
  };
}

interface RacingHome {
  home: number;
  aspect: AspectId;
  glory: number;
}

export const raceBetween = (homes: readonly RacingHome[]): GameSyncFact[] => [
  raceGoalFact(),
  ...aspects.flatMap(({ id }): GameSyncFact[] => [
    { model: "AspectHyperstructure", key: `0xa51${id}`, value: { game_id: 1, aspect: id, height: 1_000 * id } },
    {
      model: "AspectMembers",
      key: `0xa5a${id}`,
      value: { game_id: 1, aspect: id, members: homes.filter(({ aspect }) => aspect === id).length },
    },
  ]),
  ...homes.flatMap(({ home, aspect, glory }, index): GameSyncFact[] => [
    { model: "HomeAspect", key: `0xa58${index}`, value: { game_id: 1, home: String(home), aspect } },
    {
      model: "RaceMember",
      key: `0xa59${index}`,
      value: wire({
        game_id: 1,
        entity_id: home,
        glory: BigInt(glory) * RESOURCE_PRECISION_BIGINT,
        contribution: BigInt(glory) * RESOURCE_PRECISION_BIGINT,
      }),
    },
  ]),
];

export const raceGoalFact = (): GameSyncFact => ({ model: "RaceGoal", key: "0xa500", value: wire(raceGoal()) });

export const raceGoal = (): NativeRows["RaceGoal"] => ({
  game_id: 1,
  season_days: BigInt(frontierSeasonOnePreset.race.seasonDays),
  height: frontierSeasonOnePreset.race.height,
});

/** The fiftieth day ends with all four monuments unfinished; the recorded result has no winner. */
export function expiredRaceScenario(): LabScenario {
  const scenario = raceScenario();
  const { store } = scenario;
  const game = store.require("GameRegistry", { game_id: 1 });
  const end = game.scheduled_end_at;
  store.applyFacts([
    {
      model: "GameRegistry",
      key: store.wireKeyOf("GameRegistry", { game_id: 1 })!,
      value: wire({ ...game, scheduled_end_at: end, end_at: end, settled: true }),
    },
    {
      model: "RaceResult",
      key: "0xa550",
      value: wire({ game_id: 1, winner: null, ended_at: end, scheduled_end_at: end }),
    },
  ] as never);
  return { ...scenario, startsAt: Number(end) + 1 };
}

const RIVAL_HOME = 11n;
const SITE = 800n;

const RIVALS = [
  { home: RIVAL_HOME, aspect: 2, glory: 2100, realm: 412 },
  { home: 12n, aspect: 2, glory: 640, realm: 1033 },
  { home: 13n, aspect: 3, glory: 1800, realm: 2671 },
  { home: 14n, aspect: 3, glory: 90, realm: 5120 },
  { home: 15n, aspect: 4, glory: 980, realm: 7004 },
] as const;

function rivalMembers(model: NativeRows["Structure"]): GameSyncFact[] {
  const counts = new Map<number, number>();
  for (const { aspect } of RIVALS) counts.set(aspect, (counts.get(aspect) ?? 0) + 1);
  return [
    ...RIVALS.flatMap(({ home, aspect, glory, realm }, index): GameSyncFact[] => [
      {
        model: "Structure",
        key: `0xa57${index}`,
        value: wire({
          ...model,
          entity_id: home,
          owner: `0x${(0x333n + BigInt(index)).toString(16)}`,
          metadata: {
            ...model.metadata,
            realm_id: realm,
            order: ordersOfAspect(aspect as AspectId)[index % 4]!.orderId,
          },
        }),
      },
      { model: "HomeAspect", key: `0xa58${index}`, value: { game_id: 1, home: String(home), aspect } },
      {
        model: "RaceMember",
        key: `0xa59${index}`,
        value: wire({
          game_id: 1,
          entity_id: home,
          glory: BigInt(glory) * RESOURCE_PRECISION_BIGINT,
          contribution: BigInt(glory) * RESOURCE_PRECISION_BIGINT,
        }),
      },
    ]),
    ...[...counts].map(
      ([aspect, members]): GameSyncFact => ({
        model: "AspectMembers",
        key: `0xa5a${aspect}`,
        value: { game_id: 1, aspect, members },
      }),
    ),
  ];
}

/**
 * The Aspect's fights as Herald holds them, in the shapes the contract emits (BattleEvent): owners are homes, a site's
 * beast is owner 0, and winner_id is what each emitter writes (the winning home, or the site on a lost guard attack).
 * Newest first: 120 fights on the surface, then the Deep's: a win that wipes its rival, a lost guard attack, a standoff,
 * a mutual wipe-out, and an attack on the day's beast.
 */
function battleHistory(now: number, center: { col: number; row: number }) {
  const players: Record<string, string> = { "7": "0x111", "9": "0x222", "11": "0x333", "0": "0x0" };
  const deep = { x: center.col + 15, y: center.row, alt: false };
  const surface = { x: 12, y: 12, alt: false };
  const side = (home: string, before: number, after: number) => ({
    player: players[home],
    category: "Knight",
    tier: "T1",
    before: `0x${(BigInt(before) * RESOURCE_PRECISION_BIGINT).toString(16)}`,
    after: `0x${(BigInt(after) * RESOURCE_PRECISION_BIGINT).toString(16)}`,
    roll: 0,
  });
  let at = now;
  const fight = (
    coord: typeof deep,
    attacker: [string, number, number],
    defender: [string, number, number],
    winner: bigint,
  ) => ({
    block_number: 1_000 + (now - at),
    transaction_index: 0,
    event_index: 0,
    game_id: "1",
    model: "BattleEvent",
    transaction_hash: `0x${(0xb00 + (now - (at -= 1))).toString(16)}`,
    value: {
      version: 2,
      game_id: "0x1",
      attacker_id: "0xa",
      defender_id: "0xb",
      attacker_owner: attacker[0],
      defender_owner: defender[0],
      winner_id: `0x${winner.toString(16)}`,
      coord,
      attacker: side(...attacker),
      defender: side(...defender),
      timestamp: `0x${at.toString(16)}`,
    },
  });
  return [
    ...Array.from({ length: 120 }, () => fight(surface, ["7", 100, 90], ["0", 300, 250], 7n)),
    fight(deep, ["7", 100, 80], ["11", 60, 0], 7n),
    fight(deep, ["9", 100, 0], ["11", 60, 20], SITE),
    fight(deep, ["7", 100, 70], ["11", 60, 30], 0n),
    fight(deep, ["9", 50, 0], ["11", 50, 0], 0n),
    fight(deep, ["7", 100, 90], ["0", 10_000, 9_000], 7n),
  ];
}
