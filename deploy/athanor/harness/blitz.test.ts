import { describe, expect, it } from "bun:test";
import { ActionType, type ActionPath } from "@bibliothecadao/eternum";
import { BuildingType, RealmLevels } from "@bibliothecadao/types";
import { blitzMap } from "../../../config/source/blitz/map";
import { BLITZ_BOTS, blitzBotCredentials, createCampaigns } from "./blitz-bots";
import { scarcestBuilding, siegeArmy, strideTowards } from "./blitz-orders";
import { parseBlitzArgs, parseHarnessArgs } from "./run";

const pathTo = (cols: number[], end: ActionType): ActionPath[] =>
  cols.map((col, index) => ({
    hex: { col, row: 0 },
    actionType: index === cols.length - 1 ? end : ActionType.Move,
  }));

describe("the Blitz bots", () => {
  it("fill every place of the map but the person's", () => {
    expect(BLITZ_BOTS).toHaveLength(blitzMap.realms.length - 1);
  });

  it("keep one account each from run to run, told apart by name and by operator", () => {
    const keys = BLITZ_BOTS.map(({ name }) => blitzBotCredentials(name, "fixture").privateKey);
    expect(new Set(keys).size).toBe(BLITZ_BOTS.length);
    expect(BLITZ_BOTS.map(({ name }) => blitzBotCredentials(name, "fixture").privateKey)).toEqual(keys);
    expect(blitzBotCredentials("Bot 1", "another").privateKey).not.toBe(keys[0]!);
  });

  it("never march more than two on the same player, and open the place again when one turns away", () => {
    const campaigns = createCampaigns();
    const owner = 0xabcn;
    campaigns.record("Bot 1", [owner]);
    campaigns.record("Bot 2", [owner]);
    expect(campaigns.mayTarget("Bot 3", owner)).toBe(false);
    expect(campaigns.mayTarget("Bot 1", owner)).toBe(true);
    expect(campaigns.mayTarget("Bot 3", 0xdefn)).toBe(true);
    campaigns.record("Bot 2", []);
    expect(campaigns.mayTarget("Bot 3", owner)).toBe(true);
  });
});

describe("a bot's march", () => {
  const from = { x: 0, y: 0 };
  const goal = { x: 10, y: 0 };

  it("takes the longest stride that brings it closer", () => {
    const long = pathTo([0, 1, 2, 3, 4], ActionType.Move);
    expect(strideTowards([pathTo([0, 1, 2, 3], ActionType.Move), long], from, goal)).toBe(long);
  });

  it("waits for its breath rather than take one step, unless the step arrives", () => {
    const step = pathTo([0, 1], ActionType.Move);
    expect(strideTowards([step], from, goal)).toBeUndefined();
    expect(strideTowards([step], from, { x: 2, y: 0 })).toBe(step);
  });

  it("steps into the dark towards its goal and never away from it", () => {
    const ahead = pathTo([0, 1], ActionType.Explore);
    expect(strideTowards([pathTo([0, -1], ActionType.Explore), ahead], from, goal)).toBe(ahead);
    expect(strideTowards([pathTo([0, -1], ActionType.Explore)], from, goal)).toBeUndefined();
  });
});

it("a bot saves the strongest army of a Kingdom for the hyperstructures, and none before", () => {
  const city = { entity_id: 1n, base: { level: RealmLevels.City } };
  const kingdom = { entity_id: 2n, base: { level: RealmLevels.Kingdom } };
  const fromCity = { owner: 1n };
  const strongest = { owner: 2n };
  const weaker = { owner: 2n };
  expect(siegeArmy([fromCity, strongest, weaker], [city, kingdom])).toBe(strongest);
  expect(siegeArmy([fromCity], [city])).toBeUndefined();
});

it("a bot builds what it has least of for its share", () => {
  const shares = new Map([
    [BuildingType.ResourceLabor, 2],
    [BuildingType.ResourceWheat, 1],
  ]);
  const standing = new Map<BuildingType, number>();
  const raised = Array.from({ length: 6 }, () => {
    const next = scarcestBuilding(shares, (building) => standing.get(building) ?? 0);
    standing.set(next, (standing.get(next) ?? 0) + 1);
    return next;
  });
  expect(raised.filter((building) => building === BuildingType.ResourceLabor)).toHaveLength(4);
  expect(raised[0]).toBe(BuildingType.ResourceLabor);
});

describe("the Blitz command", () => {
  const herald = ["--herald-url", "http://herald"];

  it("prints the accounts or plays the named match, never both or neither", () => {
    const blitz = ["--game-type", "blitz", ...herald];
    expect(parseBlitzArgs([...blitz, "--accounts"])).toEqual({ heraldUrl: "http://herald", gameId: undefined });
    expect(parseBlitzArgs([...blitz, "--game-id", "12"])).toEqual({ heraldUrl: "http://herald", gameId: 12 });
    expect(() => parseBlitzArgs(blitz)).toThrow("--accounts or --game-id");
    expect(() => parseBlitzArgs([...blitz, "--accounts", "--game-id", "12"])).toThrow("--accounts or --game-id");
  });

  it("keeps each game type's options to its own runs", () => {
    expect(() => parseBlitzArgs(["--game-type", "blitz", "--bots", "9", "--accounts"])).toThrow("--bots");
    expect(parseBlitzArgs(["--game-type", "frontier"])).toBeUndefined();
    expect(() => parseHarnessArgs(["--accounts", ...herald])).toThrow("--accounts applies to a Blitz match only");
    expect(() => parseHarnessArgs(["--game-type", "frontier", "--accounts", ...herald])).toThrow("Blitz match only");
    expect(parseBlitzArgs(["--game-type", "blitz", "--help"])).toBeUndefined();
  });
});
