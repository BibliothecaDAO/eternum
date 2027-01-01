import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { NEIGHBOUR_REALM, visitScenario } from "@/lab/game/visit-scenario";
import { drawPart } from "@/testing/drawn-part";
import { InGame } from "@/testing/in-game";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { setActiveGame } from "@/runtime/world";
import { framePlaces } from "@/three/game-ui/frame-places";
import { hudLook } from "@/three/ui/hud-look";
import { expiredRaceScenario, raceScenario } from "@/lab/game/race-scenario";
import { rowsOf, wire } from "@/testing/frontier/facts";
import { NativeFactStore, readRaceBoard } from "@bibliothecadao/eternum/game-client";
import { configManager } from "@bibliothecadao/eternum";
import { aspectName, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import { FrontierAspectPage, seasonBoard } from "./aspect-page";

function fixture(finished = false) {
  const scenario = raceScenario(finished);
  const { store, player, startsAt } = scenario;
  store.setSnapshot({ gameId: 1, actor: player, timestamp: startsAt, complete: true });
  configManager.setActiveGame(1);
  return { ...scenario, read: () => readRaceBoard(store, 1, 7n) };
}

describe("the race board from native facts", () => {
  it("ranks all Aspects and preserves raw weighted Glory", () => {
    const { read, store } = fixture();
    const board = read().known!.race!;
    expect(board.standings.map(({ aspect, rank, height }) => ({ aspect, rank, height }))).toEqual([
      { aspect: 2, rank: 1, height: 64_000 },
      { aspect: 1, rank: 2, height: 52_000 },
      { aspect: 3, rank: 3, height: 28_000 },
      { aspect: 4, rank: 4, height: 9_000 },
    ]);
    expect(
      board.own!.members.map(({ home, glory, contribution, mine }) => ({
        home,
        glory,
        contribution,
        mine,
      })),
    ).toEqual([
      {
        home: 9n,
        glory: 3750n * RESOURCE_PRECISION_BIGINT,
        contribution: 39_000n * RESOURCE_PRECISION_BIGINT,
        mine: false,
      },
      {
        home: 7n,
        glory: 1250n * RESOURCE_PRECISION_BIGINT,
        contribution: 13_000n * RESOURCE_PRECISION_BIGINT,
        mine: true,
      },
    ]);
    const named = (entity: bigint) => {
      const realm = entity === 14n ? undefined : store.get("Structure", { game_id: 1, entity_id: entity });
      return realm
        ? { owner: `0x${realm.owner.toString(16)}`, realm_id: Number(realm.metadata.realm_id), ancient_seal: false }
        : null;
    };
    const page = seasonBoard(board, named, new Map());
    const threshold = store.require("DeepRules", { game_id: 1 }).altar_threshold;
    expect(
      page.cards.map((row) => [row.aspectId, row.height, row.finishHeight, row.members, row.own, row.altar]),
    ).toEqual([
      [2, 64_000, board.rules.height, 2, false, { charge: 0, threshold }],
      [1, 52_000, board.rules.height, 2, true, { charge: 900, threshold }],
      [3, 28_000, board.rules.height, 2, false, { charge: 0, threshold }],
      [4, 9_000, board.rules.height, 1, false, { charge: 0, threshold }],
    ]);
    expect(
      page.rosters.map(({ aspect, roster }) => [aspect, roster.members.map(({ entity_id }) => entity_id)]),
    ).toEqual([
      [1, ["9", "7"]],
      [2, ["11", "12"]],
      [3, ["13", "14"]],
      [4, ["15"]],
    ]);
    expect(page.rosters.find(({ aspect }) => aspect === 3)?.roster.members.map(({ owner }) => owner !== null)).toEqual([
      true,
      false,
    ]);
    expect(page.ownHome).toBe("7");
  });

  it("keeps Altar shares above the Faction height out of the standings", () => {
    const { read, store } = fixture();
    const member = store.require("RaceMember", { game_id: 1, entity_id: 7n });
    const extra = store.require("DeepProgress", { game_id: 1 }).altar_progress / 2n;
    store.applyFacts([
      {
        model: "RaceMember",
        key: store.wireKeyOf("RaceMember", member)!,
        value: wire({ ...member, contribution: member.contribution + extra }),
      },
    ]);
    const board = read().known!.race!;
    expect(board.own!.members.reduce((total, row) => total + row.contribution, 0n)).toBe(
      52_000n * RESOURCE_PRECISION_BIGINT + RESOURCE_PRECISION_BIGINT / 10n,
    );
    expect(board.standings.find((row) => row.aspect === 1)?.height).toBe(52_000);
  });

  it("recovers the exact board and each Aspect's height after a complete snapshot reload", () => {
    const { store, read, startsAt, player } = fixture();
    const restored = new NativeFactStore();
    restored.applyFacts(rowsOf(store).map((fact) => ({ ...fact, value: wire(fact.value) })));
    restored.setSnapshot({ gameId: 1, actor: player, timestamp: startsAt, complete: true });
    expect(readRaceBoard(restored, 1, 7n)).toEqual(read());
  });

  it("reads the winner and both dates after early finish", () => {
    const { read, store } = fixture(true);
    const board = read().known!.race!;
    const game = store.require("GameRegistry", { game_id: 1 });
    expect(board.result).toEqual({
      game_id: 1,
      winner: 2,
      ended_at: game.end_at,
      scheduled_end_at: game.scheduled_end_at,
    });
    expect(game.end_at).toBeLessThan(game.scheduled_end_at);
    expect(seasonBoard(board, () => null, new Map()).result?.winner).toBe(aspectName(2));
  });

  it("accepts a known zero receipt, keeps incomplete snapshots unknown, and needs no member realm whose Glory it holds", () => {
    const { store, read, player, startsAt } = fixture();
    store.applyFacts([
      { model: "RaceMember", key: store.wireKeyOf("RaceMember", { game_id: 1, entity_id: 7 })!, value: null },
    ]);
    expect(read().known!.race!.own!.members.find((member) => member.home === 7n)?.glory).toBe(0n);
    store.setSnapshot({ gameId: 1, actor: player, timestamp: startsAt, complete: false });
    expect(read().unknown).toBe("INCOMPLETE_SNAPSHOT: RaceGoal");
    store.setSnapshot({ gameId: 1, actor: player, timestamp: startsAt, complete: true });
    store.applyFacts([
      { model: "Structure", key: store.wireKeyOf("Structure", { game_id: 1, entity_id: 9 })!, value: null },
    ]);
    expect(read().known!.race!.own!.members.map(({ home }) => home)).toEqual([9n, 7n]);
  });

  it.each([
    ["of the player's Aspect", 9],
    ["of a rival Aspect", 15],
  ])("keeps a member %s unknown whose home every scope holds but this one does not", (_member, home) => {
    const { store, read } = fixture();
    store.applyFacts(
      (["RaceMember", "Structure"] as const).map((model) => ({
        model,
        key: store.wireKeyOf(model, { game_id: 1, entity_id: home })!,
        value: null,
      })),
    );
    expect(read().unknown).toBe("UNKNOWN_PARENT: RaceMember requires Structure");
  });
});

it("reads an expired race from its final snapshot without inventing a finisher", () => {
  const scenario = expiredRaceScenario();
  scenario.store.setSnapshot({ gameId: 1, actor: scenario.player, timestamp: scenario.startsAt, complete: true });
  const reading = readRaceBoard(scenario.store, 1, 7n);
  const board = reading.known!.race!;
  expect(board.result?.winner).toBeNull();
  expect(board.result?.ended_at).toBe(board.result?.scheduled_end_at);
  expect(board.standings.map((row) => row.height)).toEqual([64_000, 52_000, 28_000, 9_000]);
  expect(seasonBoard(board, () => null, new Map()).result).toEqual({ winner: null });
});

describe("the Season page", () => {
  const shown = (store: NativeFactStore) => {
    giveTestPageAnInterfaceSurface();
    setActiveGame({ chainId: "SHARD", gameId: 1, name: "SHARD" });
    const root = createRoot(document.createElement("div"));
    act(() =>
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter>
            <InGame store={store}>
              <FrontierAspectPage onClose={() => {}} />
            </InGame>
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    const look = hudLook("frontier", true);
    const { surface, clear } = drawPart(look, framePlaces.partIn("page")!.build({ look, width: 390, height: 4_000 }));
    const page = {
      state: surface.querySelector("[data-season-board]")?.getAttribute("data-season-board"),
      text: surface.textContent,
    };
    clear();
    act(() => root.unmount());
    return page;
  };

  it("waits while the snapshot loads", () => {
    const { store, player, startsAt } = fixture();
    store.setSnapshot({ gameId: 1, actor: player, timestamp: startsAt, complete: false });
    expect(shown(store).state).toBe("loading");
  });

  it("says the Season is unavailable when complete facts still cannot make a board", () => {
    const { store } = fixture();
    store.applyFacts([
      {
        model: "AspectHyperstructure",
        key: store.wireKeyOf("AspectHyperstructure", { game_id: 1, aspect: 4 })!,
        value: null,
      },
    ]);
    const page = shown(store);
    expect(page.state).toBe("failed");
    expect(page.text).toContain(words.seasonError);
  });

  it("says a world without a race has none", () => {
    const { player, startsAt } = fixture();
    const store = new NativeFactStore();
    store.setSnapshot({ gameId: 1, actor: player, timestamp: startsAt, complete: true });
    const page = shown(store);
    expect(page.state).toBe("none");
    expect(page.text).toContain(words.seasonBoard.noRace);
  });

  it("draws the race and its players from the game's facts", () => {
    const { store } = fixture();
    configManager.setStore(store);
    const page = shown(store);
    expect(page.state).toBe("race");
    expect(page.text).toContain("64,000");
    expect(page.text).toContain("3,750");
  });
});

it("lists the visit game's neighbour on its board, so a press on the row can visit them", () => {
  const { store, player, startsAt } = visitScenario();
  store.setSnapshot({ gameId: 1, actor: player, timestamp: startsAt, complete: true });
  const board = readRaceBoard(store, 1, 7n).known!.race!;
  expect(board.aspects.flatMap(({ members }) => members.map(({ home, mine }) => [Number(home), mine]))).toEqual([
    [7, true],
    [NEIGHBOUR_REALM, false],
  ]);
});
