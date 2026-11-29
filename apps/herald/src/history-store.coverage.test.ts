import { TroopType } from "@bibliothecadao/types";
import { describe, expect, it, vi } from "vitest";
import { buildStoryEventPresentation } from "../../../packages/core/src/systems/story-event-formatter";
import { HistoryStore } from "./history-store";
import { manifest } from "./native/fixtures";
import { NativeDecoder } from "./native/decoder";
import releaseArchive from "./native/release-definitions.json";
import { WorldFold } from "./world-fold";

/** A store over a scripted database: the writer can commit a block between the reader's queries. */
const storeWithWriter = (commitDuringRowRead: boolean) => {
  const store = new HistoryStore("postgres://unused", "madara", "0x1", { storyModels: ["BattleEvent"] });
  const pool = (store as unknown as { pool: { query: unknown; end: () => Promise<void> } }).pool;
  const committed = [{ block: 30, own: false }];
  const progress = () => Math.max(...committed.map((row) => row.block));
  pool.query = vi.fn(async (sql: string) => {
    if (sql.includes("COUNT(*)")) return { rows: [{ total: String(committed.length) }] };
    if (sql.includes("FROM herald_history_progress")) return { rows: [{ complete_through_block: String(progress()) }] };
    if (sql.includes("FROM herald_history_events")) {
      const rows = committed.map(({ block }) => ({
        block_number: String(block),
        event_index: 0,
        game_id: "1",
        model: "BattleEvent",
        transaction_hash: `0x${block.toString(16)}`,
        transaction_index: 0,
        value: {},
      }));
      // The player's own sortie at 35 and its progress commit together while these rows are on their way back.
      if (commitDuringRowRead) committed.push({ block: 35, own: true });
      return { rows };
    }
    throw new Error(`unexpected SQL ${sql}`);
  });
  return store;
};

const read = (store: HistoryStore) =>
  store.queryEvents({ gameId: "1", model: "BattleEvent", owner: "0xabc", limit: 100, offset: 0 });

describe("a history page's completeness marker", () => {
  it("never certifies a story committed after its rows were read", async () => {
    const page = await read(storeWithWriter(true));
    // The rows hold the hostile hit at 30 only; the own sortie at 35 landed after them, so the page may not claim 35.
    expect(page.items.map((row) => row.block_number)).toEqual([30]);
    expect(page.complete_through_block).toBe(30);
  });

  it("certifies what it read when no writer interleaves", async () => {
    const page = await read(storeWithWriter(false));
    expect(page.items.map((row) => row.block_number)).toEqual([30]);
    expect(page.complete_through_block).toBe(30);
  });

  it("normalizes archived ranged troop categories in history queries, review snapshots, and restored checkpoints", async () => {
    const archivedStamina = (releaseArchive[0]!.definition.rules.troop_stamina_config ?? {}) as Record<string, unknown>;
    const legacyKey = Object.keys(archivedStamina).find(
      (key) =>
        key.startsWith("stamina_") &&
        key.endsWith("_max") &&
        key !== "stamina_knight_max" &&
        key !== "stamina_paladin_max" &&
        key !== "stamina_archer_max",
    )!;
    const stem = legacyKey.slice("stamina_".length, -"_max".length);
    const archivedCategory = `${stem[0]!.toUpperCase()}${stem.slice(1)}`;

    const store = new HistoryStore("postgres://unused", "madara", "0x1", {
      storyModels: ["StoryEvent", "BattleEvent"],
    });
    const pool = (store as unknown as { pool: { query: unknown; end: () => Promise<void> } }).pool;
    const storedStory = {
      block_number: "40",
      event_index: 1,
      game_id: "1",
      model: "StoryEvent",
      transaction_hash: "0x28",
      transaction_index: 0,
      value: {
        story: {
          ExplorerAddStory: { explorer_id: "7", category: archivedCategory, tier: "T1", amount: "4535000000000" },
        },
      },
    };
    const storedBattle = {
      block_number: "41",
      event_index: 2,
      game_id: "1",
      model: "BattleEvent",
      transaction_hash: "0x29",
      transaction_index: 0,
      value: { defender: { category: archivedCategory, tier: "T1" } },
    };
    pool.query = vi.fn(async (sql: string) => {
      if (sql.includes("COUNT(*)")) return { rows: [{ total: "2" }] };
      if (sql.includes("FROM herald_history_progress")) return { rows: [{ complete_through_block: "41" }] };
      if (sql.includes("FROM herald_game_review_snapshots")) {
        return {
          rows: [
            {
              snapshot: {
                game_id: "1",
                confirmed_block: 41,
                models: [
                  {
                    model: "ExplorerTroops",
                    rows: [{ key: "0x7", value: { troops: { category: archivedCategory } } }],
                  },
                ],
              },
            },
          ],
        };
      }
      if (sql.includes("FROM herald_history_events")) return { rows: [storedStory, storedBattle] };
      throw new Error(`unexpected SQL ${sql}`);
    });

    const page = await store.queryEvents({ gameId: "1", limit: 10, offset: 0 });
    expect((page.items[0]!.value.story as Record<string, Record<string, unknown>>).ExplorerAddStory!.category).toBe(
      TroopType.Archer,
    );
    expect((page.items[1]!.value.defender as Record<string, unknown>).category).toBe(TroopType.Archer);

    const cursor = await store.queryStoryCursor({ block: 1, transaction: 0, event: 0 }, 10);
    expect((cursor.items[0]!.value.story as Record<string, Record<string, unknown>>).ExplorerAddStory!.category).toBe(
      TroopType.Archer,
    );

    const frontier = await store.frontierHistory("1", 41);
    expect((frontier[0]!.value.story as Record<string, Record<string, unknown>>).ExplorerAddStory!.category).toBe(
      TroopType.Archer,
    );

    const presentation = buildStoryEventPresentation({
      entityId: 7,
      ownerAddress: "0x1",
      ownerName: null,
      rawStory: page.items[0]!.value.story as Record<string, unknown>,
      txHash: "0x28",
      storyType: "ExplorerAddStory",
      storyPayload: (page.items[0]!.value.story as Record<string, Record<string, unknown>>).ExplorerAddStory!,
      timestamp: 100,
      viewerAddress: null,
    });
    expect(presentation.description ?? presentation.title).toContain("+4,535");
    expect(presentation.description ?? presentation.title).toContain("Archer");

    const review = await store.reviewSnapshot("1");
    expect(
      (review as unknown as { models: { rows: { value: { troops: { category: string } } }[] }[] }).models[0]!.rows[0]!
        .value.troops.category,
    ).toBe(TroopType.Archer);

    const decoder = new NativeDecoder(manifest);
    const fold = new WorldFold(decoder.registry);
    const baseCheckpoint = fold.checkpoint();
    const explorerModel = baseCheckpoint.models.find((entry) => entry.model === "ExplorerTroops")!;
    explorerModel.rows.push({
      entity_id: "0x7",
      key: { game_id: "0x1", explorer_id: "0x7" },
      value: { game_id: "0x1", explorer_id: "0x7", troops: { category: archivedCategory, tier: "T1" } },
    });
    const restored = WorldFold.restore(decoder.registry, baseCheckpoint);
    expect((restored.gameRows("ExplorerTroops", "1")[0]!.value.troops as Record<string, unknown>).category).toBe(
      TroopType.Archer,
    );
  });
});
