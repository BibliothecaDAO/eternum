import { hash } from "starknet";
import { describe, expect, it, vi } from "vitest";
import { dailyQuest, questWeek } from "./daily-quest";

vi.mock("starknet", async (importOriginal) => {
  const actual = await importOriginal<typeof import("starknet")>();
  return {
    ...actual,
    hash: { ...actual.hash, computePoseidonHashOnElements: vi.fn(actual.hash.computePoseidonHashOnElements) },
  };
});

describe("daily quest calendar", () => {
  it("names the contract's and Herald's quest on each of 200 days", () => {
    const packed = [0, 50, 100, 150].map((first) =>
      Array.from({ length: 50 }, (_, index) => dailyQuest(5n, first + index)).reduce(
        (days, kind) => days * 4n + BigInt(kind),
        0n,
      ),
    );
    expect(packed).toEqual([
      0x932739d8788d9cc64ec6d2784n,
      0xe72e46cb4c6721e4e1b4b4b78n,
      0x8dd26c4ed2d2c9c9d8e44ee4dn,
      0x2c9b49cd26c4b72398d8d3639n,
    ]);
  });
  it("draws every quest once in each four days and none two days running, over 200 days", () => {
    for (let seed = 0n; seed < 20n; seed++) {
      const days = Array.from({ length: 200 }, (_, day) => dailyQuest(seed, day));
      for (let first = 0; first < 200; first += 4)
        expect([...days.slice(first, first + 4)].sort()).toEqual([0, 1, 2, 3]);
      for (let day = 1; day < days.length; day++) expect(days[day]).not.toBe(days[day - 1]);
    }
  });
  it("reads the seven days of the week a day falls in", () => {
    expect(questWeek(5n, 9)).toEqual([7, 8, 9, 10, 11, 12, 13].map((day) => ({ day, quest: dailyQuest(5n, day) })));
  });
  it("reads a week's quests again without hashing, the HUD reading them on every render", () => {
    const hashing = vi.mocked(hash.computePoseidonHashOnElements);
    const first = questWeek(987n, 30);
    expect(hashing).toHaveBeenCalled();
    hashing.mockClear();

    expect(questWeek(987n, 30)).toEqual(first);
    expect(dailyQuest(987n, 31)).toBe(first.find(({ day }) => day === 31)!.quest);
    expect(hashing).not.toHaveBeenCalled();
  });
  it("rejects invalid days", () => {
    for (const day of [-1, 0.5, NaN, Infinity]) expect(() => dailyQuest(5n, day)).toThrow("Invalid quest day");
  });
});
