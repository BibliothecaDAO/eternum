import { type ActionHighlightDescriptor, ActionType } from "@bibliothecadao/eternum";
import { expect, it } from "vitest";
import { lessonHighlights, needsReframing } from "./lesson-highlights";

const lit = (col: number, actionType: ActionType): ActionHighlightDescriptor => ({
  hex: { col, row: 0 },
  actionType,
  kind: "frontier",
  isEndpoint: true,
  isSharedRoute: false,
  pathDepth: 1,
});
const upToFive = ({ col }: { col: number }) => col <= 5;
const dark = lit(5, ActionType.Explore);
const farDark = lit(6, ActionType.Explore);
const seen = lit(2, ActionType.Move);

it("lights only the dark tiles near home while the lesson asks to explore", () => {
  expect(lessonHighlights([seen, dark, farDark], { kind: "explore" }, upToFive)).toEqual([dark]);
});

it("lights every order again from an army with no dark tile near home, or once the lesson is over", () => {
  expect(lessonHighlights([seen, farDark], { kind: "explore" }, upToFive)).toEqual([seen, farDark]);
  expect(lessonHighlights([seen, dark, farDark], null, upToFive)).toEqual([seen, dark, farDark]);
  expect(lessonHighlights([seen, farDark], { kind: "attack", tile: { col: 1, row: 1 } }, upToFive)).toEqual([
    seen,
    farDark,
  ]);
});

it("asks for the army to be framed again only when every lit tile is off the open map", () => {
  const open = { left: 0, right: 390, top: 70, bottom: 633 };
  const behindTheArmyPanel = { x: 134, y: 643 };
  const offTheScreen = { x: -35, y: 554 };
  const inTheOpen = { x: 250, y: 470 };
  expect(needsReframing([behindTheArmyPanel, offTheScreen], open)).toBe(true);
  expect(needsReframing([behindTheArmyPanel, inTheOpen], open)).toBe(false);
  expect(needsReframing([], open)).toBe(false);
});
