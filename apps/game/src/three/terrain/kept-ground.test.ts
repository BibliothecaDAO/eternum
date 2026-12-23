import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { PreparedTerrainPage, TerrainPageRequest } from "./terrain-types";
import { GroundKeeper, type GroundAsked } from "./kept-ground";

const GIGABYTE = 1_000_000_000;

const requestFor = (pageKey: string) => ({ pageKey, cells: [{ col: 1, row: 2 }] }) as unknown as TerrainPageRequest;
const groundOf = (height: number) =>
  ({
    buffers: { positions: new Float32Array([height, 1, 2]) },
    waterBuffers: null,
    propInstances: [{ worldX: 4 }],
  }) as unknown as PreparedTerrainPage;

const leaveFree = (bytes: number) =>
  vi.stubGlobal("navigator", { storage: { estimate: async () => ({ quota: bytes, usage: 0 }) } });

const HOME: GroundAsked = { origin: { col: 0, row: 0 }, request: requestFor("home") };

const askedBy = async (maker: string | null, asked = HOME, height = 7) => {
  const workOut = vi.fn(() => groundOf(height));
  const keeper = new GroundKeeper(maker);
  const ground = await keeper.keptOrWorkedOut(asked, workOut);
  await keeper.settled();
  return { positions: Array.from(ground.buffers.positions), isWorkedOut: workOut.mock.calls.length > 0 };
};

const keptStore = async (mode: IDBTransactionMode) => {
  const database = await new Promise<IDBDatabase>((resolve) => {
    const opening = indexedDB.open("realms-kept-ground");
    opening.onsuccess = () => resolve(opening.result);
  });
  return database.transaction("ground", mode).objectStore("ground");
};

const keptKeys = async () => {
  const asked = (await keptStore("readonly")).getAllKeys();
  return new Promise<IDBValidKey[]>((resolve) => (asked.onsuccess = () => resolve(asked.result)));
};

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  leaveFree(20 * GIGABYTE);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("gives a return the ground the first visit worked out", async () => {
  expect((await askedBy("1")).isWorkedOut).toBe(true);
  expect(await askedBy("1", HOME, 9)).toEqual({ positions: [7, 1, 2], isWorkedOut: false });
});

it("works out the ground of another place", async () => {
  await askedBy("1");
  expect((await askedBy("1", { ...HOME, request: requestFor("shop") })).isWorkedOut).toBe(true);
});

it("neither keeps nor reads ground around a match's site, which no later load asks for", async () => {
  await askedBy("1");
  const kept = await keptKeys();
  const afterMatch = { ...HOME, origin: { col: 640, row: 640 } };
  expect(await askedBy("1", afterMatch, 9)).toEqual({ positions: [9, 1, 2], isWorkedOut: true });
  expect(await keptKeys()).toEqual(kept);
  expect(await askedBy("1", HOME, 9)).toEqual({ positions: [7, 1, 2], isWorkedOut: false });
});

it("throws away the ground that another version of its maker worked out", async () => {
  await askedBy("1");
  expect(await askedBy("2", HOME, 9)).toEqual({ positions: [9, 1, 2], isWorkedOut: true });
  expect((await keptKeys()).map((key) => String(key).split(":")[0])).toEqual(["2"]);
});

it("keeps nothing, and gives back what it kept, once the disk has less than a gigabyte free", async () => {
  await askedBy("1");
  leaveFree(GIGABYTE - 1);
  expect((await askedBy("1")).isWorkedOut).toBe(true);
  expect(await keptKeys()).toEqual([]);
});

it.each([
  ["empty", () => ({})],
  ["cut short", () => ({ page: groundOf(7), size: 99 })],
])("builds the ground again when its copy is %s", async (_how, broken) => {
  await askedBy("1");
  const [key] = await keptKeys();
  (await keptStore("readwrite")).put(broken(), key);
  expect(await askedBy("1", HOME, 9)).toEqual({ positions: [9, 1, 2], isWorkedOut: true });
  expect(await askedBy("1")).toEqual({ positions: [9, 1, 2], isWorkedOut: false });
});

it("builds the ground when the browser keeps nothing, or never answers", async () => {
  vi.stubGlobal("indexedDB", {
    open: () => {
      throw new Error("refused");
    },
  });
  expect((await askedBy("1")).isWorkedOut).toBe(true);
  vi.stubGlobal("indexedDB", { open: () => ({}) });
  expect((await askedBy("1")).isWorkedOut).toBe(true);
});

it("keeps nothing on a dev server, whose maker has no build", async () => {
  await askedBy(null);
  expect((await askedBy(null)).isWorkedOut).toBe(true);
});
