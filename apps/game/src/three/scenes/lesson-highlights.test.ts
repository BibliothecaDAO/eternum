import { type ActionHighlightDescriptor, ActionType } from "@bibliothecadao/eternum";
import { expect, it } from "vitest";
import { lessonHighlights } from "./lesson-highlights";

const lit = (col: number, actionType: ActionType): ActionHighlightDescriptor => ({
  hex: { col, row: 0 },
  actionType,
  kind: "endpoint",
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
