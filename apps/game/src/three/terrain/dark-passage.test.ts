import { afterEach, describe, expect, it, vi } from "vitest";
import { DarkPassage } from "./dark-passage";

const grid = { spacing: 100 };
const rim = { col: 65, row: 50, alt: false };
const dark = { ...rim, col: 66 };

describe("crossing the last ring", () => {
  afterEach(() => vi.restoreAllMocks());

  it("chooses one back, one reach and ten quiet crossings per twelve equal buckets", () => {
    const random = vi.spyOn(Math, "random");
    const choices = Array.from({ length: 12 }, (_, i) => {
      random.mockReturnValueOnce((i + 0.5) / 12).mockReturnValue(0);
      const passage = new DarkPassage();
      passage.move(grid, 7, rim, dark, 10);
      expect(passage.visible(13.99)).toBeUndefined();
      return passage.visible(14)?.kind;
    });
    expect(choices).toEqual(["back", "reach", ...Array(10).fill(undefined)]);
  });

  it("ignores arrivals without a crossing, other bands, Deep and moves within the Dark", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    const passage = new DarkPassage();
    passage.move(grid, 7, undefined, dark, 0);
    passage.move(grid, 7, rim, { ...dark, row: 150 }, 0);
    passage.move(grid, 7, { ...rim, row: 350 }, { ...dark, row: 350 }, 0);
    passage.move(grid, 7, dark, { ...dark, col: 67 }, 0);
    expect(random).toHaveBeenCalledTimes(0);
    expect(passage.visible(4)).toBeUndefined();
  });

  it.each([50, 150, 250])("keeps a single delayed reach and 90 seconds of quiet on row %i", (row) => {
    const random = vi.spyOn(Math, "random").mockReturnValueOnce(0.1).mockReturnValueOnce(0.99).mockReturnValue(0);
    const passage = new DarkPassage();
    passage.move(grid, 7, { ...rim, row }, { ...dark, row }, 0);
    passage.move(grid, 8, rim, dark, 1);
    passage.move(grid, 8, dark, rim, 2);
    expect(passage.visible(13.8)).toBeUndefined();
    expect(passage.visible(14)).toEqual({ army: 7, kind: "reach", start: 13.9, end: 18.1 });
    expect(passage.visible(18.1)).toBeUndefined();
    passage.move(grid, 8, rim, dark, 108);
    expect(random).toHaveBeenCalledTimes(2);
    passage.move(grid, 9, rim, dark, 108.1);
    expect(passage.visible(112.1)?.army).toBe(9);
  });

  it("cancels before onset on exit and keeps quiet after an interrupted sighting", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const passage = new DarkPassage();
    passage.move(grid, 7, rim, dark, 0);
    passage.move(grid, 7, dark, rim, 1);
    expect(passage.visible(4)).toBeUndefined();
    passage.move(grid, 7, rim, dark, 5);
    expect(passage.visible(9)?.kind).toBe("back");
    passage.move(grid, 7, dark, undefined, 10);
    passage.move(grid, 8, rim, dark, 99);
    expect(passage.visible(103)).toBeUndefined();
  });
});
