import { expect, it, vi } from "vitest";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import { NativeFactStore } from "../client/native-fact-store";
import { type Angler, catchFish, keepFish, secondsBeforeBite, waitingCatch } from "./pond-fishing";
import { fishRoomsOf, fishShare, placeFill, placeGrowth, readPlaceRules, readRealmBoard } from "./realm-places";

const POND = 48;
const { nature_rules, place_rules, pet_rules, fish_rules } = release.definition.structures;
const realm = { game_id: 1, entity_id: 7n, base: { level: 0 } } as Angler["realm"];
const packed = (species: number, size: number, shimmer = false) => species + size * 16 + (shimmer ? 1024 : 0);

const lake = (first: readonly number[]) => {
  const store = new NativeFactStore();
  const set = (key: string, model: string, value: object) => ({ model, key, value: { game_id: 1, ...value } });
  const plots = [
    { inner_col: 11, inner_row: 10 },
    { inner_col: 12, inner_row: 10 },
  ];
  store.applyFacts([
    set("0x1", "NatureRules", nature_rules.Some),
    set("0x2", "PlaceRules", place_rules.Some),
    set("0x3", "PetRules", pet_rules.Some),
    set("0x4", "FishRules", fish_rules.Some),
    ...plots.map((plot, index) =>
      set(`0x1${index}`, "Building", {
        ...plot,
        structure_id: "7",
        category: POND,
        paused: false,
        labor_paid: "0",
      }),
    ),
    set("0x20", "PondFish", {
      ...plots[0],
      structure_id: "7",
      fish: String(first.reduce((sum, fish, room) => sum + BigInt(fish) * 65_536n ** BigInt(room), 0n)),
    }),
  ] as never);
  const line = (value: object) =>
    store.applyFacts([set("0x30", "FishLine", { entity_id: "7", kinds: 1, ...value })] as never);
  const orders = {
    catch_fish: vi.fn(async (_props: unknown) => line({ caught_at: "100", fish: packed(9, 63, true), waiting: false })),
    keep_fish: vi.fn(async (_props: unknown) => {}),
  };
  const angler = { store, realm, orders, signer: {} } as unknown as Angler;
  return { angler, line, orders };
};

const FULL = [packed(1, 3), packed(2, 4), packed(3, 5), packed(4, 6)];

it("puts a catch in the first joined Pond with room, and tells which fish the chain drew", async () => {
  const { angler, orders } = lake(FULL);
  const caught = await catchFish(angler, { col: 11, row: 10 });
  expect(caught).toEqual({ species: 9, size: 63, shimmer: true });
  expect(orders.catch_fish).toHaveBeenCalledWith(expect.objectContaining({ pond: { col: 12, row: 10 } }));
  await keepFish(angler, { col: 12, row: 10 }, 2);
  expect(orders.keep_fish).toHaveBeenCalledWith(expect.objectContaining({ pond: { col: 12, row: 10 }, room: 2 }));
});

it("counts the fish of a Pond in the strength of the joined Ponds", () => {
  const { angler } = lake([packed(1, 3), 0, packed(12, 5)]);
  const { store } = angler;
  const place = { col: 11, row: 10, category: POND };
  const [rules, board] = [readPlaceRules(store, 1), readRealmBoard(store, realm)];
  expect(placeGrowth(rules, board, place)).toBe((500 + 900) / 2 + 200);
  expect(placeFill(rules, board, place)).toEqual({ of: "fish", taken: 2, rooms: 8 });
});

it("holds the bite until the wait since the last catch is over", () => {
  const { angler, line } = lake([]);
  expect(secondsBeforeBite(angler, 90)).toBe(0);
  line({ caught_at: "90", fish: packed(1, 1), waiting: false });
  expect([92, 105, 200].map((now) => secondsBeforeBite(angler, now))).toEqual([13, 0, 0]);
});

it("passes on a refused order and stops listening", async () => {
  const { angler, orders, line } = lake([]);
  orders.catch_fish.mockRejectedValueOnce(new Error("refused"));
  await expect(catchFish(angler, { col: 11, row: 10 })).rejects.toThrow("refused");
  const read = vi.spyOn(angler.store, "get");
  line({ caught_at: "100", fish: packed(1, 1), waiting: false });
  expect(read).not.toHaveBeenCalled();
});

it("tells the fish that waits for a room, and none once it is kept", () => {
  const { angler, line } = lake(FULL);
  expect(waitingCatch(angler)).toBeUndefined();
  line({ caught_at: "90", fish: packed(9, 63, true), waiting: true });
  expect(waitingCatch(angler)).toEqual({ species: 9, size: 63, shimmer: true });
  line({ caught_at: "90", fish: packed(9, 63, true), waiting: false });
  expect(waitingCatch(angler)).toBeUndefined();
});

it("lists every room of a Pond, and shares a fish among its joined Ponds", () => {
  const { angler } = lake([packed(1, 3), 0, packed(12, 5)]);
  const place = { col: 11, row: 10, category: POND };
  const [rules, board] = [readPlaceRules(angler.store, 1), readRealmBoard(angler.store, realm)];
  expect(fishRoomsOf(rules, board, place).map(({ pond, room, fish }) => [pond.col, room, fish?.species])).toEqual([
    [11, 0, 1],
    [11, 1, undefined],
    [11, 2, 12],
    [11, 3, undefined],
    [12, 0, undefined],
    [12, 1, undefined],
    [12, 2, undefined],
    [12, 3, undefined],
  ]);
  expect(fishShare(rules, board, place, { species: 12 })).toBe(450);
});
