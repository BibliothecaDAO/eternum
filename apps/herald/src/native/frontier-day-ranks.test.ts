import { expect, it, vi } from "vitest";
import { dayOf } from "../../../../packages/core/src/utils/days";
import { closingFrontierDays, replayWithFrontierDays } from "./frontier-day-ranks";
import type { FoldRow, RpcBlockWithReceipts } from "../types";
import {
  gameRegistryEvent,
  receipt,
  rowEvent,
  rulesEvent,
  seedDerivedRows,
  setup,
  structureValue,
  savedCheckpoint,
} from "./fixtures";
import { gameRegistryRow } from "../../../../packages/core/src/test-support/game-registry";
import { WorldFold } from "../world-fold";
import { CairoCustomEnum, CairoOption, CairoOptionVariant } from "starknet";
import { encodeMembers } from "./serde";
import { manifest, schema } from "./fixtures";

function ruinPayout(owner: number, siteId: number) {
  const layout = schema.games.events.find((event) => event.name === "StoryEvent")!;
  const values = {
    version: 2,
    game_id: 1,
    owner: new CairoOption(CairoOptionVariant.Some, owner),
    entity_id: new CairoOption(CairoOptionVariant.Some, 7),
    tx_hash: 85,
    timestamp: start,
    story: new CairoCustomEnum({
      SitePayout: {
        xp: 85,
        structure_id: 1,
        explorer_id: 7,
        site_id: siteId,
        category: 10,
        reward: new CairoOption(CairoOptionVariant.None),
      },
    }),
  };
  return {
    from_address: manifest.world.address,
    keys: [
      ...layout.prefix,
      ...encodeMembers(
        schema,
        layout.members.filter((member) => member.kind === "key"),
        values,
      ),
    ],
    data: encodeMembers(
      schema,
      layout.members.filter((member) => member.kind === "data"),
      values,
    ),
  };
}

const start = 1800000000;
const calendar = {
  seed: 42n,
  startMainAt: start,
  scheduledEndAt: start + 21 * 20 * 3600,
  endAt: start + 21 * 20 * 3600,
  dayUnitSeconds: 3600,
};
const game = gameRegistryRow({
  name: "0x46526f6e74696572",
  seed: "42",
  start_main_at: String(start),
  scheduled_end_at: String(start + 1000000),
  end_at: String(start + 1000000),
});
const rows = {
  GameRegistry: [{ key: "1", value: game }],
  SliceRules: [{ key: "1", value: { game_id: 1, day_unit_seconds: 3600 } }],
  Structure: [1, 2].map((id) => ({
    key: String(id),
    value: {
      ...structureValue,
      game_id: 1,
      entity_id: id,
      owner: id,
      base: { ...structureValue.base, category: 1 },
      metadata: { ...structureValue.metadata, deepest_depth: id },
    },
  })),
};
const read = (model: string) => (rows[model as keyof typeof rows] as FoldRow[]) ?? [];

it("freezes the preceding confirmed standing exactly at the seeded day boundary", () => {
  const day = dayOf(calendar, start)!;
  expect(closingFrontierDays(read, day.end - 1, day.end - 1, 20, [])).toEqual([]);
  const closed = closingFrontierDays(read, day.end - 1, day.end, 20, []);
  expect(closed).toEqual([
    {
      game_id: "1",
      day_index: 0,
      ends_at: day.end,
      confirmed_block: 20,
      entries: [
        { address: "0x2", structure_id: "2", rank: 1 },
        { address: "0x1", structure_id: "1", rank: 2 },
      ],
    },
  ]);
  rows.Structure[0]!.value.metadata.deepest_depth = 3;
  expect(closed[0]!.entries[0]!.address).toBe("0x2");
  rows.Structure[0]!.value.metadata.deepest_depth = 1;
  expect(closingFrontierDays(read, day.end, day.end + 1, 21, [])).toEqual([]);
});

it("closes every elapsed day across empty blocks, without inventing days past the season", () => {
  const first = dayOf(calendar, start)!;
  const second = dayOf(calendar, first.end)!;
  const third = dayOf(calendar, second.end)!;
  expect(closingFrontierDays(read, start - 1, third.end, 20, []).map((day) => day.day_index)).toEqual([0, 1, 2]);
  rows.GameRegistry = [{ key: "1", value: { ...game, end_at: String(second.end) } }];
  expect(closingFrontierDays(read, start - 1, third.end, 20, []).map((day) => day.day_index)).toEqual([0, 1]);
  rows.GameRegistry = [{ key: "1", value: game }];
});

it("closes no ranked day for a Season 1 game, which races Aspects by height", () => {
  const day = dayOf(calendar, start)!;
  const withRace = (model: string) =>
    model === "RaceRules" ? [{ key: "1", value: { game_id: 1, stage_height: 100 } }] : read(model);
  expect(closingFrontierDays(withRace, day.end - 1, day.end, 20, [])).toEqual([]);
  expect(closingFrontierDays(read, day.end - 1, day.end, 20, [])).toHaveLength(1);
});

it("replays a checkpoint before closure, excluding changes at the boundary and rejecting partial replay", async () => {
  const { fold, native, decoder } = setup();
  const gameEvent = gameRegistryEvent({ ...game, name: "1", start_settling_at: String(start) });
  native.applyReceipt(fold, receipt([gameEvent]), 10, 0);
  seedDerivedRows(fold, decoder, [rulesEvent("1", "3600")]);
  native.applyReceipt(
    fold,
    receipt([
      rowEvent("Structure", ["1", "1"], {
        ...structureValue,
        owner: 1,
        base: { ...structureValue.base, category: 1 },
        metadata: { ...structureValue.metadata, deepest_depth: 1 },
      }),
    ]),
    10,
    0,
  );
  const end = dayOf(calendar, start)!.end;
  const blocks = new Map<number, RpcBlockWithReceipts>([
    [10, { block_number: 10, timestamp: end - 2, transactions: [] }],
    [
      11,
      {
        block_number: 11,
        timestamp: end - 1,
        transactions: [{ transaction: { type: "INVOKE" }, receipt: receipt([ruinPayout(1, 20), ruinPayout(1, 21)]) }],
      },
    ],
    [
      12,
      {
        block_number: 12,
        timestamp: end,
        transactions: [
          {
            transaction: { type: "INVOKE" },
            receipt: receipt([
              rowEvent("Structure", ["1", "2"], {
                ...structureValue,
                owner: 2,
                base: { ...structureValue.base, category: 1 },
                metadata: { ...structureValue.metadata, deepest_depth: 3 },
              }),
            ]),
          },
        ],
      },
    ],
  ]);
  const history = { frontierHistory: vi.fn(async () => []), appendEvents: vi.fn(async () => {}) };
  const restored = WorldFold.restore(decoder.registry, await savedCheckpoint(fold));
  const input = {
    fold: restored,
    rpc: {
      getBlockHeader: async (number: number) => {
        const block = blocks.get(number);
        if (!block) throw new Error("disconnected");
        return block;
      },
      readBlock: async (number: number) => {
        const block = blocks.get(number);
        if (!block) throw new Error("disconnected");
        return block;
      },
    },
    fromBlock: 11,
    toBlock: 12,
  };
  const replay = await replayWithFrontierDays(native, history, input);
  expect(replay.frontierDays[0]!.entries).toEqual([{ address: "0x1", structure_id: "1", rank: 1 }]);
  expect(history.frontierHistory).toHaveBeenCalledWith("1", 10);
  expect(history.appendEvents).toHaveBeenCalledWith(
    [
      expect.objectContaining({ model: expect.objectContaining({ name: "StoryEvent" }) }),
      expect.objectContaining({ model: expect.objectContaining({ name: "StoryEvent" }) }),
    ],
    12,
    replay.frontierDays,
  );
  const uncommitted = WorldFold.restore(decoder.registry, await savedCheckpoint(fold));
  const beforeHistoryFailure = await savedCheckpoint(uncommitted);
  history.appendEvents.mockRejectedValueOnce(new Error("history unavailable"));
  await expect(replayWithFrontierDays(native, history, { ...input, fold: uncommitted })).rejects.toThrow(
    "history unavailable",
  );
  expect(await savedCheckpoint(uncommitted)).toEqual(beforeHistoryFailure);
  const before = await savedCheckpoint(fold);
  await expect(replayWithFrontierDays(native, history, { ...input, fold, toBlock: 13 })).rejects.toThrow(
    "disconnected",
  );
  expect(await savedCheckpoint(fold)).toEqual(before);
  blocks.get(11)!.transactions[0]!.receipt = receipt([ruinPayout(999, 20)]);
  await expect(replayWithFrontierDays(native, history, { ...input, fold })).rejects.toThrow("settled realm");
  expect(await savedCheckpoint(fold)).toEqual(before);
});

it("uses the existing receipt leaderboard for closing rank, retaining cumulative clears", () => {
  const day = dayOf(calendar, start)!;
  const history = [
    {
      game_id: "1",
      model: "StoryEvent",
      block_number: 19,
      transaction_index: 0,
      event_index: 0,
      transaction_hash: "0x19",
      value: { owner: "0x1", story: { SitePayout: { category: 7, reward: null } } },
    },
  ];
  const closed = closingFrontierDays(read, day.end - 1, day.end, 20, history);
  expect(closed[0]!.entries).toEqual([
    { address: "0x1", structure_id: "1", rank: 1 },
    { address: "0x2", structure_id: "2", rank: 2 },
  ]);
});

it("never records closing ranks for a hidden check game, even without its rules", () => {
  const check = { ...game, name: "0x" + Buffer.from("check-frontier-abc").toString("hex") };
  const readCheck = (model: string): FoldRow[] => (model === "GameRegistry" ? [{ key: "1", value: check }] : []);
  expect(closingFrontierDays(readCheck, start, start + 1000000, 20, [])).toEqual([]);
});

it.each([81, 84, 85])("records an %ih season's final ranks once, with no snapshot for an absorbed stub", (hours) => {
  const end = start + hours * 3600;
  const readPartial = (model: string): FoldRow[] => {
    if (model === "GameRegistry")
      return [{ key: "1", value: { ...game, seed: 0x5eedn, end_at: end, scheduled_end_at: end } }];
    if (model === "SliceRules") return [{ key: "1", value: { game_id: 1, day_unit_seconds: 7200 } }];
    return read(model);
  };
  const day = hours === 81 ? 9 : 10;
  const lastStart = start + (hours === 81 ? 68 : 80) * 3600;
  expect(closingFrontierDays(readPartial, lastStart, end - 1, 20, [])).toEqual([]);
  expect(closingFrontierDays(readPartial, lastStart, end + 100, 21, [])).toEqual([
    {
      game_id: "1",
      day_index: day,
      ends_at: end,
      confirmed_block: 21,
      entries: [
        { address: "0x2", structure_id: "2", rank: 1 },
        { address: "0x1", structure_id: "1", rank: 2 },
      ],
    },
  ]);
  expect(closingFrontierDays(readPartial, end, end + 200, 22, [])).toEqual([]);
});
