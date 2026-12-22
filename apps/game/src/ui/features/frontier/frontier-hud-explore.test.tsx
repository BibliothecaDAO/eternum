import { drawsWhile } from "@/testing/draws";
import { SeasonOver } from "@/shell/season-tab/season-over";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { requireShard, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { readExpeditionRules } from "@bibliothecadao/eternum";
import { rowsOf, wire as wireFact } from "@/testing/frontier/facts";
import { actionsScenario } from "@/lab/game/actions-scenario";
import { LabGame } from "@/testing/frontier/lab-game";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { FrontierHud } from "@/ui/features/frontier/frontier-hud";
import { StructureType } from "@bibliothecadao/types";
import { acceptGameSyncStoryEvent, resetGameSyncStoryEvents } from "@/hooks/store/use-story-events-store";
import { hudPartsDrawn, playFrontierHud, remountRoot, root } from "@/testing/frontier/frontier-hud-page";

playFrontierHud();

describe("an explore on a crowded map", () => {
  const RIVALS = 120;
  const HELD_STORIES = 40;
  const WALKERS = ["rows", "entries", "inGame", "structuresOwnedBy", "armiesAtHome"] as const;
  const MARKS_EVERY_REALM_AND_ARMY = "bottom-right-panel/minimap-markers.ts";

  const countReads = (store: NativeFactStore) => {
    const walked = new Map<string, number>();
    const caller = () => {
      const frames = (new Error().stack ?? "")
        .split("\n")
        .map((line) => /(?:apps\/game\/src|packages\/core\/src)\/[^\s)]+?:\d+/.exec(line)?.[0])
        .filter(
          (frame): frame is string =>
            Boolean(frame) && !frame!.includes("native-fact-store") && !frame!.includes("frontier-hud-explore.test"),
        );
      const app = frames.find((frame) => frame.startsWith("apps/"));
      return frames[0] === app ? (app ?? "?") : `${frames[0]} <- ${app ?? "?"}`;
    };
    for (const name of WALKERS) {
      const walk = (store[name] as (...args: unknown[]) => Iterable<unknown>).bind(store);
      (store as unknown as Record<string, unknown>)[name] = function* (...args: unknown[]) {
        const at = `${name} ${caller()}`;
        for (const row of walk(...args)) {
          walked.set(at, (walked.get(at) ?? 0) + 1);
          yield row;
        }
      };
    }
    return walked;
  };

  const rivals = (store: NativeFactStore, count: number) => {
    const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
    const armies = [...store.armiesAtHome(1, 7)];
    const spires = [...store.rows("ExpeditionSpire")].filter((spire) => spire.structure_id === 7n);
    const revealed = [...store.rows("TileOpt")];
    return Array.from({ length: count }, (_, index) => {
      const id = 50_000 + index;
      const shift = 1_000 + index * 9;
      const owner = `0x${(0x9000 + index).toString(16)}`;
      const tileOf = (entity: number | bigint, as: number) => {
        const tile = store.entityOccupancy(1, entity);
        return tile ? [{ model: "TileOccupancy", row: { ...tile, col: tile.col + shift, entity_id: as } }] : [];
      };
      const facts: { model: string; row: Record<string, unknown> }[] = [
        { model: "Structure", row: { ...realm, entity_id: id, owner } },
        ...tileOf(7, id),
        ...spires.map((spire) => ({
          model: "ExpeditionSpire",
          row: {
            ...spire,
            structure_id: id,
            location: spire.location && { ...spire.location, x: spire.location.x + shift },
          },
        })),
        ...revealed.map((tile) => ({ model: "TileOpt", row: { ...tile, col: tile.col + shift } })),
        ...armies.flatMap((army, at) => [
          { model: "ExplorerTroops", row: { ...army, explorer_id: id * 10 + at, owner: id } },
          ...tileOf(army.explorer_id, id * 10 + at),
        ]),
        ...revealed.map((tile, at) => ({
          model: "ExpeditionSite",
          row: {
            game_id: 1,
            entity_id: id * 100 + at,
            category: StructureType.Camp,
            initial_guard_count: 1n,
            alt: false,
            col: tile.col + shift,
            row: tile.row,
            clear: null,
          },
        })),
      ];
      return facts.map(({ model, row }, at) => ({
        model,
        key: `0xc${index.toString(16).padStart(4, "0")}${at.toString(16).padStart(4, "0")}`,
        value: wireFact(row),
      }));
    }).flat();
  };

  const tellExploreStory = (owner: bigint, at: { col: number; row: number }, order: number) => {
    const hex = (value: number | bigint) => `0x${value.toString(16)}`;
    const shard = requireShard();
    acceptGameSyncStoryEvent(
      {
        model: "StoryEvent",
        key: hex(0xd00000 + order),
        value: {
          game_id: "0x1",
          order: hex(order),
          index: "0x0",
          owner: hex(owner),
          entity_id: "0x0",
          tx_hash: hex(0x5000 + order),
          story: {
            ExplorationReward: {
              coord: { x: hex(at.col), y: hex(at.row), alt: false },
              amount: "0x1",
              receiver: "0x7",
              explorer_id: "0x1",
              resource_type: "0x26",
            },
          },
          timestamp: hex(100 + order),
          event_position: {
            block_number: 35 + order,
            transaction_hash: hex(0x5000 + order),
            transaction_index: 0,
            event_index: 0,
          },
        },
      } as never,
      { chainId: shard.chainId, worldAddress: shard.worldAddress, gameId: 1 },
      { block: 35 + order, preconfirmed: false },
    );
  };

  const exploreOnce = (store: NativeFactStore, army: NativeRows["ExplorerTroops"], teller: bigint) => {
    const tile = store.entityOccupancy(1, army.explorer_id)!;
    let col = tile.col + 1;
    while (store.get("TileOpt", { game_id: 1, alt: false, col, row: tile.row })) col += 1;
    const next = { ...tile, col };
    tellExploreStory(teller, next, HELD_STORIES);
    store.applyFacts([
      { model: "TileOccupancy", key: store.wireKeyOf("TileOccupancy", tile)!, value: null },
      { model: "TileOccupancy", key: "0xe0e1", value: wireFact(next) },
      {
        model: "TileOpt",
        key: "0xe0e2",
        value: { game_id: 1, alt: false, col: next.col, row: next.row, data: "0" },
      },
      {
        model: "ExplorerTroops",
        key: store.wireKeyOf("ExplorerTroops", army)!,
        value: wireFact({ ...army, troops: { ...army.troops, count: army.troops.count - 1n } }),
      },
    ] as never);
  };

  const MINIMAP_PARTS = ["ShownMinimap"];

  const anExplore = async (count: number, explorer: "own" | "rival") => {
    let shown!: NativeFactStore;
    await act(async () =>
      root.render(
        <MemoryRouter>
          <QueryClientProvider client={new QueryClient()}>
            <LabGame
              mode="frontier"
              facts={(store) => {
                const scenario = actionsScenario().store;
                const missing = rowsOf(scenario).filter(
                  ({ model, value }) => store.wireKeyOf(model as never, value as never) === undefined,
                );
                return [...missing, ...rivals(scenario, count)];
              }}
            >
              {(store) => {
                shown = store;
                return <FrontierHud seasonOver={SeasonOver} rules={readExpeditionRules(store, 1)!} />;
              }}
            </LabGame>
          </QueryClientProvider>
        </MemoryRouter>,
      ),
    );
    const army = [...shown.armiesAtHome(1, 7)][0]!;
    const stands = shown.entityOccupancy(1, army.explorer_id)!;
    const player = BigInt(shown.require("Structure", { game_id: 1, entity_id: 7 }).owner);
    const rival = [...shown.armiesAtHome(1, 50_000)][0];
    const explored = explorer === "rival" ? { army: rival!, teller: 0x9000n } : { army, teller: player };
    const revealed = [...shown.rows("TileOpt")];
    await act(async () => {
      for (let order = 0; order < HELD_STORIES; order += 1)
        tellExploreStory(player, revealed[order % revealed.length]!, order);
    });
    await act(async () =>
      useUIStore
        .getState()
        .selectOnMap({ kind: "army", entityId: Number(army.explorer_id), tile: { col: stands.col, row: stands.row } }),
    );
    const walked = countReads(shown);
    const depth = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    const drawn = await drawsWhile(() => act(async () => exploreOnce(shown, explored.army, explored.teller)));
    Error.stackTraceLimit = depth;
    act(() => root.unmount());
    remountRoot();
    resetGameSyncStoryEvents();
    return { walked, drawn };
  };

  it("reads no more rows for one explore in a crowded game than in an empty one", async () => {
    window.history.replaceState(null, "", "/g/0x1ab9/1/map");
    const { walked: alone } = await anExplore(0, "own");
    const { walked: crowded } = await anExplore(RIVALS, "own");
    const grown = [...crowded].filter(
      ([at, rows]) => rows > (alone.get(at) ?? 0) && !at.includes(MARKS_EVERY_REALM_AND_ARMY),
    );
    const minimapGrew = [...crowded].some(
      ([at, rows]) => at.includes(MARKS_EVERY_REALM_AND_ARMY) && rows > (alone.get(at) ?? 0),
    );
    expect(minimapGrew).toBe(true);
    expect(grown).toEqual([]);
  });

  it("draws the HUD again for the player's own explore, and only the minimap for a rival's", async () => {
    window.history.replaceState(null, "", "/g/0x1ab9/1/map");
    const own = (await anExplore(RIVALS, "own")).drawn;
    const rival = (await anExplore(RIVALS, "rival")).drawn;
    expect(hudPartsDrawn(own)).toEqual({ root: false, body: true });
    expect([...rival.keys()].toSorted()).toEqual(MINIMAP_PARTS);
  });
});
