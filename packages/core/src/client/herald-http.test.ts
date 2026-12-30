// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest";

import type { Shard } from "./shard";
import {
  fetchHeraldGameHistory,
  heraldGameHistoryPages,
  readGameRows,
  readHerald,
  snapshotModelRows,
} from "./herald-http";
import { HeraldHttpError } from "../sync/herald-http-types";
import { heraldStreamUrl } from "../sync/herald-routes";

const world = { url: "https://gateway.example/herald/" } as Shard;

const mockFetch = vi.fn<typeof globalThis.fetch>();

afterEach(() => {
  vi.unstubAllGlobals();
  mockFetch.mockReset();
});

describe("Herald HTTP client", () => {
  it("names Herald's failure status, so a refusal is told from a failure worth retrying", async () => {
    vi.stubGlobal("fetch", mockFetch);
    mockFetch
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "review_snapshot_not_frozen" }), { status: 404 }))
      .mockResolvedValueOnce(new Response("", { status: 503 }));
    const refused = await readHerald(world.url, "review", { id: 7, actor: null, visit: null }).catch(
      (error: unknown) => error,
    );
    expect(refused).toBeInstanceOf(HeraldHttpError);
    expect(refused).toMatchObject({ status: 404, code: "review_snapshot_not_frozen", permanent: true });
    const unavailable = await readHerald(world.url, "review", { id: 7, actor: null, visit: null }).catch(
      (error: unknown) => error,
    );
    expect(unavailable).toMatchObject({ status: 503, code: undefined, permanent: false });
  });

  it("preserves a configured path prefix for directory and selective snapshot requests", async () => {
    vi.stubGlobal("fetch", mockFetch);
    mockFetch
      .mockResolvedValueOnce(new Response(JSON.stringify({ chain: "madara", games: [] }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            confirmed_block: 12,
            game_id: "7",
            models: [
              { model: "Structure", rows: [] },
              { model: "BlitzSettlement", rows: [] },
            ],
          }),
          { status: 200 },
        ),
      );

    await readHerald(world.url, "directory", { player: "0x123" });
    await readHerald(world.url, "snapshot", { id: 7, models: ["Structure", "Structure", "BlitzSettlement"] });

    expect(mockFetch.mock.calls.map(([url]) => String(url))).toEqual([
      "https://gateway.example/herald/games?player=0x123",
      "https://gateway.example/herald/games/7/snapshot?models=Structure%2CBlitzSettlement",
    ]);
  });

  it("names the models of a stream only when it is asked for some, and never none", () => {
    expect(heraldStreamUrl(world.url, { id: 7 })).toBe("wss://gateway.example/herald/games/7");
    expect(heraldStreamUrl(world.url, { id: 7, models: ["Seal", "DeepSite"] })).toBe(
      "wss://gateway.example/herald/games/7?models=Seal%2CDeepSite",
    );
    expect(() => heraldStreamUrl(world.url, { id: 7, models: [] })).toThrow("at least one of models");
  });

  it("refuses a read it can tell Herald would refuse, before sending it", async () => {
    vi.stubGlobal("fetch", mockFetch);
    await expect(readHerald(world.url, "snapshot", { id: 7, models: [] })).rejects.toThrow("at least one of models");
    await expect(readHerald(world.url, "leaderboard", { id: 0 })).rejects.toThrow("Herald has no id 0");
    await expect(readHerald(world.url, "site", { id: 7, entity_id: "1/../2" })).rejects.toThrow("no entity_id 1/../2");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("fails loudly when a requested model is absent", () => {
    expect(() => snapshotModelRows({ confirmed_block: 12, game_id: "7", models: [] }, "Structure")).toThrow(
      "Herald snapshot omitted requested model Structure",
    );
  });
});

describe("a game's rows, whatever its state", () => {
  const model = (name: string) => ({ model: name, rows: [{ key: "0x1", value: { name } }] });
  const answer = (...names: string[]) =>
    new Response(JSON.stringify({ confirmed_block: 12, game_id: "7", models: names.map(model) }));
  const asked = () => mockFetch.mock.calls.map(([url]) => String(url));
  const read = () => readGameRows(world.url, { id: 7, models: ["Structure", "QuestProgress"], owner: "0x123" });

  it("reads a settled game's rows from its review, the asked models alone, once the live route refuses one", async () => {
    vi.stubGlobal("fetch", mockFetch);
    mockFetch
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "game_finalized" }), { status: 409 }))
      .mockResolvedValueOnce(answer("TileOpt", "Structure", "QuestProgress"));
    expect((await read()).models).toEqual([model("Structure"), model("QuestProgress")]);
    expect(asked()).toEqual([
      "https://gateway.example/herald/games/7/snapshot?models=Structure%2CQuestProgress&owner=0x123",
      "https://gateway.example/herald/games/7/review/snapshot?actor=0x123",
    ]);
  });

  it("reads a running game from the live route alone, and passes every other refusal on", async () => {
    vi.stubGlobal("fetch", mockFetch);
    mockFetch
      .mockResolvedValueOnce(answer("Structure", "QuestProgress"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "snapshot_too_large" }), { status: 413 }));
    expect((await read()).models).toEqual([model("Structure"), model("QuestProgress")]);
    await expect(read()).rejects.toMatchObject({ status: 413, code: "snapshot_too_large" });
    expect(asked().some((url) => url.includes("/review/"))).toBe(false);
  });
});

it("requests battle-only history from Herald rather than a mixed story page", async () => {
  vi.stubGlobal("fetch", mockFetch);
  mockFetch.mockResolvedValue(new Response(JSON.stringify({ items: [] })));
  await fetchHeraldGameHistory(world, 28, { model: "StoryEvent", story: "SitePayout", limit: 350 });
  const url = new URL(String(mockFetch.mock.calls[0][0]));
  expect(url.pathname).toBe("/herald/games/28/history");
  expect(Object.fromEntries(url.searchParams)).toEqual({ model: "StoryEvent", story: "SitePayout", limit: "350" });
});

it("walks a history read page by page, each from the cursor the page before ended on, until Herald gives none", async () => {
  vi.stubGlobal("fetch", mockFetch);
  const page = (hash: string, next_cursor: string | null) =>
    new Response(JSON.stringify({ items: [{ transaction_hash: hash }], next_cursor }));
  mockFetch
    .mockResolvedValueOnce(page("0x3", "30:1:0"))
    .mockResolvedValueOnce(page("0x2", "20:0:4"))
    .mockResolvedValueOnce(page("0x1", null));
  const hashes: string[] = [];
  for await (const read of heraldGameHistoryPages(world, 28, { model: "StoryEvent", limit: 1 }))
    hashes.push(...read.items.map((item) => item.transaction_hash));
  expect(hashes).toEqual(["0x3", "0x2", "0x1"]);
  expect(mockFetch.mock.calls.map(([url]) => new URL(String(url)).searchParams.get("before"))).toEqual([
    null,
    "30:1:0",
    "20:0:4",
  ]);
});

it("shares a directory stream, notifies each consumer, and closes after the last unsubscribe", async () => {
  const sources: { url: string; onmessage: (() => void) | null; close: ReturnType<typeof vi.fn> }[] = [];
  class Source {
    onmessage = null;
    close = vi.fn();
    constructor(public url: string) {
      sources.push(this);
    }
  }
  vi.stubGlobal("EventSource", Source);
  const { subscribeHeraldDirectory } = await import("./herald-http");
  const deployment = { url: "https://herald.test/prefix" } as Shard;
  const first = vi.fn();
  const second = vi.fn();
  const stopFirst = subscribeHeraldDirectory(deployment, first);
  const stopSecond = subscribeHeraldDirectory(deployment, second);
  expect(sources).toHaveLength(1);
  expect(sources[0].url).toBe("https://herald.test/prefix/games/updates");
  sources[0].onmessage!();
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledOnce();
  stopFirst();
  sources[0].onmessage!();
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledTimes(2);
  expect(sources[0].close).not.toHaveBeenCalled();
  stopSecond();
  expect(sources[0].close).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});

describe("Herald leaderboards", () => {
  it("reads a Frontier season board as Herald serves it", async () => {
    vi.stubGlobal("fetch", mockFetch);
    const frontier = {
      game_id: "3",
      mode: "frontier",
      entries: [
        {
          address: "0x111",
          structure_id: "42",
          rank: 1,
          sites_cleared: { total: 5, camps: 3, rifts: 1, ruins: 1, beasts: 0, veil_bosses: 0, deep_shadows: 0 },
          chests_earned: 4,
          rewards: { lords: "400", essence: "9000000000000", labor: "1500000000000" },
          deepest_depth: 2,
          order: 7,
        },
      ],
    };
    mockFetch.mockResolvedValue(new Response(JSON.stringify(frontier), { status: 200 }));

    await expect(readHerald(world.url, "leaderboard", { id: 3 })).resolves.toEqual(frontier);
  });

  it("carries Herald's season_one_ranks_aspects refusal code on a 404 leaderboard answer", async () => {
    vi.stubGlobal("fetch", mockFetch);
    mockFetch.mockResolvedValue(new Response(JSON.stringify({ error: "season_one_ranks_aspects" }), { status: 404 }));

    const refusal = await readHerald(world.url, "leaderboard", { id: 4 }).catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(HeraldHttpError);
    expect(refusal).toMatchObject({ status: 404, code: "season_one_ranks_aspects", permanent: true });
  });
});
