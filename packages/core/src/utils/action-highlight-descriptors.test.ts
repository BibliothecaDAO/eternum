import { describe, expect, it } from "vitest";
import { ActionType } from "./action-paths";
import { resolveActionHighlightDescriptors } from "./action-highlight-descriptors";

describe("resolveActionHighlightDescriptors", () => {
  it("names each tile of the reach once, with its order", () => {
    const feltCenter = 100;
    const origin = { col: feltCenter, row: feltCenter };

    const descriptors = resolveActionHighlightDescriptors(
      [
        [
          { hex: origin, actionType: ActionType.Move },
          { hex: { col: feltCenter + 1, row: feltCenter }, actionType: ActionType.Move },
        ],
        [
          { hex: origin, actionType: ActionType.Move },
          { hex: { col: feltCenter + 1, row: feltCenter }, actionType: ActionType.Move },
          { hex: { col: feltCenter + 2, row: feltCenter }, actionType: ActionType.Move },
        ],
        [
          { hex: origin, actionType: ActionType.Move },
          { hex: { col: feltCenter + 1, row: feltCenter }, actionType: ActionType.Move },
          { hex: { col: feltCenter + 1, row: feltCenter + 1 }, actionType: ActionType.Explore },
        ],
      ],
      feltCenter,
    );

    expect(descriptors).toEqual([
      {
        hex: { col: 1, row: 0 },
        actionType: ActionType.Move,
      },
      {
        hex: { col: 2, row: 0 },
        actionType: ActionType.Move,
      },
      {
        hex: { col: 1, row: 1 },
        actionType: ActionType.Explore,
      },
    ]);
  });

  it("keeps the order a tile ends a route with over a walk through it, whichever comes first", () => {
    const [origin, beside, beyond] = [100, 101, 102].map((col) => ({ col, row: 100 }));
    const through = [
      { hex: origin, actionType: ActionType.Move },
      { hex: beside, actionType: ActionType.Move },
      { hex: beyond, actionType: ActionType.Move },
    ];
    expect(resolveActionHighlightDescriptors([through], 100)).toEqual([
      { hex: { col: 1, row: 0 }, actionType: ActionType.Move, via: "single" },
      { hex: { col: 2, row: 0 }, actionType: ActionType.Move },
    ]);
    const fork = [...through.slice(0, 2), { hex: { col: 101, row: 101 }, actionType: ActionType.Explore }];
    expect(resolveActionHighlightDescriptors([through, fork], 100)).toEqual([
      { hex: { col: 1, row: 0 }, actionType: ActionType.Move, via: "shared" },
      { hex: { col: 2, row: 0 }, actionType: ActionType.Move },
      { hex: { col: 1, row: 1 }, actionType: ActionType.Explore },
    ]);
    const attack = [
      { hex: origin, actionType: ActionType.Move },
      { hex: beside, actionType: ActionType.Attack },
    ];
    for (const paths of [
      [through, attack],
      [attack, through],
    ])
      expect(resolveActionHighlightDescriptors(paths, 100)).toEqual([
        { hex: { col: 1, row: 0 }, actionType: ActionType.Attack },
        { hex: { col: 2, row: 0 }, actionType: ActionType.Move },
      ]);
  });
});
