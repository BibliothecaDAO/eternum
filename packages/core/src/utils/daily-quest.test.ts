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
  it("matches the contract's three-week vector", () => {
    expect(Array.from({ length: 21 }, (_, day) => dailyQuest(5n, day))).toEqual([
      6, 4, 0, 3, 1, 2, 5, 0, 2, 6, 3, 1, 4, 5, 4, 5, 2, 1, 3, 0, 6,
    ]);
  });
  it("draws every quest once per bag without repeating across a boundary", () => {
    for (let seed = 0n; seed < 20n; seed++) {
      const days = Array.from({ length: 56 }, (_, day) => dailyQuest(seed, day));
      for (let week = 0; week < 8; week++)
        expect([...days.slice(week * 7, week * 7 + 7)].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
      for (let day = 1; day < days.length; day++) expect(days[day]).not.toBe(days[day - 1]);
    }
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
