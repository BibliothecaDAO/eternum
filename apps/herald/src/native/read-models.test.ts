import { buildNativePreset } from "../../../../config/deployer/clean/config/native-preset";
import { loadNativePresetConfiguration } from "../../../../config/deployer/clean/registrar/native-preset";
import { GAME_FAMILIES } from "../../../../config/source/common/native-preset-modes";
import type { GameType } from "../../../../config/source/common/types";
import { CairoCustomEnum, CairoOption, CairoOptionVariant } from "starknet";
import { createHeraldRequestHandler } from "../http";
import { WorldFold } from "../world-fold";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DAILY_QUEST_MODELS,
  dayAtIndex,
  readDailyQuest,
  REALM_SKIN_FAMILIES,
  totalSeasonDays,
} from "@bibliothecadao/eternum";
import { frontierSeasonOnePreset } from "../../../../config/source/frontier/season-one";
import { NativeFactStore, questWeek } from "@bibliothecadao/eternum/game-client";
import { realmName, RESOURCE_PRECISION, seasonGameName, worldBanes } from "@bibliothecadao/types";
import { getRealmNameById } from "@bibliothecadao/eternum";
import { buildAspectRoster } from "./aspect-roster";
import { buildNativeDirectory, directoryFact, FINALIZED_GAME_MODELS } from "./read-models";
import { loadNativeWorld } from "./load";
import type { MadaraRpc } from "../madara-rpc";
import type { FoldRow } from "../types";
import { gameRegistryRow } from "../../../../packages/core/src/test-support/game-registry";
import { nativeReleaseConstants } from "../../../../contracts/l3/world-native/schema/client.gen";
import { nativeCommandBits } from "../../../../contracts/l3/world-native/schema/commands.gen";
import {
  structureValue,
  explorerValue,
  manifest,
  chainRowsAfterSeeding,
  seedDerivedRows,
  gameRegistryEvent,
  receipt,
  rowEvent,
  rulesEvent,
  schema,
  setup,
  shardManifest,
  savedCheckpoint,
} from "./fixtures";

function gameEvent(game = "1", settled = "0", dev = "0", mode: GameType = "blitz", name = "Blitz") {
  return gameRegistryEvent({
    game_id: Number(game),
    name: "0x" + Buffer.from(name).toString("hex"),
    family: GAME_FAMILIES[mode],
    settled: BigInt(settled) !== 0n,
    dev_mode_on: BigInt(dev) !== 0n,
    start_settling_at: "10",
    start_main_at: "20",
    scheduled_end_at: "200",
    end_at: "200",
    seed: "42",
  });
}
function world() {
  const state = setup();
  state.native.applyReceipt(
    state.fold,
    receipt(
      chainRowsAfterSeeding(state.fold, state.decoder, [
        gameEvent(),
        gameEvent("2"),
        ...["1", "2"].map((game) => rowEvent("GameRelease", [game], { release_id: 1, created_release_id: 1 })),
        rulesEvent(),
        rulesEvent("2"),
        rowEvent("SettlementRules", ["1"], {
          registration_start: 5n,
          registration_limit: 96n,
          mode: new CairoCustomEnum({ Single: {} }),
          spacing: 8n,
        }),
        rowEvent("SettlementRules", ["2"], {
          registration_start: 5n,
          registration_limit: 2n,
          mode: new CairoCustomEnum({ Triple: {} }),
          spacing: 8n,
        }),
        rowEvent("SettlementProgress", ["1"], { registered: 2n, realm_count: 1n }),
        rowEvent("PlayerEntry", ["1", "0xaaa"], { player: 273n }),
        rowEvent("PlayerEntry", ["1", "0xbbb"], { player: 546n }),
        rowEvent("PlayerEntry", ["2", "0xccc"], { player: 819n }),
      ]),
    ),
    10,
    0,
  );
  return state;
}
function structure(id: string, category: string, owner: string, level = "0") {
  return rowEvent("Structure", ["1", id], {
    ...structureValue,
    owner,
    base: { ...structureValue.base, category, level },
  });
}

it("never lists deployment check games or counts them as Frontier seasons", () => {
  const { fold, native } = world();
  const name = BigInt("0x" + Buffer.from("check-frontier-abc").toString("hex"));
  native.applyReceipt(
    fold,
    receipt([
      gameRegistryEvent({
        name: String(name),
        start_settling_at: "10",
        start_main_at: "20",
        scheduled_end_at: "200",
        end_at: "200",
        seed: "42",
      }),
    ]),
    11,
    0,
  );
  const directory = buildNativeDirectory({ chain: "madara", confirmedBlock: 11, timestamp: 30, fold });
  expect(directory.games.map(({ game_id }) => game_id)).toEqual([2]);
});

it("names a home by its Realm only where its owner settled that held Realm, else by the home's own name", () => {
  const realmHome = (entity_id: number, owner: string, realm_id: number) => ({
    ...structureValue,
    game_id: 1,
    entity_id,
    owner,
    base: { ...structureValue.base, category: 1 },
    metadata: { ...structureValue.metadata, realm_id },
  });
  const rows: Record<string, Record<string, unknown>[]> = {
    GameRegistry: [gameRegistryRow({ game_id: 1, name: "0x" + Buffer.from("frontier-1").toString("hex") })],
    SliceRules: [{ game_id: 1, day_unit_seconds: 0, command_mask: 0n }],
    SettlementRules: [{ game_id: 1, registration_limit: 0, registration_start: 0, mode: "Single", spacing: 8 }],
    GameRelease: [{ game_id: 1, release_id: 40, created_release_id: 40 }],
    Structure: [realmHome(7, "0x111", 538), realmHome(8, "0x222", 539)],
    SettledRealm: [{ game_id: 1, realm_id: 538, home: 7n }],
  };
  const fold = {
    modelRows: (model: string) =>
      (rows[model] ?? []).map((value, index) => ({ key: String(index), value })) as FoldRow[],
    structurePosition: () => undefined,
    directoryRevision: () => 0,
  };
  const homeNames = (playerAddress: string) =>
    buildNativeDirectory({ chain: "0xa", confirmedBlock: 10, timestamp: 30, fold, playerAddress })
      .games.find((game) => game.game_id === 1)!
      .player_state!.structures.map(({ name }) => name);
  expect(homeNames("0x111")).toEqual([getRealmNameById(538)]);
  expect(homeNames("0x222")).toEqual([realmName(8)]);
  expect(realmName(8)).not.toBe(getRealmNameById(539));
  rows.GameRelease = [{ game_id: 1, release_id: 2, created_release_id: 2 }];
  expect(homeNames("0x222")).toEqual([getRealmNameById(539)]);
});

it("serves the player's Fragments and Ancient Seal per game, keeping positive balances visible when the shop is closed", () => {
  const release = nativeReleaseConstants.SEAL_RELEASE;
  const rows: Record<string, Record<string, unknown>[]> = {
    GameRegistry: [1, 2].map((game_id) =>
      gameRegistryRow({ game_id, name: "0x" + Buffer.from(`frontier-${game_id}`).toString("hex") }),
    ),
    SliceRules: [
      { game_id: 1, day_unit_seconds: 0, command_mask: BigInt(nativeCommandBits.BuySeal) },
      { game_id: 2, day_unit_seconds: 0, command_mask: 0n },
    ],
    SettlementRules: [1, 2].map((game_id) => ({
      game_id,
      registration_limit: 0,
      registration_start: 0,
      mode: "Single",
      spacing: 8,
    })),
    GameRelease: [1, 2].map((game_id) => ({ game_id, release_id: release, created_release_id: release })),
    Fragments: [
      { game_id: 1, account: "0x111", balance: 1_500n },
      { game_id: 2, account: "0x333", balance: 15n },
      { game_id: 2, account: "0x444", balance: 0n },
    ],
    Seal: [{ game_id: 1, account: "0x111", granted_at: 25n }],
    PackClaimed: [
      { game_id: 1, account: "0x222", pack_id: new CairoCustomEnum({ Welcome: {} }), claimed: true },
      { game_id: 1, account: "0x111", pack_id: new CairoCustomEnum({ Expedition: {} }), claimed: true },
    ],
  };
  const fold = {
    modelRows: (model: string) =>
      (rows[model] ?? []).map((value, index) => ({ key: String(index), value })) as FoldRow[],
    structurePosition: () => undefined,
    directoryRevision: () => 0,
  };
  const state = (gameId: number, playerAddress: string) =>
    buildNativeDirectory({ chain: "0xa", confirmedBlock: 10, timestamp: 30, fold, playerAddress }).games.find(
      (game) => game.game_id === gameId,
    )!.player_state!;
  expect([state(1, "0x111").fragments, state(1, "0x111").ancient_seal]).toEqual([1_500, true]);
  expect([state(1, "0x222").fragments, state(1, "0x222").ancient_seal]).toEqual([0, false]);
  expect([state(2, "0x111").fragments, state(2, "0x111").ancient_seal]).toEqual([null, false]);
  expect([state(2, "0x333").fragments, state(2, "0x333").ancient_seal]).toEqual([15, false]);
  expect([state(2, "0x444").fragments, state(2, "0x444").ancient_seal]).toEqual([null, false]);
  expect([state(1, "0x222").welcome_pack, state(1, "0x111").welcome_pack, state(2, "0x222").welcome_pack]).toEqual([
    true,
    false,
    false,
  ]);
  expect([state(1, "0x222").fragment_spends, state(2, "0x333").fragment_spends]).toEqual([["BuySeal"], []]);
  rows.GameRelease = [];
  expect(state(1, "0x111").fragment_spends).toEqual([]);
  expect(state(1, "0x111").fragments).toBe(1_500);
  expect(state(1, "0x222").fragments).toBeNull();
});

it("restores a player's held Realm registration before a settlement exists", () => {
  const { fold, native } = world();
  const input = { chain: "madara", confirmedBlock: 11, timestamp: 30, fold, playerAddress: "0x111" };
  const entry = () => buildNativeDirectory(input).games.find((game) => game.game_id === 1)!.player_state!;
  expect(entry().held_realm_id).toBeNull();
  expect(entry().has_home_source).toBe(false);
  expect(entry().taken_realm_ids).toEqual([]);
  native.applyReceipt(
    fold,
    receipt([
      rowEvent("EntryEntitlement", ["1", "0x111"], {
        realm_id: 711n,
        pass_kind: 2n,
        metadata_1: 0n,
        metadata_2: 0n,
        metadata_3: 0n,
      }),
    ]),
    11,
    0,
  );
  expect(entry().held_realm_id).toBe(711);
  expect(entry().has_home_source).toBe(true);
  expect(entry().taken_realm_ids).toEqual([711]);
  const other = buildNativeDirectory({ ...input, playerAddress: "0x222" }).games.find(
    (game) => game.game_id === 1,
  )!.player_state!;
  expect(other.has_home_source).toBe(false);
  expect(other.taken_realm_ids).toEqual([711]);
  expect(entry().settled).toBe(false);
  expect(
    buildNativeDirectory({ ...input, playerAddress: "0x222" }).games.find((game) => game.game_id === 1)!.player_state!
      .held_realm_id,
  ).toBeNull();
});

it("projects a late campaign source without marking any NFT as taken", () => {
  const { fold, native } = world();
  native.applyReceipt(
    fold,
    receipt([
      rowEvent("EntryEntitlement", ["1", "0x111"], {
        realm_id: 0n,
        pass_kind: 3n,
        metadata_1: 711n,
        metadata_2: 1n,
        metadata_3: 0n,
      }),
    ]),
    11,
    0,
  );
  const entry = buildNativeDirectory({
    chain: "madara",
    confirmedBlock: 11,
    timestamp: 30,
    fold,
    playerAddress: "0x111",
  }).games.find((game) => game.game_id === 1)!.player_state!;
  expect(entry.has_home_source).toBe(true);
  expect(entry.held_realm_id).toBeNull();
  expect(entry.taken_realm_ids).toEqual([]);
});

describe("native directory", () => {
  it("fills a finalized game's rows a checkpoint saved before it kept them from its review snapshot, without folding again", async () => {
    const { fold, native, decoder } = world();
    const home = { ...structureValue, owner: "0x111", base: { ...structureValue.base, category: "1" } };
    native.applyReceipt(
      fold,
      receipt([
        rowEvent("Structure", ["1", "7"], { ...home, metadata: { ...structureValue.metadata, realm_id: 538 } }),
        rowEvent("SettledRealm", ["1", "538"], { home: 7n }),
      ]),
      11,
      0,
    );
    native.applyReceipt(fold, receipt([gameEvent("1", "1")]), 13, 0);
    const review = fold.reviewSnapshot(1, 13);
    fold.evictFinalizedGames();
    const dropped = new Set(["GameRelease", "SettledRealm"]);
    const saved = await savedCheckpoint(fold);
    const beforeItKeptThem = {
      ...saved,
      finalized_models: undefined,
      models: saved.models.map(({ model, rows }) => ({
        model,
        rows: dropped.has(model) ? rows.filter(({ key }) => BigInt(key.game_id as string) !== 1n) : rows,
      })),
    };
    const reviewModelRows = vi.fn(async (models: readonly string[]) =>
      review.models
        .filter(({ model }) => models.includes(model))
        .map(({ model, rows }) => ({ gameId: "1", model, rows })),
    );
    const load = (finalizedModels: readonly string[] | undefined) =>
      loadNativeWorld({
        chain: "madara",
        native,
        rpc: { blockNumber: async () => 13, readBlock: vi.fn() } as unknown as MadaraRpc,
        checkpointStore: {
          initialize: vi.fn(),
          save: vi.fn(),
          load: async () => ({
            confirmedBlock: 13,
            fold: WorldFold.restore(decoder.registry, beforeItKeptThem),
            finalizedModels,
          }),
        },
        history: {
          frontierHistory: async () => [],
          appendEvents: vi.fn(),
          historyProgress: async () => 13,
          reviewModelRows,
        },
      });
    const names = (loaded: WorldFold) =>
      buildNativeDirectory({ chain: "madara", confirmedBlock: 13, timestamp: 30, fold: loaded, playerAddress: "0x111" })
        .games.find((game) => game.game_id === 1)!
        .player_state!.structures.map(({ name }) => name);
    expect(() => names(WorldFold.restore(decoder.registry, beforeItKeptThem))).toThrow("GameRelease");

    const filled = await load(undefined);
    expect(names(filled.fold)).toEqual([getRealmNameById(538)]);
    expect(filled.metrics.finalized_rows_filled).toBe(2);
    expect(filled.fold.gameRows("SettledRealm", "1").map(({ value }) => BigInt(value.home as string))).toEqual([7n]);
    expect((await savedCheckpoint(filled.fold)).finalized_models).toEqual([...FINALIZED_GAME_MODELS].sort());

    reviewModelRows.mockClear();
    expect((await load([...FINALIZED_GAME_MODELS])).metrics.finalized_rows_filled).toBe(0);
    expect(reviewModelRows).not.toHaveBeenCalled();
  });

  it("names each held realm's Aspect, whether it holds a Wonder and the skin family its owner equipped, as the facts record them", () => {
    const { fold, native } = world();
    const { BASE_REALM_SKIN, DEFAULT_REALM_SKIN } = REALM_SKIN_FAMILIES;
    native.applyReceipt(
      fold,
      receipt([
        rowEvent("Structure", ["1", "7"], {
          ...structureValue,
          owner: "0x111",
          base: { ...structureValue.base, category: "1" },
          metadata: { ...structureValue.metadata, has_wonder: true },
        }),
        structure("8", "1", "0x111"),
        rowEvent("HomeAspect", ["1", "7"], { aspect: 3n }),
        rowEvent("RealmSkin", ["1", "8"], { family: BASE_REALM_SKIN }),
      ]),
      11,
      0,
    );
    const input = { chain: "madara", confirmedBlock: 11, timestamp: 30, fold, playerAddress: "0x111" };
    const held = buildNativeDirectory(input).games.find((game) => game.game_id === 1)!.player_state!.structures;
    expect(
      held.map(({ entity_id, aspect, has_wonder, realm_skin }) => ({ entity_id, aspect, has_wonder, realm_skin })),
    ).toEqual([
      { entity_id: 7, aspect: 3, has_wonder: true, realm_skin: DEFAULT_REALM_SKIN },
      { entity_id: 8, aspect: null, has_wonder: false, realm_skin: BASE_REALM_SKIN },
    ]);

    const revision = fold.directoryRevision();
    native.applyReceipt(fold, receipt([rowEvent("RealmSkin", ["1", "7"], { family: BASE_REALM_SKIN })]), 12, 0);
    expect(fold.directoryRevision()).toBe(revision + 1);

    native.applyReceipt(fold, receipt([gameEvent("1", "1")]), 13, 0);
    expect(fold.finalizedGameIds()).toContain("1");
    fold.evictFinalizedGames();
    const closed = buildNativeDirectory({ ...input, confirmedBlock: 13 }).games.find((game) => game.game_id === 1)!;
    expect(closed.player_state!.structures.map(({ realm_skin }) => realm_skin)).toEqual([
      BASE_REALM_SKIN,
      BASE_REALM_SKIN,
    ]);
  });

  it("keeps a finalized game's gift Seal purchases, so a code nobody listed before the end can still be minted", () => {
    const { fold, native } = world();
    native.applyReceipt(fold, receipt([rowEvent("GiftSealPurchase", ["1", "1"], { buyer: "0xa1" })]), 11, 0);
    native.applyReceipt(fold, receipt([gameEvent("1", "1")]), 13, 0);
    expect(fold.finalizedGameIds()).toContain("1");
    fold.evictFinalizedGames();
    expect(fold.modelRows("GiftSealPurchase").map(({ value }) => BigInt(value.buyer as string))).toEqual([0xa1n]);
  });

  it("keeps a finalized Season 1's Seal holders on its Aspect roster", () => {
    const { fold, native, decoder } = world();
    native.applyReceipt(
      fold,
      receipt(
        chainRowsAfterSeeding(fold, decoder, [
          rowEvent("RaceRules", ["1"], {
            season_days: 30n,
            stage_height: 2000n,
            clear_mist_percent: 120n,
            second_wind_percent: 120n,
            pale_moon_percent: 80n,
            spoils_percent: 120n,
          }),
          structure("7", "1", "0x111"),
          structure("8", "1", "0x222"),
          rowEvent("HomeAspect", ["1", "7"], { aspect: 2 }),
          rowEvent("HomeAspect", ["1", "8"], { aspect: 2 }),
          rowEvent("Seal", ["1", "0x111"], { granted_at: 25n }),
          gameEvent("1", "1", "0", "frontier", seasonGameName(1_900_000_000)),
        ]),
      ),
      11,
      0,
    );
    expect(fold.finalizedGameIds()).toContain("1");
    const roster = () =>
      buildAspectRoster((model) => fold.modelRows(model), "1", 2)!.map(({ owner, ancient_seal }) => [
        owner,
        ancient_seal,
      ]);
    const holders = [
      ["0x111", true],
      ["0x222", false],
    ];
    expect(roster()).toEqual(holders);
    fold.evictFinalizedGames();
    expect(roster()).toEqual(holders);
  });

  it("reads native entries, structures and the clock without mirrored configuration rows", () => {
    const { fold, native } = world();
    native.applyReceipt(
      fold,
      receipt([
        structure("7", "1", "0x111"),
        structure("8", "5", "0x111"),
        structure("9", "3", "0x222"),
        ...[7, 8, 9].map((id) =>
          rowEvent("TileOccupancy", ["1", "0", String(id), "0"], {
            entity_id: String(id),
            category: "1",
            is_structure: true,
          }),
        ),
      ]),
      11,
      0,
    );
    const input = { chain: "madara", confirmedBlock: 11, timestamp: 30, fold, playerAddress: "0x111" };
    const entry = buildNativeDirectory(input).games.find((game) => game.game_id === 1)!;
    expect(entry).toMatchObject({
      name: "Blitz",
      mode: "blitz",
      expedition: null,
      status: "Live",
      player_count: 1,
      player_state: {
        registered: true,
        settled: true,
        held_realm_id: null,
        structures: [
          { entity_id: 7, category: 1, level: 0, realm_id: 0, coord_x: 7, coord_y: 0, resources_packed: "0" },
          { entity_id: 8, category: 5, level: 0, realm_id: 0, coord_x: 8, coord_y: 0, resources_packed: "0" },
        ],
      },
      registration: { count: 2, max: 96, start_at: 5 },
      settled_realms_count: 1,
      settled_villages_count: 1,
    });
    expect(buildNativeDirectory({ ...input, timestamp: 19 }).games[1].status).toBe("Registration");
    expect(buildNativeDirectory({ ...input, timestamp: 200 }).games[1].status).toBe("Ended");
    native.applyReceipt(fold, receipt([gameEvent("1", "1")]), 12, 0);
    expect(buildNativeDirectory(input).games[1].status).toBe("Settled");
    expect(fold.gameplayAccounts(1)).toEqual(new Set(["0x111", "0x222"]));
    const models = fold.reviewSnapshot(1, 12).models.map(({ model }) => model);
    for (const name of ["LastBattle", "WorldConfig", "PresetConfig", "BlitzSettlement"])
      expect(models).not.toContain(name);
    expect(models).toContain("ResourceProduction");
    native.applyReceipt(fold, receipt([gameEvent("1", "1", "0", "frontier")]), 13, 0);
    expect(buildNativeDirectory(input).games.find((game) => game.game_id === 1)?.mode).toBe("frontier");
  });

  it("publishes each expedition's day unit and seed, and null for Blitz", () => {
    const { fold, native, decoder } = world();
    const derived = chainRowsAfterSeeding(fold, decoder, [
      gameEvent("1", "0", "0", "frontier"),
      gameEvent("2", "0", "0", "frontier"),
      gameEvent("3", "0", "0", "blitz"),
      rulesEvent("1", "120"),
      rulesEvent("2", "14400"),
      rulesEvent("3", "0"),
      rowEvent("SettlementRules", ["3"], {
        registration_start: 5n,
        registration_limit: 96n,
        mode: new CairoCustomEnum({ Single: {} }),
        spacing: 8n,
      }),
    ]);
    native.applyReceipt(fold, receipt(derived), 12, 0);

    const games = buildNativeDirectory({ chain: "madara", confirmedBlock: 12, timestamp: 30, fold }).games;
    expect(games.find(({ game_id }) => game_id === 1)).toMatchObject({
      mode: "frontier",
      expedition: { day_unit_seconds: 120, seed: "42" },
    });
    expect(games.find(({ game_id }) => game_id === 2)).toMatchObject({
      mode: "frontier",
      expedition: { day_unit_seconds: 14400, seed: "42" },
    });
    expect(games.find(({ game_id }) => game_id === 3)).toMatchObject({
      mode: "blitz",
      expedition: null,
    });
  });

  it("keeps the player's directory and the clear receipt when a Frontier site and its guard are removed", async () => {
    const { fold, native, decoder } = world();
    const site = {
      category: 9,
      initial_guard_count: 1_000_000_000_000n,
      alt: false,
      col: 1764,
      row: 50,
      clear: new CairoOption(CairoOptionVariant.None),
    };
    native.applyReceipt(
      fold,
      receipt([
        ...chainRowsAfterSeeding(fold, decoder, [gameEvent("1", "0", "0", "frontier"), rulesEvent("1", "120")]),
        structure("7", "1", "0x111"),
        structure("6", "9", "0x0"),
        rowEvent("ExpeditionSite", ["1", "6"], site),
        rowEvent("Guard", ["1", "6", "0"], {
          troops: explorerValue("6", site.initial_guard_count).troops,
          destroyed_tick: 0,
          oaths: 0,
          antidote: { rank: 0, expires_at: 0 },
        }),
        rowEvent("TileOccupancy", ["1", "0", "1764", "50"], { entity_id: "6", category: "42", is_structure: true }),
      ]),
      11,
      0,
    );
    const input = { chain: "madara", confirmedBlock: 12, timestamp: 30, fold, playerAddress: "0x111" };
    const before = buildNativeDirectory(input).games.find(({ game_id }) => game_id === 1)!.player_state;
    const deleted = (model: string, keys: string[]) => ({
      from_address: manifest.world.address,
      keys: [
        ...schema.games.events.find(({ name }) => name === "RowDeleted")!.prefix,
        "1",
        schema.models.find(({ name }) => name === model)!.identity,
      ],
      data: [String(keys.length), ...keys],
    });
    native.applyReceipt(
      fold,
      receipt([
        rowEvent("ExpeditionSite", ["1", "6"], {
          ...site,
          clear: new CairoOption(CairoOptionVariant.Some, {
            xp: 85n,
            explorer_id: 201n,
            home_id: 7n,
            reward: new CairoOption(CairoOptionVariant.Some, { resource_type: 38, amount: 3_000_000_000_000n }),
          }),
        }),
        deleted("TileOccupancy", ["1", "0", "1764", "50"]),
        deleted("Guard", ["1", "6", "0"]),
        deleted("Structure", ["1", "6"]),
      ]),
      12,
      0,
    );
    const after = buildNativeDirectory(input).games.find(({ game_id }) => game_id === 1)!.player_state;
    expect(after).toEqual(before);
    expect(after!.structures.map(({ entity_id }) => entity_id)).toEqual([7]);
    expect(fold.modelRows("Structure").map(({ value }) => value.entity_id)).toEqual(["0x7"]);
    expect(fold.structurePosition("1", "6")).toBeUndefined();
    expect(fold.modelRows("Guard")).toEqual([]);
    const retained = fold.modelRows("ExpeditionSite");
    expect(retained).toHaveLength(1);
    expect(retained[0]!.value).toMatchObject({ category: "0x9", col: "0x6e4", row: "0x32" });
    // Read by its entity, whichever region it stands in: the Feed names a fight's beast far from the player.
    expect(fold.expeditionSite("1", "6")).toEqual(retained[0]!.value);
    expect(fold.expeditionSite("1", "7")).toBeUndefined();
    const restored = WorldFold.restore(decoder.registry, await savedCheckpoint(fold));
    expect(restored.modelRows("ExpeditionSite")).toEqual(retained);
    expect(buildNativeDirectory({ ...input, fold: restored })).toEqual(buildNativeDirectory(input));
    native.applyReceipt(fold, receipt([gameEvent("1", "1", "0", "frontier")]), 13, 0);
    fold.evictFinalizedGames();
    expect(buildNativeDirectory(input).games.find(({ game_id }) => game_id === 1)!.player_state!.structures).toEqual(
      after!.structures,
    );
  });

  it("publishes a structure level-up and invalidates the directory fact", () => {
    const { fold, native } = world();
    native.applyReceipt(
      fold,
      receipt([
        structure("7", "1", "0x111", "1"),
        rowEvent("TileOccupancy", ["1", "0", "7", "0"], {
          entity_id: "7",
          category: "1",
          is_structure: true,
        }),
      ]),
      11,
      0,
    );
    const input = { chain: "madara", confirmedBlock: 11, timestamp: 30, fold, playerAddress: "0x111" };
    const before = buildNativeDirectory(input).games.find(({ game_id }) => game_id === 1)!.player_state!.structures[0]!;
    const beforeFact = directoryFact("Structure", fold.modelRows("Structure")[0]!.value);

    native.applyReceipt(fold, receipt([structure("7", "1", "0x111", "2")]), 12, 0);

    const after = buildNativeDirectory({ ...input, confirmedBlock: 12 }).games.find(({ game_id }) => game_id === 1)!
      .player_state!.structures[0]!;
    const afterFact = directoryFact("Structure", fold.modelRows("Structure")[0]!.value);
    expect(before.level).toBe(1);
    expect(after.level).toBe(2);
    expect(afterFact).not.toEqual(beforeFact);
  });

  it("publishes each Aspect's homes on a game with Aspects, 0 for an Aspect none joined, and none on a game without", () => {
    const { fold, native, decoder } = world();
    // The S1 preset's sixteen Orders, each in its Aspect; the order of the list is the preset's, not read here.
    const orders = [0, 1, 2, 3, 4, 4, 3, 4, 4, 1, 2, 2, 1, 1, 3, 3, 2];
    native.applyReceipt(
      fold,
      receipt(
        chainRowsAfterSeeding(fold, decoder, [
          rowEvent("AspectRules", ["1"], { orders }),
          rowEvent("AspectMembers", ["1", "1"], { members: 3n }),
          rowEvent("AspectMembers", ["1", "3"], { members: 1n }),
        ]),
      ),
      11,
      0,
    );
    const input = { chain: "madara", confirmedBlock: 11, timestamp: 30, fold };
    const members = (gameId: number) =>
      buildNativeDirectory(input).games.find(({ game_id }) => game_id === gameId)!.aspect_members;
    expect(members(1)).toEqual({ 1: 3, 2: 0, 3: 1, 4: 0 });
    expect(members(2)).toBeNull();

    const revision = fold.directoryRevision();
    native.applyReceipt(fold, receipt([rowEvent("AspectMembers", ["1", "2"], { members: 1n })]), 12, 0);
    expect(fold.directoryRevision()).not.toBe(revision);
    expect(members(1)).toEqual({ 1: 3, 2: 1, 3: 1, 4: 0 });
  });

  it("publishes each Aspect's hyperstructure height and finish height from RaceRules and AspectHyperstructure", () => {
    const { fold, native, decoder } = world();
    native.applyReceipt(
      fold,
      receipt(
        chainRowsAfterSeeding(fold, decoder, [
          rowEvent("RaceRules", ["1"], {
            season_days: 30n,
            stage_height: 2000n,
            clear_mist_percent: 120n,
            second_wind_percent: 120n,
            pale_moon_percent: 80n,
            spoils_percent: 120n,
          }),
          rowEvent("AspectHyperstructure", ["1", "1"], { height: 6400n }),
          rowEvent("AspectHyperstructure", ["1", "2"], { height: 7850n }),
        ]),
      ),
      11,
      0,
    );
    const input = { chain: "madara", confirmedBlock: 11, timestamp: 30, fold };
    const race = (gameId: number) =>
      buildNativeDirectory(input).games.find(({ game_id }) => game_id === gameId)!.aspect_race;
    expect(race(1)).toEqual({
      finish_height: 10000,
      season_days: 30,
      heights: { 1: 6400, 2: 7850, 3: 0, 4: 0 },
      triumph_percents: { 1: 120, 2: 120, 3: 80, 4: 120 },
      winner: null,
    });
    expect(race(2)).toBeNull();

    const revision = fold.directoryRevision();
    native.applyReceipt(fold, receipt([rowEvent("AspectHyperstructure", ["1", "3"], { height: 4100n })]), 12, 0);
    expect(fold.directoryRevision()).not.toBe(revision);
    expect(race(1)).toEqual({
      finish_height: 10000,
      season_days: 30,
      heights: { 1: 6400, 2: 7850, 3: 4100, 4: 0 },
      triumph_percents: { 1: 120, 2: 120, 3: 80, 4: 120 },
      winner: null,
    });

    const resultRevision = fold.directoryRevision();
    native.applyReceipt(
      fold,
      receipt([
        rowEvent("RaceResult", ["1"], {
          winner: new CairoOption(CairoOptionVariant.Some, 2n),
          ended_at: 200n,
          scheduled_end_at: 500n,
        }),
      ]),
      13,
      0,
    );
    expect(fold.directoryRevision()).not.toBe(resultRevision);
    expect(race(1)?.winner).toBe(2);

    const raceRevision = fold.directoryRevision();
    seedDerivedRows(fold, decoder, [
      rowEvent("RaceRules", ["1"], {
        season_days: 28n,
        stage_height: 2000n,
        clear_mist_percent: 120n,
        second_wind_percent: 120n,
        pale_moon_percent: 80n,
        spoils_percent: 120n,
      }),
    ]);
    expect(fold.directoryRevision()).not.toBe(raceRevision);
    expect(race(1)?.season_days).toBe(28);
    expect(buildNativeDirectory(input).games.find(({ game_id }) => game_id === 2)!.quest_bonus_percent).toBeNull();

    const altarRevision = fold.directoryRevision();
    native.applyReceipt(
      fold,
      receipt(
        chainRowsAfterSeeding(fold, decoder, [
          rowEvent("DeepRules", ["1"], {
            ring_spacing: 5n,
            growth: [1n, 2n],
            edge_rings: 1n,
            beasts: [{ count: 100n, bow: false }],
            loss_per_tick: 10n,
            core_per_tick: 10n,
            mine_per_tick: 10n,
            building_pay: { center: 10n, ring: 5n },
            altar_threshold: 1000n,
          }),
          rowEvent("AltarBar", ["1", "1"], { charge: 320n }),
          rowEvent("TriumphDay", ["1", "1", "2"], { day: 0n }),
        ]),
      ),
      14,
      0,
    );
    expect(fold.directoryRevision()).not.toBe(altarRevision);
    expect(race(1)?.altar_threshold).toBe(1000);
    expect(race(1)?.altars).toEqual({ 1: 320, 2: 0, 3: 0, 4: 0 });
    expect(race(1)?.triumph_days?.[1]).toEqual([{ stage: 2, day: 0 }]);
  });

  it("derives Frontier aspect_race.season_days from the game's actual calendar rather than static RaceRules.season_days", () => {
    const { fold, native, decoder } = setup();
    const startMainAt = 1_795_971_480;
    const dayUnitSeconds = 3_600;
    const seed = 42n;
    const endAt = dayAtIndex(
      {
        seed,
        startMainAt,
        scheduledEndAt: startMainAt + 200 * dayUnitSeconds,
        endAt: startMainAt + 200 * dayUnitSeconds,
        dayUnitSeconds,
      },
      13,
    ).end;
    const calendar = { seed, startMainAt, scheduledEndAt: endAt, endAt, dayUnitSeconds };
    native.applyReceipt(
      fold,
      receipt(
        chainRowsAfterSeeding(fold, decoder, [
          gameRegistryEvent({
            game_id: 1,
            name: "0x" + Buffer.from("testnet-1795971480").toString("hex"),
            family: GAME_FAMILIES.frontier,
            settled: false,
            dev_mode_on: true,
            clock_scale: 4,
            start_settling_at: String(startMainAt - 60),
            start_main_at: String(startMainAt),
            scheduled_end_at: String(endAt),
            end_at: String(endAt),
            seed: String(seed),
          }),
          rulesEvent("1", String(dayUnitSeconds)),
          rowEvent("SettlementRules", ["1"], {
            registration_start: 5n,
            registration_limit: 96n,
            mode: new CairoCustomEnum({ Single: {} }),
            spacing: 8n,
          }),
          rowEvent("RaceRules", ["1"], {
            season_days: 50n,
            stage_height: 2000n,
            clear_mist_percent: 120n,
            second_wind_percent: 120n,
            pale_moon_percent: 80n,
            spoils_percent: 120n,
          }),
        ]),
      ),
      11,
      0,
    );
    const entry = buildNativeDirectory({ chain: "madara", confirmedBlock: 11, timestamp: startMainAt + 60, fold })
      .games[0]!;
    expect(totalSeasonDays(calendar)).toBe(14);
    expect(entry.aspect_race?.season_days).toBe(14);
  });

  it("publishes the player's current quest from core's readDailyQuest, including storage-clipped LaborGrant amounts", () => {
    const { fold, native, decoder } = world();
    const baseCounts = [1, 1, 1, 1, 1, 2, 15];
    const expectedQuest = questWeek(42n, 0).find(({ day }) => day === 0)!.quest;
    const expectedTarget = baseCounts[expectedQuest]!;
    native.applyReceipt(
      fold,
      receipt(
        chainRowsAfterSeeding(fold, decoder, [
          gameEvent("1", "0", "0", "frontier", "Frontier"),
          rulesEvent("1", "3600"),
          rowEvent("QuestRules", ["1"], {
            base_counts: baseCounts,
            labor: 1000n,
            essence: 1500n,
            bonus_percent: 150,
          }),
          rowEvent("Structure", ["1", "7"], {
            ...structureValue,
            owner: "0x111",
            base: { ...structureValue.base, category: "1", level: "0" },
            metadata: { ...structureValue.metadata, realm_id: 538 },
          }),
          rowEvent("EntryEntitlement", ["1", "0x111"], {
            realm_id: 538n,
            pass_kind: 2n,
            metadata_1: 0n,
            metadata_2: 0n,
            metadata_3: 0n,
          }),
          rowEvent("SettledRealm", ["1", "538"], { home: 7n }),
          rowEvent("QuestProgress", ["1", "7", "0"], { progress: 1n, completed_level: 0 }),
        ]),
      ),
      11,
      0,
    );
    const readGame = (confirmedBlock: number) =>
      buildNativeDirectory({
        chain: "madara",
        confirmedBlock,
        timestamp: 30,
        fold,
        playerAddress: "0x111",
      }).games.find(({ game_id }) => game_id === 1)!;
    expect(readGame(11).quest_bonus_percent).toBe(50);
    const readQuest = (confirmedBlock: number) => readGame(confirmedBlock).player_state?.today_quest;
    expect(readQuest(11)).toEqual({
      quest_id: expectedQuest,
      progress: 1,
      target: expectedTarget,
      labor: 10_000,
    });

    native.applyReceipt(
      fold,
      receipt([
        rowEvent("QuestProgress", ["1", "7", "0"], { progress: BigInt(expectedTarget), completed_level: 1 }),
        rowEvent("LaborGrant", ["1", "7", "0"], {
          account: 0x111n,
          amount: 900n * BigInt(RESOURCE_PRECISION),
          essence: 1500n * BigInt(RESOURCE_PRECISION),
        }),
      ]),
      12,
      0,
    );
    expect(readQuest(12)).toEqual({
      quest_id: expectedQuest,
      progress: expectedTarget,
      target: expectedTarget,
      labor: 900,
    });
  });

  it("matches core readDailyQuest on Seal bonus and WorldBane override paths", () => {
    const { fold, native, decoder } = world();
    const bane = worldBanes[0];
    const baneDay = frontierSeasonOnePreset.banes.quietDays;
    const now = dayAtIndex(
      { seed: 42n, startMainAt: 20, endAt: 200, scheduledEndAt: 200, dayUnitSeconds: 5 },
      baneDay,
    ).start;
    native.applyReceipt(
      fold,
      receipt(
        chainRowsAfterSeeding(fold, decoder, [
          gameEvent("1", "0", "0", "frontier", "Frontier"),
          rulesEvent("1", "5"),
          rowEvent("QuestRules", ["1"], {
            base_counts: [1, 1, 1, 1, 1, 2, 15],
            labor: 1000n,
            essence: 1500n,
            bonus_percent: 150,
          }),
          rowEvent("BaneRules", ["1"], {
            chance_step: frontierSeasonOnePreset.banes.chanceStep,
            quorum_percent: 25,
            beast_percent: 150,
            stamina_percent: 50,
            production_percent: 50,
            quest_counts: [3n, 6n, 9n, 12n, 20n, 40n, 60n, 80n, 2500n, 6000n, 10000n, 15000n],
          }),
          structure("7", "1", "0x111", "0"),
          rowEvent("HomeAspect", ["1", "7"], { aspect: 2 }),
          rowEvent("Seal", ["1", "0x111"], { granted_at: 25n }),
          rowEvent("WorldBane", ["1", String(baneDay)], { kind: bane.id }),
          rowEvent("QuestProgress", ["1", "7", String(baneDay)], { progress: 2n, completed_level: 0 }),
        ]),
      ),
      11,
      0,
    );
    const fullStore = new NativeFactStore();
    fullStore.applyFacts(
      [...new Set(DAILY_QUEST_MODELS)].flatMap((model) =>
        fold.gameRows(model, "1").map(({ key, value }) => ({ model, key, value })),
      ),
    );
    fullStore.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: now });
    const core = readDailyQuest(fullStore, 1, 7, now)!.reading.known!;
    const directory = buildNativeDirectory({
      chain: "madara",
      confirmedBlock: 11,
      timestamp: now,
      fold,
      playerAddress: "0x111",
    }).games.find(({ game_id }) => game_id === 1)!;
    expect(directory.player_state?.today_quest).toEqual({
      quest_id: bane.quest,
      progress: 2,
      target: 3,
      labor: 24_000,
    });
    expect(directory.player_state?.today_quest).toEqual({
      quest_id: core.quest.id,
      progress: Number(core.progress),
      target: Number(core.target),
      labor: Number(core.reward.labor) / RESOURCE_PRECISION,
    });
  });

  // The old-state dev incident: a clear deleted the site's TileOccupancy and the player took the site.
  // The player's directory still answers; the tile-less site is listed without a position and reported.
  it("answers a player who cleared a Frontier site, through the season's close", () => {
    const { fold, native, decoder } = world();
    native.applyReceipt(
      fold,
      receipt(chainRowsAfterSeeding(fold, decoder, [gameEvent("1", "0", "0", "frontier"), rulesEvent("1", "120")])),
      11,
      0,
    );
    const RIFT = "9";
    const site = (clear: CairoOption<unknown>) =>
      rowEvent("ExpeditionSite", ["1", "6"], {
        category: RIFT,
        initial_guard_count: 1000n,
        alt: false,
        col: 1764n,
        row: 50n,
        clear,
      });
    const none = () => new CairoOption(CairoOptionVariant.None);
    native.applyReceipt(
      fold,
      receipt([
        structure("1", "1", "0x111"),
        structure("6", RIFT, "0x0"),
        site(none()),
        rowEvent("TileOccupancy", ["1", "0", "1764", "50"], { entity_id: "6", category: RIFT, is_structure: true }),
      ]),
      12,
      0,
    );
    const vacated = {
      from_address: manifest.world.address,
      keys: [
        ...schema.games.events.find(({ name }) => name === "RowDeleted")!.prefix,
        "1",
        schema.models.find(({ name }) => name === "TileOccupancy")!.identity,
      ],
      data: ["4", "1", "0", "1764", "50"],
    };
    native.applyReceipt(
      fold,
      receipt([
        structure("6", RIFT, "0x111"),
        site(new CairoOption(CairoOptionVariant.Some, { xp: 85n, explorer_id: 2n, home_id: 1n, reward: none() })),
        vacated,
      ]),
      13,
      0,
    );

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const input = { chain: "madara", confirmedBlock: 13, timestamp: 30, fold, playerAddress: "0x111" };
    const entry = buildNativeDirectory(input).games.find((game) => game.game_id === 1)!;
    expect(entry.player_state?.structures).toContainEqual(
      expect.objectContaining({ entity_id: 6, category: 9, coord_x: null, coord_y: null }),
    );
    expect(entry.player_state?.settled).toBe(true);
    expect(warn).toHaveBeenCalledWith(
      JSON.stringify({ event: "herald_directory_structure_unplaced", game_id: "1", entity_id: "6", category: 9 }),
    );

    // The season closes and its rows beyond the directory are evicted: the player's directory still answers.
    native.applyReceipt(fold, receipt([gameEvent("1", "1", "0", "frontier")]), 14, 0);
    expect(fold.finalizedGameIds()).toContain("1");
    fold.evictFinalizedGames();
    const closed = buildNativeDirectory({ ...input, confirmedBlock: 14 }).games.find((game) => game.game_id === 1)!;
    expect(closed.player_state?.settled).toBe(true);
    expect(closed.player_state?.structures).toContainEqual(expect.objectContaining({ entity_id: 6, coord_x: null }));
    warn.mockRestore();
  });

  it("fails loudly for missing native rules instead of publishing guessed scores", () => {
    const { fold, native } = setup();
    native.applyReceipt(fold, receipt([gameEvent()]), 10, 0);
    expect(() => buildNativeDirectory({ chain: "madara", confirmedBlock: 10, timestamp: 30, fold })).toThrow(
      "Missing native SettlementRules",
    );
  });
});

it.each(["Blitz", "check-blitz-abc"])(
  "finalizes and evicts %s identically live and on replay, keeping a running season",
  async (name) => {
    const tileData = (game: string) => {
      const model = schema.models.find(({ name }) => name === "TileOpt")!;
      const layout = schema.games.events.find(({ name }) => name === "RowMemberSet")!;
      return {
        from_address: manifest.world.address,
        keys: [...layout.prefix, "1", model.identity, model.members[0].id!],
        data: ["4", game, "0", "5", "5", "1", "2"],
      };
    };
    const finalized = [
      structure("7", "1", "0x111"),
      rowEvent("TileOccupancy", ["1", "0", "7", "0"], { entity_id: 7n, category: 1n, is_structure: true }),
      rowEvent("TileOpt", ["1", "0", "5", "5"], { data: 1n }),
      rowEvent("TileOpt", ["2", "0", "5", "5"], { data: 1n }),
      gameEvent("2", "0", "0", "frontier"),
      gameEvent("1", "1", "0", "blitz", name),
    ];
    const readModels = (fold: WorldFold) =>
      buildNativeDirectory({
        chain: "madara",
        confirmedBlock: 11,
        timestamp: 500,
        fold,
        playerAddress: "0x111",
      });

    const live = world();
    live.native.applyReceipt(live.fold, receipt(finalized), 11, 0);
    const before = readModels(live.fold);
    expect(live.fold.finalizedGameIds()).toContain("1");
    if (name.startsWith("check-")) expect(before.games.map(({ game_id }) => game_id)).not.toContain(1);
    expect(live.fold.reviewSnapshot("1", 11).models.some(({ model }) => model === "TileOpt")).toBe(true);
    live.fold.evictFinalizedGames();
    live.native.applyReceipt(live.fold, receipt([tileData("1"), tileData("2")]), 12, 0);
    expect(readModels(live.fold)).toEqual(before);
    expect(live.fold.gameRows("TileOpt", "1")).toEqual([]);
    expect(live.fold.gameRows("TileOpt", "2")[0].value.data).toBe("0x2");
    expect(() => live.fold.snapshot("1", 12)).toThrow("Game 1 is finalized");
    expect(live.fold.snapshot("1", 12, ["GameRegistry", "SliceRules"]).models).toHaveLength(2);

    const replay = world();
    replay.native.applyReceipt(replay.fold, receipt(finalized), 11, 0);
    replay.native.applyReceipt(replay.fold, receipt([tileData("1"), tileData("2")]), 12, 0);
    replay.fold.evictFinalizedGames();
    expect(await savedCheckpoint(replay.fold)).toEqual(await savedCheckpoint(live.fold));

    const restored = WorldFold.restore(live.decoder.registry, await savedCheckpoint(live.fold));
    live.native.applyReceipt(restored, receipt([tileData("1")]), 13, 0);
    expect(await savedCheckpoint(restored)).toEqual(await savedCheckpoint(live.fold));
  },
);

it.each(["Frontier", "check-frontier-abc"])(
  "finalizes %s and keeps custody facts through checkpoint recovery",
  async (name) => {
    const state = world();
    const models = ["ChestRules", "LordsBudget", "LordsWithdrawal", "FrontierPrize"];
    const chests = {
      pool_bps: 7000,
      top_n: 10,
      price_ceiling: 50n,
      claim_window_seconds: 604800n,
      shares: { common: 1n, uncommon: 2n, rare: 4n, epic: 10n, legendary: 20n },
    };
    const budget = {
      pool: 1000n,
      pool_left: 900n,
      open: 20n,
      day: 1n,
      price: 25n,
      rolled_shares: 40n,
      yesterday_shares: 80n,
      yesterday_ticks: 12n,
    };
    state.native.applyReceipt(
      state.fold,
      receipt(
        chainRowsAfterSeeding(state.fold, state.decoder, [
          rowEvent(
            "SliceRules",
            ["1"],
            buildNativePreset(loadNativePresetConfiguration("madara.frontier", 5), 5).rules,
          ),
          rowEvent("ChestRules", ["1"], chests),
          rowEvent("LordsBudget", ["1"], budget),
          rowEvent("FrontierPrize", ["1"], { pool: 300n, issued: 0n, count: new CairoOption(CairoOptionVariant.None) }),
          rowEvent("LordsWithdrawal", ["1", "85"], { account: 273n, amount: 100n, prize_rank: 0, prize_count: 0 }),
          gameEvent("1", "1", "0", "frontier", name),
        ]),
      ),
      11,
      0,
    );
    const decodedBudget = state.fold.gameRows("LordsBudget", "1")[0]!.value;
    for (const [field, value] of Object.entries(budget)) expect(BigInt(String(decodedBudget[field]))).toBe(value);
    const before = state.fold.snapshot("1", 11, models).models;
    state.fold.evictFinalizedGames();
    expect(state.fold.finalizedGameIds()).toContain("1");
    expect(state.fold.snapshot("1", 12, models).models).toEqual(before);
    const restored = WorldFold.restore(state.decoder.registry, await savedCheckpoint(state.fold));
    expect(restored.snapshot("1", 12, models).models).toEqual(before);
    state.native.applyReceipt(
      restored,
      receipt([
        rowEvent("LordsWithdrawal", ["1", "86"], { account: 273n, amount: 50n, prize_rank: 1, prize_count: 10 }),
      ]),
      12,
      0,
    );
    expect(restored.snapshot("1", 12, ["LordsWithdrawal"]).models[0]!.rows).toHaveLength(2);
  },
);

describe("the player directory over HTTP", () => {
  afterEach(() => vi.restoreAllMocks());
  const handler = (fold: WorldFold) =>
    createHeraldRequestHandler({
      chain: "madara",
      manifest: shardManifest,
      schemas: {},
      worldAddress: manifest.world.address,
      confirmedBlock: () => 13,
      chainTimestamp: () => 30,
      decodedModelCount: 50,
      // The fold's directory reads, as server.ts wires them; the directory reads no snapshot.
      fold: {
        modelRows: (model) => fold.modelRows(model),
        structurePosition: (game, entity) => fold.structurePosition(game, entity),
        expeditionSite: (game, entity) => fold.expeditionSite(game, entity),
        gameRowCount: (model, game) => fold.gameRowCount(model, game),
        directoryRevision: () => fold.directoryRevision(),
        snapshot: () => {
          throw new Error("the directory reads no snapshot");
        },
      },
      undecodableEventCount: () => 0,
      nodeHealth: () => null,
    });
  const RIFT = "9";

  // A structure with no tile keeps its row without a position and is reported; the rest of the player's directory,
  // other structures and other games, still answers.
  it("isolates an owned structure it cannot place and answers the rest", async () => {
    const { fold, native, decoder } = world();
    native.applyReceipt(
      fold,
      receipt(chainRowsAfterSeeding(fold, decoder, [gameEvent("1", "0", "0", "frontier"), rulesEvent("1", "120")])),
      11,
      0,
    );
    native.applyReceipt(
      fold,
      receipt([
        structure("1", "1", "0x111"),
        structure("7", RIFT, "0x111"),
        rowEvent("TileOccupancy", ["1", "0", "1800", "60"], { entity_id: "7", category: RIFT, is_structure: true }),
        structure("8", RIFT, "0x111"),
      ]),
      12,
      0,
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await handler(fold)(new Request("http://herald/games?player=0x111"));
    expect(response.status).toBe(200);
    const games = (await response.json()).games as {
      game_id: number;
      player_state: { settled: boolean; structures: unknown[] };
    }[];
    expect(games.map(({ game_id }) => game_id)).toEqual([2, 1]);
    const state = games.find(({ game_id }) => game_id === 1)!.player_state;
    expect(state.settled).toBe(true);
    expect(state.structures).toEqual([
      expect.objectContaining({ entity_id: 1, category: 1 }),
      expect.objectContaining({ entity_id: 7, coord_x: 1800, coord_y: 60 }),
      expect.objectContaining({ entity_id: 8, coord_x: null, coord_y: null }),
    ]);
    expect(warn.mock.calls.map(([line]) => JSON.parse(String(line)))).toContainEqual({
      event: "herald_directory_structure_unplaced",
      game_id: "1",
      entity_id: "8",
      category: 9,
    });
    expect(error).not.toHaveBeenCalled();

    // A malformed player is the caller's error and logs nothing; a broken game is Herald's, logged and a 500.
    expect((await handler(fold)(new Request("http://herald/games?player=nope"))).status).toBe(400);
    expect(error).not.toHaveBeenCalled();
    native.applyReceipt(fold, receipt([gameEvent("3")]), 13, 0);
    const broken = await handler(fold)(new Request("http://herald/games?player=0x111"));
    expect(broken.status).toBe(500);
    expect(error.mock.calls.map(([line]) => JSON.parse(String(line)))).toContainEqual(
      expect.objectContaining({ event: "herald_directory_failed", player: "0x111" }),
    );
  });
});
