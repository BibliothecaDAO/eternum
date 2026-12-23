import { describe, expect, it } from "vitest";
import {
  resolveEntityActionPathsTransitionTokenSync,
  resolveEntityActionPathLookup,
} from "./worldmap-chunk-transition";

describe("resolveEntityActionPathLookup", () => {
  it("returns the clicked hex's path only while its paths belong to the latest transition, clearing a stale selection", () => {
    const path = [{ id: "target" }];
    const lookup = (
      hasSelectedEntity: boolean,
      actionPathsTransitionToken: number | null,
      latestTransitionToken: number,
    ) =>
      resolveEntityActionPathLookup({
        hasSelectedEntity,
        clickedHexKey: "10,12",
        actionPaths: new Map([["10,12", path]]),
        actionPathsTransitionToken,
        latestTransitionToken,
      });

    expect(lookup(true, 14, 14)).toEqual({ shouldClearStaleSelection: false, actionPath: path });
    expect(lookup(true, 14, 15)).toEqual({ shouldClearStaleSelection: true, actionPath: null });
    expect(lookup(true, null, 22)).toEqual({ shouldClearStaleSelection: false, actionPath: null });
    expect(lookup(false, 8, 8)).toEqual({ shouldClearStaleSelection: false, actionPath: null });
  });

  it("rejects stale lookup during rapid switch churn and accepts refreshed ownership", () => {
    const staleResult = resolveEntityActionPathLookup({
      hasSelectedEntity: true,
      clickedHexKey: "22,8",
      actionPaths: new Map<string, Array<{ id: string }>>([["22,8", [{ id: "stale-target" }]]]),
      actionPathsTransitionToken: 30,
      latestTransitionToken: 31,
    });

    expect(staleResult).toEqual({
      shouldClearStaleSelection: true,
      actionPath: null,
    });

    const freshPath = [{ id: "fresh-target" }];
    const freshResult = resolveEntityActionPathLookup({
      hasSelectedEntity: true,
      clickedHexKey: "22,8",
      actionPaths: new Map<string, Array<{ id: string }>>([["22,8", freshPath]]),
      actionPathsTransitionToken: 31,
      latestTransitionToken: 31,
    });

    expect(freshResult).toEqual({
      shouldClearStaleSelection: false,
      actionPath: freshPath,
    });
  });

  it("keeps stale lookup blocked after external sync churn preserves older ownership token", () => {
    const preservedToken = resolveEntityActionPathsTransitionTokenSync({
      selectedEntityId: 77,
      actionPathCount: 1,
      previousTransitionToken: 30,
    });

    expect(preservedToken).toBe(30);

    const result = resolveEntityActionPathLookup({
      hasSelectedEntity: true,
      clickedHexKey: "22,8",
      actionPaths: new Map<string, Array<{ id: string }>>([["22,8", [{ id: "stale-after-sync" }]]]),
      actionPathsTransitionToken: preservedToken,
      latestTransitionToken: 31,
    });

    expect(result).toEqual({
      shouldClearStaleSelection: true,
      actionPath: null,
    });
  });
});
