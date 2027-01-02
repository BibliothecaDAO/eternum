import { gzipSync } from "node:zlib";
import { CairoCustomEnum, CairoOption, CairoOptionVariant } from "starknet";
import {
  checkpointOf,
  gameRegistryEvent,
  manifest,
  rowEvent,
  rulesEvent,
  schema,
  structureValue,
} from "../../../contracts/l3/world-native/codec/fixtures";
import { encodeMembers } from "../../../contracts/l3/world-native/codec/serde";
import { dayAtIndex } from "../../../packages/core/src/utils/days";
import { RESOURCE_PRECISION } from "../../../packages/types/src/constants/utils";
import { ResourcesIds } from "../../../packages/types/src/constants/resource-ids";
import { StructureType } from "../../../packages/types/src/constants/structures";
import { CHAIN_ID, CHAIN_WORLD, chainBlock, chainDocument } from "./release-rules";

const GAME = 1;
const START = 1_800_000_000;
const DAY_UNIT = 14_400;
const END = START + 80 * DAY_UNIT;
const PLAYERS = [1, 2, 3];
const CHECKPOINT = manifest.native.deploymentBlock + 10;
const calendar = { seed: 42n, startMainAt: START, scheduledEndAt: END, endAt: END, dayUnitSeconds: DAY_UNIT };

const game = (settled: boolean) =>
  gameRegistryEvent({
    game_id: GAME,
    name: "0x46526f6e74696572",
    seed: "42",
    settled,
    start_settling_at: String(START - DAY_UNIT),
    start_main_at: String(START),
    scheduled_end_at: String(END),
    end_at: String(END),
  });

function realm(player: number, deepest: number) {
  return rowEvent("Structure", [String(GAME), String(player)], {
    ...structureValue,
    owner: BigInt(player),
    base: { ...structureValue.base, category: StructureType.Realm, level: player },
    metadata: { ...structureValue.metadata, deepest_depth: deepest, has_wonder: player === 2, order: player },
  });
}

function story(player: number, tag: number, variant: Record<string, unknown>) {
  const layout = schema.games.events.find((event) => event.name === "StoryEvent")!;
  const values = {
    version: 2,
    game_id: GAME,
    owner: new CairoOption(CairoOptionVariant.Some, player),
    entity_id: new CairoOption(CairoOptionVariant.Some, player),
    tx_hash: tag,
    timestamp: START,
    story: new CairoCustomEnum(variant),
  };
  const members = (kind: string) => layout.members.filter((member) => member.kind === kind);
  return {
    from_address: manifest.world.address,
    keys: [...layout.prefix, ...encodeMembers(schema, members("key"), values)],
    data: encodeMembers(schema, members("data"), values),
  };
}

const reward = (resource: number, amount: bigint) =>
  new CairoOption(CairoOptionVariant.Some, { resource_type: resource, amount });

const sitePayout = (player: number, site: number, category: number, paid = new CairoOption(CairoOptionVariant.None)) =>
  story(player, site, {
    SitePayout: { structure_id: player, explorer_id: player, site_id: site, category, reward: paid },
  });

const explorationReward = (player: number, tag: number, resource: number, amount: bigint) =>
  story(player, tag, {
    ExplorationReward: {
      explorer_id: player,
      receiver: player,
      coord: { alt: false, x: 1, y: 1 },
      resource_type: resource,
      amount,
    },
  });

const checkpoint = () =>
  checkpointOf([
    game(false),
    ...PLAYERS.map((player) => realm(player, player)),
    ...PLAYERS.map((player) => rowEvent("HomeAspect", [String(GAME), String(player)], { aspect: player })),
    rowEvent("RealmSkin", [String(GAME), "2"], { family: 3 }),
    rowEvent("Seal", [String(GAME), "3"], { granted_at: START }),
    rowEvent("AccountGlory", ["1"], { won: 5_000n * BigInt(RESOURCE_PRECISION) }),
    rowEvent("AccountSkin", ["1", "2"], { held: true }),
    rowEvent("AccountSkin", ["1", "6"], { held: true }),
    rowEvent("AccountSkin", ["1", "7"], { held: true }),
    rowEvent("EquippedSkin", ["1", "0"], { skin: 6 }),
    rowEvent("EquippedSkin", ["1", "1"], { skin: 7 }),
    rowEvent("EquippedSkin", ["1", "3"], { skin: 0 }),
    rowEvent("FrontierPrize", [String(GAME)], {
      pool: 1_000n,
      issued: 0n,
      count: new CairoOption(CairoOptionVariant.Some, 3),
    }),
    rulesEvent(String(GAME), String(DAY_UNIT)),
    rowEvent("SettlementRules", [String(GAME)], {
      registration_start: 0,
      registration_limit: 0,
      mode: new CairoCustomEnum({ Single: {} }),
      spacing: 4,
    }),
    rowEvent("ChestRules", [String(GAME)], {
      price_ceiling: 0n,
      shares: { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 },
      claim_window_seconds: 0,
      pool_bps: 0,
      top_n: 3,
    }),
  ]);

const dayEnd = (index: number) => dayAtIndex(calendar, index).end;

function frontierBlocks() {
  const precision = BigInt(RESOURCE_PRECISION);
  const timeline: [number, ReturnType<typeof rowEvent>[]][] = [
    [START - 100, []],
    [START + 10, [sitePayout(1, 101, StructureType.Camp, reward(ResourcesIds.Lords, 5n * precision))]],
    [dayEnd(0) - 1, [sitePayout(2, 102, StructureType.Ruin), explorationReward(3, 103, ResourcesIds.Essence, 40n)]],
    [dayEnd(0), [realm(3, 9)]],
    [dayEnd(2) + 5, [sitePayout(3, 104, StructureType.Rift, reward(ResourcesIds.Labor, 7n))]],
    [
      dayEnd(3) - 10,
      [sitePayout(1, 105, StructureType.Beasts), explorationReward(1, 106, ResourcesIds.Lords, precision)],
    ],
    [
      dayEnd(3) + 1,
      [
        rowEvent("LordsWithdrawal", [String(GAME), "0x77"], {
          account: 2n,
          amount: 600n,
          prize_rank: 1,
          prize_count: 3,
        }),
        game(true),
      ],
    ],
    [dayEnd(4) + 1, [sitePayout(2, 107, StructureType.Camp)]],
    [dayEnd(5) + 1, []],
  ];
  return new Map(
    timeline.map(([timestamp, events], index) => [
      CHECKPOINT + index,
      chainBlock(CHECKPOINT + index, timestamp, events),
    ]),
  );
}

export function frontierChain() {
  const blocks = frontierBlocks();
  return {
    chainId: CHAIN_ID,
    world: CHAIN_WORLD,
    document: chainDocument(),
    checkpoint: { block: CHECKPOINT, payload: gzipSync(JSON.stringify(checkpoint())) },
    blocks,
    replayedTo: CHECKPOINT + 3,
    last: CHECKPOINT + blocks.size - 1,
  };
}

const FRONTIER_REVIEW = `/games/${GAME}/review/snapshot`;

export const FRONTIER_PLAYER_REVIEW = `${FRONTIER_REVIEW}?actor=0x3`;

export const FRONTIER_REVIEW_PATHS = [
  FRONTIER_REVIEW,
  FRONTIER_PLAYER_REVIEW,
  `${FRONTIER_REVIEW}?actor=0x1&visit=0x3`,
  `${FRONTIER_REVIEW}?actor=nope`,
];

export const FRONTIER_PATHS = [
  `/games/${GAME}/leaderboard`,
  ...[0, 1, 2, 3, 4, 5].map((day) => `/games/${GAME}/days/${day}/ranks`),
  `/games/${GAME}/snapshot?models=GameRegistry,Structure,FrontierPrize`,
  `/games/${GAME}/snapshot?actor=0x1`,
  `/games/${GAME}/history?model=StoryEvent`,
  `/games/${GAME}/history?owner=0x3`,
  `/games/${GAME}/stats`,
  `/games/2/leaderboard`,
  "/history/story-events",
  "/games",
];

const CLOSE_WAIT_MS = 5_000;

export function streamClose(base: string): Promise<string> {
  return new Promise((resolve) => {
    const socket = new WebSocket(`${base.replace("http", "ws")}/games/${GAME}`);
    const timer = setTimeout(() => {
      socket.close();
      resolve("still open");
    }, CLOSE_WAIT_MS);
    socket.onclose = (event) => {
      clearTimeout(timer);
      resolve(`${event.code} ${event.reason}`);
    };
  });
}
