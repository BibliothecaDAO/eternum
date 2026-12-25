import { describe, expect, it } from "vitest";
import { placeFoeBlock, type StandingUnit } from "./foe-block-place";

const unit = (x: number, y: number): StandingUnit => ({
  foot: { x, y },
  halfWidth: 40,
  above: 60,
  below: 20,
});
const PIECES = {
  line: { width: 120, height: 30 },
  key: { width: 100, height: 40 },
  tag: { width: 80, height: 24 },
  ownTag: { width: 80, height: 24 },
};
const room = { left: 0, top: 0, right: 800, bottom: 600 };
const fight = { own: unit(200, 300), foe: unit(400, 300), ...PIECES, others: [], hud: [], countBottom: 330, room };

describe("the block at a picked enemy", () => {
  it("stays where it stood while the player moves the map a little and its line comes to fit beside its key", () => {
    const stood = placeFoeBlock({ ...fight, room: { ...room, left: 230 } });
    expect(stood.line.y).toBeLessThan(stood.key.y);
    const moved = placeFoeBlock({ ...fight, held: stood.choice });
    expect(moved).toMatchObject({ line: stood.line, key: stood.key, tag: stood.tag });
    expect(placeFoeBlock(fight).line).not.toEqual(stood.line);
  });

  it("stands clear of the interface's side columns", () => {
    const column = { x: 300, y: 100, width: 200, height: 130 };
    const place = placeFoeBlock({ ...fight, hud: [column] });
    for (const name of ["line", "key", "tag"] as const) {
      const { x, y } = place[name];
      const { width, height } = PIECES[name];
      const isClear =
        x + width <= column.x ||
        x >= column.x + column.width ||
        y + height <= column.y ||
        y >= column.y + column.height;
      expect(isClear, name).toBe(true);
    }
  });
});
