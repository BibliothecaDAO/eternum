import malformedRow from "../../../contracts/l3/world-native/schema/fixtures/malformed-row.json";
import { CairoCustomEnum } from "starknet";
import { dayOf } from "@bibliothecadao/eternum/expeditions";
import { describe, expect, it, vi } from "vitest";
import { DiffLatencyMonitor } from "./diff-latency";
import { awaitIo } from "./head-phases";
import { LiveWorld } from "./live-world";
import type { HistoryStore } from "./history-store";
import type { MadaraRpc } from "./madara-rpc";
import {
  structureValue,
  explorerValue,
  gameRegistryEvent,
  chainRowsAfterSeeding,
  receipt,
  rowEvent,
  rulesEvent,
  schema,
  setup,
} from "./native/fixtures";
import type { HeraldStreamMessage } from "./stream-protocol";
import type { RpcBlockWithReceipts } from "./types";

function fixture(historyStore?: HistoryStore, diffLatency?: DiffLatencyMonitor) {
  const { native, fold, decoder } = setup();
  const tile = (value: string) => rowEvent("TileOpt", ["1", "0", "12", "34"], { data: value });
  const confirmed: RpcBlockWithReceipts = { block_number: 10, timestamp: 100, transactions: [] };
  const pending: RpcBlockWithReceipts = { block_number: 11, timestamp: 101, transactions: [] };
  const rpc = {
    blockNumber: async () => confirmed.block_number,
    getBlockHeader: async () => confirmed,
    getPreconfirmedHeader: async () => pending,
    readBlock: async (block: unknown) => (block === "pre_confirmed" ? pending : confirmed),
  } as unknown as MadaraRpc;
  const live = new LiveWorld({
    native,
    registry: decoder.registry,
    chain: "madara",
    checkpointEveryBlocks: 100,
    checkpointStore: { save: vi.fn() },
    confirmedBlock: 9,
    confirmedFold: fold,
    rpc,
    historyStore,
    diffLatency,
  });
  const messages: Array<Record<string, unknown>> = [];
  const connection = live.attach("1", { send: (text) => messages.push(JSON.parse(text)) });
  live.resume(connection, { type: "resume", epoch: "old", seq: 0 });
  messages.length = 0;
  const submit = (value: string, hash = "0x1") =>
    live.acceptReceipt({ ...receipt([tile(value)], hash), finality_status: "PRE_CONFIRMED" });
  const confirm = (value: string) =>
    confirmed.transactions.push({ receipt: receipt([tile(value)]), transaction: { type: "INVOKE" } });
  return { live, messages, submit, confirm, confirmed, pending, fold, native, tile, decoder, rpc };
}

/** A Frontier game on its day 0, one second before the rollover, with two players (0xa, 0xb) attached. */
async function expeditionWorld() {
  const { native, decoder, fold } = setup();
  const event = rulesEvent();
  const rules = decoder.decodeRowSet("SliceRules", ["1"], event.data.slice(3));
  if (rules.kind !== "set") throw new Error("Expected rules row");
  rules.value.day_unit_seconds = 14_400;
  const dayStart = Date.parse("2026-09-22T00:00:00Z") / 1000;
  // The season's day 0, drawn from the game's seed 7 below; its last second is the eve of the rollover.
  const dayZero = dayOf(
    {
      seed: 7n,
      startMainAt: dayStart + 120,
      scheduledEndAt: dayStart + 120 + 21 * 20 * 14_400,
      endAt: dayStart + 120 + 21 * 20 * 14_400,
      dayUnitSeconds: 14_400,
    },
    dayStart + 120,
  )!;
  const beforeMidnight = dayZero.end - 1;
  fold.apply(rules);
  const homes = [1, 2].map((id) =>
    rowEvent("Structure", ["1", String(id)], {
      ...structureValue,
      owner: id + 9,
      base: {
        ...structureValue.base,
        troop_max_explorer_count: 2,
        created_at: 120,
        category: 1,
        starting_troops_granted: true,
      },
      metadata: { ...structureValue.metadata, realm_id: id },
    }),
  );
  const armies = [1, 2].flatMap((id) => [
    rowEvent("ExplorerTroops", ["1", String(id * 10)], explorerValue(String(id), 1000n, 120n, 1n)),
    rowEvent("ArmyDay", ["1", String(id * 10)], { day: 0n }),
  ]);
  const positions = [1, 2].map((id) =>
    rowEvent("TileOccupancy", ["1", "0", String(id * 100 - 50), "50"], {
      entity_id: String(id * 10),
      category: "15",
      is_structure: false,
    }),
  );
  native.applyReceipt(
    fold,
    receipt(
      chainRowsAfterSeeding(fold, decoder, [
        gameRegistryEvent({
          name: "7",
          start_settling_at: String(dayStart + 120),
          start_main_at: String(dayStart + 120),
          scheduled_end_at: String(dayStart + 120 + 2 * 288_000),
          end_at: String(dayStart + 120 + 2 * 288_000),
          seed: "7",
        }),
        rowEvent("SettlementRules", ["1"], {
          registration_start: 0n,
          registration_limit: 0n,
          mode: new CairoCustomEnum({ Single: {} }),
          spacing: 100n,
        }),
        ...homes,
        ...armies,
        ...positions,
        rowEvent("ExpeditionDiscovery", ["1", "1", "0"], { ruin_cleared: false }),
        rowEvent("ArmyDiscovery", ["1", "10"], { empty_reveals: 7 }),
        rowEvent("ExpeditionDiscovery", ["1", "2", "0"], { ruin_cleared: false }),
        rowEvent("ArmyDiscovery", ["1", "20"], { empty_reveals: 3 }),
        rowEvent("TileOccupancy", ["1", "0", "51", "50"], { entity_id: 300, category: 34, is_structure: false }),
        rowEvent("ResourceBalance", ["1", "1", "28"], { balance: 100n }),
        rowEvent("ResourceBalance", ["1", "2", "28"], { balance: 200n }),
        ...[1, 2, 10, 20].flatMap((entityId) => [
          rowEvent("ResourceWeight", ["1", String(entityId)], { capacity: 1000n, weight: 100n }),
          rowEvent("EntityName", ["1", String(entityId)], { name: String(entityId) }),
        ]),
        rowEvent("ResourceProduction", ["1", "100", "29"], {
          remainder: 0,

          building_count: 1n,
          production_rate: 10n,
          output_amount_left: 100n,
          last_settled_at: 2,
        }),
        rowEvent("ResourceProduction", ["1", "99", "29"], {
          remainder: 0,

          building_count: 1n,
          production_rate: 10n,
          output_amount_left: 100n,
          last_settled_at: 2,
        }),
        rowEvent("TileOpt", ["1", "0", "50", "50"], { data: 1n }),
        rowEvent("TileOpt", ["1", "0", "150", "50"], { data: 1n }),
        rowEvent("TileOpt", ["1", "0", "50", "150"], { data: 1n }),
        rowEvent("TileOpt", ["1", "0", "50", "450"], { data: 1n }),
        rowEvent("TileOpt", ["1", "0", "150", "450"], { data: 1n }),
      ]),
    ),
    9,
    0,
  );
  const confirmed: RpcBlockWithReceipts = { block_number: 10, timestamp: beforeMidnight, transactions: [] };
  const pending: RpcBlockWithReceipts = { block_number: 11, timestamp: beforeMidnight, transactions: [] };
  const live = new LiveWorld({
    native,
    registry: decoder.registry,
    chain: "madara",
    checkpointEveryBlocks: 100,
    checkpointStore: { save: async () => undefined },
    confirmedBlock: 9,
    confirmedFold: fold,
    rpc: {
      getBlockHeader: async () => confirmed,
      getPreconfirmedHeader: async () => pending,
      readBlock: async (block: unknown) => (block === "pre_confirmed" ? pending : confirmed),
    } as unknown as MadaraRpc,
  });
  await live.acceptSubscribedHead({ block_number: 10, timestamp: beforeMidnight });
  const messages: HeraldStreamMessage[][] = [[], []];
  const sessions = ["0xa", "0xb"].map((actor, index) => {
    const session = live.attach("1", { send: (text) => messages[index].push(JSON.parse(text)) }, actor);
    live.resume(session, { type: "resume", epoch: "", seq: 0 });
    return session;
  });
  return { native, decoder, fold, positions, confirmed, pending, live, beforeMidnight, dayZero, messages, sessions };
}

describe("native live publication", () => {
  it("publishes complete receipts once and keeps confirmed snapshots separate from the overlay", () => {
    const { live, messages, submit } = fixture();
    submit("1");
    submit("1");
    expect(messages.filter((message) => message.type === "diff")).toHaveLength(1);
    expect(live.snapshot("1").models.find((model) => model.model === "TileOpt")!.rows).toEqual([]);
    const reconnected: Array<Record<string, unknown>> = [];
    const connection = live.attach("1", { send: (text) => reconnected.push(JSON.parse(text)) });
    live.resume(connection, { type: "resume", epoch: "old", seq: 0 });
    expect(reconnected.some((message) => message.type === "diff")).toBe(true);
    expect(reconnected.every((message) => !("deletedRows" in message))).toBe(true);
  });

  it("waits for the history commit before publishing the confirmed head", async () => {
    let release!: () => void;
    const appendEvents = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const { live, messages, confirm } = fixture({
      appendEvents,
      freezeReviewSnapshot: vi.fn(),
    } as unknown as HistoryStore);
    confirm("1");
    const update = live.acceptSubscribedHead({ block_number: 10, timestamp: 100 });
    await vi.waitFor(() => expect(appendEvents).toHaveBeenCalledOnce());
    expect(messages.filter((message) => message.type === "head")).toEqual([]);
    release();
    await update;
    expect(live.confirmedBlock).toBe(10);
    expect(messages.some((message) => message.type === "head")).toBe(true);
  });

  it("keeps serving when a finished game's review fails to store, retries it later, and evicts the game once stored", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const frozen = new Set<string>();
    const freezeReviewSnapshot = vi.fn(async (gameId: string, review: () => Promise<unknown>) => {
      await review();
      if (freezeReviewSnapshot.mock.calls.length === 1) throw new Error("total size of jsonb array elements exceeds");
      frozen.add(gameId);
    });
    const history = {
      appendEvents: async () => {},
      freezeReviewSnapshot,
      isReviewFrozen: (id: string) => frozen.has(id),
    };
    const { live, confirmed, tile, fold, decoder } = fixture(history as unknown as HistoryStore);
    const rules = decoder.decodeRowSet("SliceRules", ["1"], rulesEvent().data.slice(3));
    if (rules.kind !== "set") throw new Error("Expected rules row");
    fold.apply(rules);
    const head = async (block: number) => {
      confirmed.block_number = block;
      await live.acceptSubscribedHead({ block_number: block, timestamp: 100 + block });
    };
    confirmed.transactions.push({
      receipt: receipt([gameRegistryEvent({ settled: true }), tile("1")]),
      transaction: { type: "INVOKE" },
    });

    await head(10);
    await vi.waitFor(() => expect(errors).toHaveBeenCalledWith(expect.stringContaining("herald_review_freeze_failed")));
    confirmed.transactions.length = 0;
    await head(11);
    expect(live.confirmedBlock).toBe(11);
    expect(freezeReviewSnapshot).toHaveBeenCalledOnce();
    expect(live.snapshot("1", ["TileOpt"]).models[0]!.rows).toHaveLength(1);

    vi.setSystemTime(Date.now() + 60_000);
    await head(12);
    await vi.waitFor(() => expect(frozen).toContain("1"));
    await head(13);
    expect(() => live.snapshot("1", ["TileOpt"])).toThrow("Game 1 is finalized");
    expect(live.snapshot("1", ["GameRegistry"]).models[0]!.rows).toHaveLength(1);
    vi.useRealTimers();
    errors.mockRestore();
  });

  it("advances history and closing-rank completeness even when the confirmed block has no story events", async () => {
    const appendEvents = vi.fn(async () => {});
    const { live } = fixture({ appendEvents, freezeReviewSnapshot: vi.fn() } as unknown as HistoryStore);
    await live.acceptSubscribedHead({ block_number: 10, timestamp: 100 });
    expect(appendEvents).toHaveBeenCalledWith([], 10, []);
  });

  it("does not republish repeated heads or a clock that has not advanced", async () => {
    const { live, messages, pending } = fixture();
    await live.acceptSubscribedHead({ block_number: 10, timestamp: 100 });
    messages.length = 0;
    await live.acceptSubscribedHead({ block_number: 10, timestamp: 100 });
    expect(messages).toEqual([]);
    await live.publishChainClock();
    await live.publishChainClock();
    expect(messages.filter((message) => message.type === "head")).toHaveLength(1);
    pending.timestamp++;
    await live.publishChainClock();
    expect(messages.filter((message) => message.type === "head")).toHaveLength(2);
  });

  it("names the last confirmed head's time in hello, which a pre-confirmed clock tick leaves as it is", async () => {
    const { live, pending } = fixture();
    const hello = () => {
      const sent: Array<Record<string, unknown>> = [];
      live.attach("1", { send: (text) => sent.push(JSON.parse(text)) });
      return sent[0];
    };
    expect(hello()).toMatchObject({ type: "hello", confirmed_timestamp: null });

    await live.acceptSubscribedHead({ block_number: 10, timestamp: 100 });
    pending.timestamp = 500;
    await live.publishChainClock();

    expect(hello()).toMatchObject({ type: "hello", confirmed_block: 10, confirmed_timestamp: 100 });
  });

  it("invalidates directory readers only after confirmed changes", async () => {
    const { live, submit, confirm } = fixture();
    const changed = vi.fn();
    const unsubscribe = live.subscribeConfirmedChanges(changed);
    submit("1");
    expect(changed).not.toHaveBeenCalled();
    confirm("1");
    await live.acceptSubscribedHead({ block_number: 10, timestamp: 100 });
    expect(changed).toHaveBeenCalledWith(new Set(["TileOpt"]));
    unsubscribe();
  });

  it("splits a slow confirmed head's time: its own work is loop time, its waits and what runs during them are io time", async () => {
    const slowHead = async (slow: (world: ReturnType<typeof fixture>) => void) => {
      const log = { info: vi.fn(), warn: vi.fn() };
      const world = fixture(undefined, new DiffLatencyMonitor(undefined, log));
      slow(world);
      world.confirm("1");
      await world.live.acceptSubscribedHead({ block_number: 10, timestamp: 100 });
      return log.warn.mock.calls.map(([line]) => JSON.parse(line as string));
    };
    const busyFor = (ms: number) => {
      const until = performance.now() + ms;
      while (performance.now() < until);
    };
    const slowRead = (afterReply: () => void, whileWaiting?: () => void) => (world: ReturnType<typeof fixture>) => {
      world.rpc.readBlock = (async (block: unknown) => {
        if (block === "pre_confirmed") return world.pending;
        if (whileWaiting) setTimeout(whileWaiting, 10);
        await awaitIo(new Promise((resolve) => setTimeout(resolve, 50)));
        afterReply();
        return world.confirmed;
      }) as typeof world.rpc.readBlock;
    };

    const [reader] = await slowHead(({ live }) => live.subscribeConfirmedChanges(() => busyFor(300)));
    expect(reader).toMatchObject({ event: "herald_diff_slow", kind: "confirmed" });
    expect([reader.publishMs, reader.loopMs].every((ms) => ms >= 300)).toBe(true);
    expect([reader.foldMs, reader.overlayMs, reader.ioMs].every((ms) => ms < 100)).toBe(true);

    const [stalledByAnother] = await slowHead(
      slowRead(
        () => {},
        () => busyFor(300),
      ),
    );
    expect([stalledByAnother.foldMs, stalledByAnother.ioMs].every((ms) => ms >= 300)).toBe(true);
    expect(stalledByAnother.loopMs).toBeLessThan(100);

    const [ownReading] = await slowHead(slowRead(() => busyFor(300)));
    expect([ownReading.foldMs, ownReading.loopMs].every((ms) => ms >= 300)).toBe(true);
    expect(ownReading.ioMs).toBeLessThan(100);
  });

  it("reverts a provisional row missing from the rebuilt block", async () => {
    const { live, messages, submit } = fixture();
    submit("1");
    messages.length = 0;
    await live.acceptSubscribedHead({ block_number: 10, timestamp: 100 });
    const diffs = messages.filter((message) => message.type === "diff");
    expect(diffs.some((message) => (message.del as unknown[]).length === 1)).toBe(true);
  });

  it("takes a held row from the stream a change moves it away from: every stream equals a fresh one", async () => {
    const { decoder, confirmed, pending, live, beforeMidnight, messages } = await expeditionWorld();
    const persistent = new Set(
      decoder.registry.persistent
        .filter(({ definition }) => definition.deletion === "component")
        .map(({ definition }) => definition.name),
    );
    // What a client holds after applying a stream's snapshot and diffs.
    const replica = (stream: HeraldStreamMessage[]) => {
      const rows = new Map<string, unknown>();
      for (const message of stream) {
        if (message.type === "snapshot")
          for (const row of message.rows) rows.set(`${message.model}:${row.key}`, row.value);
        if (message.type !== "diff") continue;
        for (const row of message.set) if (persistent.has(row.model)) rows.set(`${row.model}:${row.key}`, row.value);
        for (const row of message.del) rows.delete(`${row.model}:${row.key}`);
      }
      return rows;
    };
    const fresh = (actor: string) => {
      const stream: HeraldStreamMessage[] = [];
      const session = live.attach("1", { send: (text) => stream.push(JSON.parse(text)) }, actor);
      live.resume(session, { type: "resume", epoch: "", seq: 0 });
      live.detach(session);
      return replica(stream);
    };
    const pass = (owner: bigint) => rowEvent("VillagePass", ["1", "5"], { owner, village_id: 0 });
    const confirm = async (block: number, owner?: bigint) => {
      confirmed.block_number = block;
      pending.block_number = block + 1;
      confirmed.transactions =
        owner === undefined ? [] : [{ receipt: receipt([pass(owner)], `0x${block}`), transaction: { type: "INVOKE" } }];
      await live.acceptSubscribedHead({ block_number: block, timestamp: beforeMidnight });
    };
    const expectFresh = () =>
      ["0xa", "0xb"].forEach((actor, index) => expect(replica(messages[index]), actor).toEqual(fresh(actor)));
    const heldPass = (rows: Map<string, unknown>) => [...rows.keys()].filter((key) => key.startsWith("VillagePass:"));

    // The pass moves from 0xa to 0xb; its keys no longer meet 0xa's scope.
    await confirm(11, 10n);
    expect(heldPass(replica(messages[0]))).toHaveLength(1);
    expect(heldPass(replica(messages[1]))).toEqual([]);
    await confirm(12, 11n);
    expect(heldPass(replica(messages[0]))).toEqual([]);
    expect(heldPass(replica(messages[1]))).toHaveLength(1);
    expectFresh();

    // A pending transfer back to 0xa that the next block drops: 0xa is shown it, then loses it to the revert.
    live.acceptReceipt({ ...receipt([pass(10n)], "0x99"), finality_status: "PRE_CONFIRMED" });
    expect(heldPass(replica(messages[0]))).toHaveLength(1);
    expect(heldPass(replica(messages[1]))).toEqual([]);
    await confirm(13);
    expect(heldPass(replica(messages[0]))).toEqual([]);
    expectFresh();
  });

  it("keeps two expedition scopes isolated through depth changes, overlay reset, reconnect and rollover", async () => {
    const { fold, positions, confirmed, pending, live, beforeMidnight, dayZero, messages, sessions } =
      await expeditionWorld();
    for (const [index, stream] of messages.entries()) {
      const snapshots = stream.filter((message) => message.type === "snapshot");
      const foreignEntities = new Set(index === 0 ? [2, 20, 100] : [1, 10, 99]);
      const checkedEntityKeys = new Set<string>();
      for (const snapshot of snapshots) {
        const model = schema.models.find(({ name }) => name === snapshot.model)!;
        // Entity-id aliases become u32 in the schema; check every non-game u32 key, including spatial keys.
        const entityKeys = model.keys.filter(({ name, type }) => name !== "game_id" && type === "core::integer::u32");
        for (const row of snapshot.rows) {
          for (const { name } of entityKeys) {
            checkedEntityKeys.add(`${snapshot.model}.${name}`);
            expect(foreignEntities.has(Number(row.value[name])), `${snapshot.model}.${name}`).toBe(false);
          }
        }
      }
      expect(checkedEntityKeys.size).toBeGreaterThan(0);
      expect(
        snapshots
          .find((message) => message.model === "ArmyDiscovery")
          ?.rows.map((row) => Number(row.value.empty_reveals)),
      ).toEqual([index === 0 ? 7 : 3]);

      expect(
        snapshots.find((message) => message.model === "Structure")?.rows.map((row) => Number(row.value.entity_id)),
      ).toEqual([index + 1]);
      expect(
        snapshots
          .find((message) => message.model === "ExplorerTroops")
          ?.rows.map((row) => Number(row.value.explorer_id)),
      ).toEqual([(index + 1) * 10]);
      expect(
        snapshots
          .find((message) => message.model === "TileOpt")
          ?.rows.map((row) => [Number(row.value.col), Number(row.value.row)])
          .sort((a, b) => a[1] - b[1]),
      ).toEqual(
        index === 0
          ? [
              [50, 50],
              [50, 150],
            ]
          : [[150, 50]],
      );
    }
    messages.forEach((stream) => {
      stream.length = 0;
    });
    live.acceptReceipt({
      ...receipt(
        [
          rowEvent("TileOpt", ["1", "0", "150", "50"], { data: 2n }),
          rowEvent("ResourceBalance", ["1", "2", "28"], { balance: 180n }),
        ],
        "0x70",
      ),
      finality_status: "PRE_CONFIRMED",
    });
    expect(messages[0]).toEqual([]);
    const otherRegion = messages[1].filter((message) => message.type === "diff");
    expect(otherRegion).toHaveLength(1);
    expect(otherRegion[0].set.map((row) => row.model).sort()).toEqual(["ResourceBalance", "TileOpt"]);
    const surfaceKey = fold
      .gameRows("TileOpt", "1")
      .find((row) => Number(row.value.col) === 50 && Number(row.value.row) === 50)!.key;
    const depthKey = fold.gameRows("TileOpt", "1").find((row) => Number(row.value.row) === 150)!.key;
    messages.forEach((stream) => {
      stream.length = 0;
    });
    const descended = rowEvent("TileOccupancy", ["1", "0", "50", "150"], {
      entity_id: 10n,
      category: 15n,
      is_structure: false,
    });
    const removedPosition = {
      ...positions[0],
      keys: [
        ...schema.games.events.find((event) => event.name === "RowDeleted")!.prefix,
        "1",
        schema.models.find((model) => model.name === "TileOccupancy")!.identity,
      ],
      data: ["4", "1", "0", "50", "50"],
    };
    live.acceptReceipt({
      ...receipt([removedPosition, descended, rowEvent("ResourceBalance", ["1", "1", "28"], { balance: 80n })], "0x71"),
      finality_status: "PRE_CONFIRMED",
    });
    const depthDiffs = messages[0].filter((message) => message.type === "diff");
    expect(depthDiffs).toHaveLength(1);
    const descendedOccupancy = depthDiffs[0].set.find(
      (row) => row.model === "TileOccupancy" && Number(row.value.col) === 50 && Number(row.value.row) === 150,
    );
    expect(descendedOccupancy).toBeDefined();
    expect(depthDiffs[0].set).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ model: "ResourceBalance", value: expect.objectContaining({ balance: "0x50" }) }),
      ]),
    );
    expect(depthDiffs[0].del).not.toContainEqual({ model: "TileOpt", key: surfaceKey });
    expect(depthDiffs[0].del).not.toContainEqual({ model: "TileOpt", key: depthKey });
    expect(messages[1]).toEqual([]);

    confirmed.block_number = 11;
    pending.block_number = 12;
    messages[0].length = 0;
    await live.acceptSubscribedHead({ block_number: 11, timestamp: beforeMidnight });
    const resetDiffs = messages[0].filter((message) => message.type === "diff");
    expect(resetDiffs.flatMap((message) => message.del)).toContainEqual({
      model: "TileOccupancy",
      key: descendedOccupancy!.key,
    });
    expect(resetDiffs.flatMap((message) => [...message.set, ...message.del])).not.toContainEqual(
      expect.objectContaining({ model: "TileOpt", key: depthKey }),
    );
    expect(resetDiffs.flatMap((message) => [...message.set, ...message.del])).not.toContainEqual(
      expect.objectContaining({ model: "TileOpt", key: surfaceKey }),
    );

    const boundary = messages[0].at(-1)!;
    messages.forEach((stream) => {
      stream.length = 0;
    });
    pending.timestamp = dayZero.end;
    await live.publishChainClock();
    for (const [index, stream] of messages.entries()) {
      expect(stream.some((message) => message.type === "hello" || message.type === "snapshot")).toBe(false);
      const diffs = stream.filter((message) => message.type === "diff");
      const tiles = diffs.flatMap((message) => message.set).filter((row) => row.model === "TileOpt");
      expect(tiles.map((row) => [Number(row.value.col), Number(row.value.row)])).toEqual([[index * 100 + 50, 450]]);
      const yesterday = fold
        .gameRows("TileOpt", "1")
        .find((row) => Number(row.value.col) === index * 100 + 50 && Number(row.value.row) === 50)!;
      expect(diffs.flatMap((message) => message.del)).toContainEqual({ model: "TileOpt", key: yesterday.key });
    }
    live.detach(sessions[0]);
    const reconnected: HeraldStreamMessage[] = [];
    const resumed = live.attach("1", { send: (text) => reconnected.push(JSON.parse(text)) }, "0xa");
    live.resume(resumed, { type: "resume", epoch: boundary.epoch, seq: boundary.seq });
    expect(reconnected.some((message) => message.type === "snapshot")).toBe(false);
    const removed = reconnected.filter((message) => message.type === "diff").flatMap((message) => message.del);
    expect(removed).toContainEqual({ model: "TileOpt", key: surfaceKey });
    expect(removed).toContainEqual({ model: "TileOpt", key: depthKey });
    expect(removed.some((row) => row.model === "ExplorerTroops")).toBe(true);
    expect(removed.some((row) => row.model === "Structure" || row.model === "ResourceBalance")).toBe(false);
    const today = live.snapshot("1", undefined, "0xa");
    expect(today.models.find((model) => model.model === "ExplorerTroops")?.rows).toEqual([]);
    expect(today.models.find((model) => model.model === "ExpeditionDiscovery")?.rows).toEqual([]);
    expect(removed.some((row) => row.model === "ExpeditionDiscovery")).toBe(true);
    expect(today.models.find((model) => model.model === "ArmyDiscovery")?.rows).toEqual([]);
    expect(removed.some((row) => row.model === "ArmyDiscovery")).toBe(true);
    expect(
      today.models
        .find((model) => model.model === "TileOccupancy")
        ?.rows.some((row) => Number(row.value.category) === 34),
    ).toBe(false);
    expect(today.models.find((model) => model.model === "Structure")?.rows).toHaveLength(1);
    for (const model of ["Structure", "TileOpt", "TileOccupancy"]) {
      const served = live.snapshot("1", [model]).models.find((rows) => rows.model === model)!.rows;
      expect([live.gameRowCount(model, "1"), live.gameRowCount(model, "0x1")]).toEqual([served.length, served.length]);
    }
    expect(live.gameRowCount("Structure", "2")).toBe(0);
    expect(
      today.models
        .find((model) => model.model === "ResourceProduction")
        ?.rows.map((row) => Number(row.value.entity_id)),
    ).toEqual([]);

    reconnected.length = 0;
    live.selectActor(resumed, "0xb");
    expect(reconnected.some((message) => message.type === "snapshot")).toBe(false);
    const selection = reconnected.find((message) => message.type === "scope")!;
    expect(selection.set.filter((row) => row.model === "Structure").map((row) => Number(row.value.entity_id))).toEqual([
      2,
    ]);
    expect(selection.set.some((row) => row.model === "SliceRules")).toBe(false);
  });
});

it("serves an expedition game whole to a snapshot that names no actor, and an actor's snapshot its scope", async () => {
  const { live } = await expeditionWorld();
  const balances = (actor?: string) =>
    live
      .snapshot("1", ["ResourceBalance"], actor)
      .models[0]!.rows.map(({ value }) => Number(value.entity_id))
      .sort();
  expect(balances()).toEqual([1, 2]);
  expect(balances("0xa")).toEqual([1]);
});

it("validates the whole rebuilt overlay before publishing any of its actions", async () => {
  const { live, pending, tile, messages, native } = fixture();
  pending.transactions.push(
    { receipt: receipt([tile("1")], "0xabc"), transaction: { type: "INVOKE" } },
    { receipt: receipt([malformedRow.raw], "0xdef"), transaction: { type: "INVOKE" } },
  );
  await live.acceptSubscribedHead({ block_number: 10, timestamp: 100 });
  expect(messages.filter((message) => message.type === "diff")).toEqual([]);
  expect(native.receiptFailures).toBe(1);
  expect(live.snapshot("1").models.find((model) => model.model === "TileOpt")!.rows).toEqual([]);
});

it("keeps GiftSealPurchase hidden from confirmed modelRows while only pre-confirmed and exposes it on confirmation", async () => {
  const { live, confirmed } = fixture();
  const purchase = rowEvent("GiftSealPurchase", ["1", "1"], { buyer: "0xa1" });
  live.acceptReceipt({ ...receipt([purchase], "0x901"), finality_status: "PRE_CONFIRMED" });
  expect(live.modelRows("GiftSealPurchase")).toEqual([]);
  confirmed.transactions.push({ receipt: receipt([purchase], "0x901"), transaction: { type: "INVOKE" } });
  await live.acceptSubscribedHead({ block_number: 10, timestamp: 100 });
  expect(live.modelRows("GiftSealPurchase")).toHaveLength(1);
  expect(live.modelRows("GiftSealPurchase")[0]!.value).toMatchObject({
    game_id: "0x1",
    id: "0x1",
    buyer: "0xa1",
  });
});
