import { describe, expect, it } from "bun:test";
import { NativeTileOccupier } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { blitzSeatingOf, readRoster, recordedRoster, rosterCall, seatBlitzGame, type BlitzSeating } from "./seat-blitz";

const START = 1_000;
const END = 9_000;
const PLAYERS = [0x11n, 0x22n];
const SITES = [
  { alt: false, x: 5, y: 6 },
  { alt: false, x: 7, y: 8 },
];

function chain(start: Partial<BlitzSeating> & { now?: number; stopsAfter?: number } = {}) {
  const { now = START, stopsAfter = Number.POSITIVE_INFINITY, ...held } = start;
  const seating: BlitzSeating = {
    startSettlingAt: START,
    endAt: END,
    roster: [],
    seated: [],
    openSites: [],
    ...held,
  };
  const sent: string[] = [];
  const send = (what: string) => {
    if (sent.length >= stopsAfter) throw new Error("connection lost");
    sent.push(what);
  };
  const actions = {
    read: async () => structuredClone(seating),
    record: async () => {
      send("record");
      Object.assign(seating, { roster: [...PLAYERS], openSites: [...SITES] });
    },
    seatEveryPlayer: async (command: readonly string[]) => {
      send(`seat ${command.join(" ")}`);
      seating.seated = [...PLAYERS].reverse();
    },
    raise: async (command: readonly string[]) => {
      send(`raise ${command.join(" ")}`);
      seating.openSites.shift();
    },
    now: async () => now,
    waitUntil: async (seconds: number) => send(`wait ${seconds}`),
  };
  return { actions, sent, resumed: () => chain({ ...structuredClone(seating), now }) };
}

const WHOLE = ["record", "wait 1000", "seat 77", "raise 78 0 5 6", "raise 78 0 7 8"];

describe("seating a Blitz game", () => {
  it("records the roster, seats it once settling opens, then raises every reserved site", async () => {
    const { actions, sent } = chain();
    const seating = await seatBlitzGame(actions, PLAYERS);
    expect(sent).toEqual(WHOLE);
    expect([seating.seated.length, seating.openSites.length]).toEqual([2, 0]);
  });

  it("sends only what is left when a run stopped after any step, and nothing once done", async () => {
    for (let stopsAfter = 0; stopsAfter < WHOLE.length; stopsAfter++) {
      const first = chain({ stopsAfter });
      await expect(seatBlitzGame(first.actions, PLAYERS)).rejects.toThrow("connection lost");
      const second = first.resumed();
      await seatBlitzGame(second.actions, PLAYERS);
      const sends = [...first.sent, ...second.sent].filter((what) => !what.startsWith("wait"));
      expect(sends).toEqual(WHOLE.filter((what) => !what.startsWith("wait")));
      const third = second.resumed();
      await seatBlitzGame(third.actions, PLAYERS);
      expect(third.sent).toEqual(["wait 1000"]);
    }
  });

  it("records the roster and stops when settling opens more than ten minutes later", async () => {
    const { actions, sent } = chain({ now: START - 601 });
    const seating = await seatBlitzGame(actions, PLAYERS);
    expect(sent).toEqual(["record"]);
    expect(seating.seated).toEqual([]);
  });

  it("sends nothing to a game that has ended, whatever it was left without", async () => {
    const { actions, sent } = chain({ now: END, roster: [...PLAYERS], openSites: [...SITES] });
    expect((await seatBlitzGame(actions, PLAYERS)).openSites).toEqual(SITES);
    expect(sent).toEqual([]);
  });

  it.each([
    ["one player fewer", [0x11n]],
    ["one player more", [0x11n, 0x22n, 0x33n]],
    ["another player", [0x11n, 0x33n]],
  ])("refuses a game whose recorded roster has %s, before seating anyone", async (_case, roster) => {
    for (const now of [START - 601, START]) {
      const { actions, sent } = chain({ roster, now });
      await expect(seatBlitzGame(actions, PLAYERS)).rejects.toThrow("already holds another roster");
      expect(sent).toEqual([]);
    }
  });
});

describe("what Herald says of a Blitz game", () => {
  const snapshot = (family: string, tiles: object[]) => ({
    models: [
      { model: "GameRegistry", rows: [{ key: "", value: { family, start_settling_at: "0x3e8", end_at: "0x2328" } }] },
      { model: "PlayerEntry", rows: [{ key: "", value: { owner: "0x11" } }] },
      { model: "TileOccupancy", rows: tiles.map((value) => ({ key: "", value: value as Record<string, unknown> })) },
    ],
  });
  const tile = (category: NativeTileOccupier) => ({ alt: false, col: "0x5", row: "0x6", category });

  it("reads a reserved site as one to raise, and a raised one as done", () => {
    expect(blitzSeatingOf(snapshot("0x2", [tile(NativeTileOccupier.ReservedHyperstructure)]), PLAYERS)).toEqual({
      startSettlingAt: 1_000,
      endAt: 9_000,
      roster: PLAYERS,
      seated: [0x11n],
      openSites: [{ alt: false, x: 5, y: 6 }],
    });
    const raised = blitzSeatingOf(snapshot("0x2", [tile(NativeTileOccupier.Hyperstructure)]), PLAYERS);
    expect(raised.openSites).toEqual([]);
  });

  it("refuses a Frontier game", () => {
    expect(() => blitzSeatingOf(snapshot("0x1", []), [])).toThrow("Not a Blitz game");
  });
});

it("sends the roster through the Blitz settlement slot's authority call", () => {
  expect(rosterCall("0xabc", 9, PLAYERS)).toEqual({
    contractAddress: "0xabc",
    entrypoint: "authority_call",
    calldata: ["2", "7", "4", "9", "2", "17", "34"],
  });
});

it("reads the recorded roster from the Games contract's storage", async () => {
  const storage: Record<string, string> = {
    "0x6500fdde3287c6d3e13385d1ebc9ec501fa5f80d4d4ded55059ce06bebae144": "0x2",
    "0x7590416af00a7172a2d60a7ddf50570a13dee7d0f3239524284e45ca3165d3b": "0x11",
    "0x846a6929cc7b0f4830f8c2553d6a5e32e8851f8eadf317ca86879e01a063fa": "0x22",
  };
  const provider = {
    getStorageAt: async (contract: unknown, key: unknown) =>
      (contract === "0xabc" && storage[`0x${BigInt(key as bigint).toString(16)}`]) || "0x0",
  };
  expect(await recordedRoster(provider, "0xabc", 9)).toEqual(PLAYERS);
  expect(await recordedRoster(provider, "0xabc", 8)).toEqual([]);
});

it("reads a roster of distinct account addresses and refuses any other", () => {
  expect(readRoster(["0x11", "0x22"])).toEqual(PLAYERS);
  expect(() => readRoster([])).toThrow("at least one player");
  expect(() => readRoster(["0x11", "0x0011"])).toThrow("each player once");
  expect(() => readRoster(["name"])).toThrow("game account address");
});
