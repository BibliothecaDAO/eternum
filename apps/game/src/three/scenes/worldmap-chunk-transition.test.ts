import { describe, expect, it } from "vitest";
import { getRenderBounds } from "../utils/chunk-geometry";
import {
  resolveEntityActionPathsTransitionTokenSync,
  resolveEntityActionPathsTransitionTokenForForcedRefresh,
  resolvePendingChunkRefreshUiReason,
  shouldHoldShortcutArmySelectionProtection,
  shouldClearEntitySelectionForMissingActionPathOwnership,
  shouldClearEntitySelectionForEntityActionTransition,
  resolveRefreshCompletionActions,
  resolveRefreshExecutionPlan,
  resolveRefreshRunningActions,
  shouldRequestTileRefreshForStructureBoundsChange,
  shouldForceShortcutNavigationRefresh,
  shouldRunShortcutForceFallback,
  resolveRefreshExecutionToken,
  resolveChunkSwitchActions,
  shouldApplyRefreshToken,
  shouldAcceptExactTransitionToken,
  shouldRescheduleRefreshToken,
  shouldRunManagerUpdate,
  waitForChunkTransitionToSettle,
  resolveHydratedChunkRefreshFlushPlan,
  shouldForceChunkRefreshForZoomDistanceChange,
  resolveEntityActionPathLookup,
} from "./worldmap-chunk-transition";
import { nonEmpty } from "@/testing/non-empty";

it("resolveChunkSwitchActions holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveChunkSwitchActions>, unknown][] = [
    [
      "rolls back when fetch failed and transition is still current",
      [
        {
          projectionSyncSucceeded: false,
          isCurrentTransition: true,
          targetChunk: "24,24",
          previousChunk: "0,0",
        },
      ],
      {
        shouldRollback: true,
        shouldCommitManagers: false,
        shouldUnregisterPreviousChunk: false,
        shouldRestorePreviousState: true,
      },
    ],
    [
      "commits and unregisters previous chunk on successful switch",
      [
        {
          projectionSyncSucceeded: true,
          isCurrentTransition: true,
          targetChunk: "24,24",
          previousChunk: "0,0",
        },
      ],
      {
        shouldRollback: false,
        shouldCommitManagers: true,
        shouldUnregisterPreviousChunk: true,
        shouldRestorePreviousState: false,
      },
    ],
    [
      "ignores stale transitions when transition token is no longer current",
      [
        {
          projectionSyncSucceeded: true,
          isCurrentTransition: false,
          targetChunk: "24,24",
          previousChunk: "0,0",
        },
      ],
      {
        shouldRollback: false,
        shouldCommitManagers: false,
        shouldUnregisterPreviousChunk: false,
        shouldRestorePreviousState: false,
      },
    ],
    [
      "does not unregister when previous chunk equals target",
      [
        {
          projectionSyncSucceeded: true,
          isCurrentTransition: true,
          targetChunk: "24,24",
          previousChunk: "24,24",
        },
      ],
      {
        shouldRollback: false,
        shouldCommitManagers: true,
        shouldUnregisterPreviousChunk: false,
        shouldRestorePreviousState: false,
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveChunkSwitchActions(...input), rule).toEqual(expected);
  }
});

it("resolvePendingChunkRefreshUiReason holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolvePendingChunkRefreshUiReason>, unknown][] = [
    [
      "promotes queued refreshes to shortcut mode while tab selection is in flight",
      [
        {
          currentReason: "default",
          isShortcutArmySelectionInFlight: true,
        },
      ],
      "shortcut",
    ],
    [
      "keeps shortcut mode sticky until the queued refresh is consumed",
      [
        {
          currentReason: "shortcut",
          isShortcutArmySelectionInFlight: false,
        },
      ],
      "shortcut",
    ],
    [
      "stays in default mode when no shortcut selection is active",
      [
        {
          currentReason: "default",
          isShortcutArmySelectionInFlight: false,
        },
      ],
      "default",
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolvePendingChunkRefreshUiReason(...input), rule).toEqual(expected);
  }
});

it("shouldHoldShortcutArmySelectionProtection holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldHoldShortcutArmySelectionProtection>, unknown][] = [
    [
      "holds protection while a chunk refresh timer is pending",
      [
        {
          hasPendingChunkRefreshTimer: true,
          isChunkRefreshRunning: false,
          hasGlobalChunkSwitchPromise: false,
        },
      ],
      true,
    ],
    [
      "holds protection while a chunk refresh is running",
      [
        {
          hasPendingChunkRefreshTimer: false,
          isChunkRefreshRunning: true,
          hasGlobalChunkSwitchPromise: false,
        },
      ],
      true,
    ],
    [
      "holds protection while a global chunk switch is still in flight",
      [
        {
          hasPendingChunkRefreshTimer: false,
          isChunkRefreshRunning: false,
          hasGlobalChunkSwitchPromise: true,
        },
      ],
      true,
    ],
    [
      "releases protection when chunk work has fully drained",
      [
        {
          hasPendingChunkRefreshTimer: false,
          isChunkRefreshRunning: false,
          hasGlobalChunkSwitchPromise: false,
        },
      ],
      false,
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldHoldShortcutArmySelectionProtection(...input), rule).toEqual(expected);
  }
});

it("shouldRunManagerUpdate holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldRunManagerUpdate>, unknown][] = [
    [
      "allows updates when no transition token is provided",
      [
        {
          currentChunk: "24,24",
          targetChunk: "24,24",
          expectedTransitionToken: 5,
        },
      ],
      true,
    ],
    [
      "blocks updates for stale transition token",
      [
        {
          transitionToken: 4,
          expectedTransitionToken: 5,
          currentChunk: "24,24",
          targetChunk: "24,24",
        },
      ],
      false,
    ],
    [
      "blocks updates when chunk changed even with current token",
      [
        {
          transitionToken: 5,
          expectedTransitionToken: 5,
          currentChunk: "48,48",
          targetChunk: "24,24",
        },
      ],
      false,
    ],
    [
      "allows updates when token and chunk both match",
      [
        {
          transitionToken: 5,
          expectedTransitionToken: 5,
          currentChunk: "24,24",
          targetChunk: "24,24",
        },
      ],
      true,
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldRunManagerUpdate(...input), rule).toEqual(expected);
  }
});

describe("resolveEntityActionPathLookup", () => {
  it("returns the clicked action path when transition ownership matches", () => {
    const matchingPath = [{ id: "target-a" }];
    const result = resolveEntityActionPathLookup({
      hasSelectedEntity: true,
      clickedHexKey: "10,12",
      actionPaths: new Map<string, Array<{ id: string }>>([["10,12", matchingPath]]),
      actionPathsTransitionToken: 14,
      latestTransitionToken: 14,
    });

    expect(result).toEqual({
      shouldClearStaleSelection: false,
      actionPath: matchingPath,
    });
  });

  it("suppresses stale action-path usage when transition token changed", () => {
    const result = resolveEntityActionPathLookup({
      hasSelectedEntity: true,
      clickedHexKey: "10,12",
      actionPaths: new Map<string, Array<{ id: string }>>([["10,12", [{ id: "stale" }]]]),
      actionPathsTransitionToken: 14,
      latestTransitionToken: 15,
    });

    expect(result).toEqual({
      shouldClearStaleSelection: true,
      actionPath: null,
    });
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

  it("does not clear selection when token is temporarily unavailable", () => {
    const result = resolveEntityActionPathLookup({
      hasSelectedEntity: true,
      clickedHexKey: "10,12",
      actionPaths: new Map<string, Array<{ id: string }>>([["10,12", [{ id: "pending" }]]]),
      actionPathsTransitionToken: null,
      latestTransitionToken: 22,
    });

    expect(result).toEqual({
      shouldClearStaleSelection: false,
      actionPath: null,
    });
  });

  it("treats falsy selection IDs as valid when caller indicates selected", () => {
    const path = [{ id: "zero-id-target" }];
    const result = resolveEntityActionPathLookup({
      hasSelectedEntity: true,
      clickedHexKey: "1,1",
      actionPaths: new Map<string, Array<{ id: string }>>([["1,1", path]]),
      actionPathsTransitionToken: 8,
      latestTransitionToken: 8,
    });

    expect(result).toEqual({
      shouldClearStaleSelection: false,
      actionPath: path,
    });
  });

  it("returns no-op when no entity is selected", () => {
    const result = resolveEntityActionPathLookup({
      hasSelectedEntity: false,
      clickedHexKey: "1,1",
      actionPaths: new Map<string, Array<{ id: string }>>([["1,1", [{ id: "ignored" }]]]),
      actionPathsTransitionToken: 8,
      latestTransitionToken: 8,
    });

    expect(result).toEqual({
      shouldClearStaleSelection: false,
      actionPath: null,
    });
  });
});

it("resolveEntityActionPathsTransitionTokenSync holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveEntityActionPathsTransitionTokenSync>, unknown][] = [
    [
      "does not re-stamp stale ownership token during external sync with active paths",
      [
        {
          selectedEntityId: 11,
          actionPathCount: 4,
          previousTransitionToken: 14,
        },
      ],
      14,
    ],
    [
      "does not mint ownership when active paths exist without a prior token",
      [
        {
          selectedEntityId: 11,
          actionPathCount: 4,
          previousTransitionToken: null,
        },
      ],
      null,
    ],
    [
      "clears ownership token when active paths disappear",
      [
        {
          selectedEntityId: 11,
          actionPathCount: 0,
          previousTransitionToken: 14,
        },
      ],
      null,
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveEntityActionPathsTransitionTokenSync(...input), rule).toEqual(expected);
  }
});

it("shouldClearEntitySelectionForMissingActionPathOwnership holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldClearEntitySelectionForMissingActionPathOwnership>, unknown][] = [
    [
      "clears when selected entity has active paths but no ownership token",
      [
        {
          selectedEntityId: 33,
          actionPathCount: 2,
          actionPathsTransitionToken: null,
        },
      ],
      true,
    ],
    [
      "does not clear when there are no active paths",
      [
        {
          selectedEntityId: 33,
          actionPathCount: 0,
          actionPathsTransitionToken: null,
        },
      ],
      false,
    ],
    [
      "does not clear when no entity is selected",
      [
        {
          selectedEntityId: null,
          actionPathCount: 2,
          actionPathsTransitionToken: null,
        },
      ],
      false,
    ],
    [
      "does not clear when ownership token is present",
      [
        {
          selectedEntityId: 33,
          actionPathCount: 2,
          actionPathsTransitionToken: 12,
        },
      ],
      false,
    ],
    [
      "does not clear while local action-path ownership stamping is pending",
      [
        {
          selectedEntityId: 33,
          actionPathCount: 2,
          actionPathsTransitionToken: null,
          allowPendingLocalOwnership: true,
        },
      ],
      false,
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldClearEntitySelectionForMissingActionPathOwnership(...input), rule).toEqual(expected);
  }
});

it("resolveEntityActionPathsTransitionTokenForForcedRefresh holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveEntityActionPathsTransitionTokenForForcedRefresh>, unknown][] = [
    [
      "re-stamps ownership to latest token on same-chunk forced refresh",
      [
        {
          selectedEntityId: 7,
          actionPathCount: 3,
          currentChunk: "16,16",
          targetChunk: "16,16",
          nextTransitionToken: 52,
          previousTransitionToken: 51,
        },
      ],
      52,
    ],
    [
      "re-stamps ownership on same-chunk forced refresh even when prior ownership is missing",
      [
        {
          selectedEntityId: 7,
          actionPathCount: 3,
          currentChunk: "16,16",
          targetChunk: "16,16",
          nextTransitionToken: 52,
          previousTransitionToken: null,
        },
      ],
      52,
    ],
    [
      "does not change ownership for non-local forced refreshes",
      [
        {
          selectedEntityId: 7,
          actionPathCount: 3,
          currentChunk: "16,16",
          targetChunk: "32,16",
          nextTransitionToken: 52,
          previousTransitionToken: 51,
        },
      ],
      51,
    ],
    [
      "clears ownership when forced refresh runs without active selection paths",
      [
        {
          selectedEntityId: 7,
          actionPathCount: 0,
          currentChunk: "16,16",
          targetChunk: "16,16",
          nextTransitionToken: 52,
          previousTransitionToken: 51,
        },
      ],
      null,
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveEntityActionPathsTransitionTokenForForcedRefresh(...input), rule).toEqual(expected);
  }
});

it("shouldClearEntitySelectionForEntityActionTransition holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldClearEntitySelectionForEntityActionTransition>, unknown][] = [
    ["clears only on defined -> null transition", [42, null], true],
    ["does not clear for repeated null -> null callbacks", [null, null], false],
    ["treats falsy IDs as valid selected values for transition checks", [0, null], true],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldClearEntitySelectionForEntityActionTransition(...input), rule).toEqual(expected);
  }
});

it("shouldAcceptExactTransitionToken holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldAcceptExactTransitionToken>, unknown][] = [
    ["accepts updates without a transition token", [undefined, 3], true],
    ["accepts token equal to latest token", [3, 3], true],
    ["rejects token greater than latest token", [4, 3], false],
    ["rejects stale token lower than latest token", [2, 3], false],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldAcceptExactTransitionToken(...input), rule).toEqual(expected);
  }
});

it("shouldApplyRefreshToken holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldApplyRefreshToken>, unknown][] = [
    ["accepts refresh when scheduled token matches latest token", [7, 7], true],
    ["rejects refresh when scheduled token is stale", [6, 7], false],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldApplyRefreshToken(...input), rule).toEqual(expected);
  }
});

it("shouldRescheduleRefreshToken holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldRescheduleRefreshToken>, unknown][] = [
    ["reschedules when scheduled token is older than latest token", [6, 7], true],
    ["does not reschedule when scheduled token equals latest token", [7, 7], false],
    ["does not reschedule when scheduled token is newer than latest token", [8, 7], false],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldRescheduleRefreshToken(...input), rule).toEqual(expected);
  }
});

it("resolveRefreshExecutionToken holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveRefreshExecutionToken>, unknown][] = [
    ["uses latest token when scheduled token is stale", [6, 9], 9],
    ["keeps scheduled token when it is current", [9, 9], 9],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveRefreshExecutionToken(...input), rule).toEqual(expected);
  }
});

it("resolveRefreshExecutionPlan holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveRefreshExecutionPlan>, unknown][] = [
    [
      "applies scheduled work when token is current",
      [9, 9],
      {
        shouldApplyScheduled: true,
        shouldRecordSuperseded: false,
        executionToken: 9,
      },
    ],
    [
      "executes latest token and marks superseded when scheduled token is stale",
      [7, 9],
      {
        shouldApplyScheduled: false,
        shouldRecordSuperseded: true,
        executionToken: 9,
      },
    ],
    [
      "preserves newer scheduled token while still marking superseded",
      [10, 9],
      {
        shouldApplyScheduled: false,
        shouldRecordSuperseded: true,
        executionToken: 10,
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveRefreshExecutionPlan(...input), rule).toEqual(expected);
  }
});

it("resolveRefreshRunningActions holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveRefreshRunningActions>, unknown][] = [
    [
      "requests reschedule when currently scheduled token is stale",
      [7, 9],
      {
        shouldMarkRerunRequested: true,
        shouldRescheduleTimer: true,
      },
    ],
    [
      "skips timer reschedule when scheduled token is current",
      [9, 9],
      {
        shouldMarkRerunRequested: true,
        shouldRescheduleTimer: false,
      },
    ],
    [
      "skips timer reschedule when scheduled token is newer than latest",
      [10, 9],
      {
        shouldMarkRerunRequested: true,
        shouldRescheduleTimer: false,
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveRefreshRunningActions(...input), rule).toEqual(expected);
  }
});

it("resolveRefreshCompletionActions holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveRefreshCompletionActions>, unknown][] = [
    [
      "schedules rerun when a newer request exists",
      [
        {
          appliedToken: 7,
          latestToken: 9,
          rerunRequested: false,
        },
      ],
      {
        hasNewerRequest: true,
        shouldScheduleRerun: true,
        shouldClearRerunRequested: true,
      },
    ],
    [
      "schedules rerun when explicit rerun was requested",
      [
        {
          appliedToken: 9,
          latestToken: 9,
          rerunRequested: true,
        },
      ],
      {
        hasNewerRequest: false,
        shouldScheduleRerun: true,
        shouldClearRerunRequested: true,
      },
    ],
    [
      "does not schedule rerun when no newer request or rerun flag exists",
      [
        {
          appliedToken: 9,
          latestToken: 9,
          rerunRequested: false,
        },
      ],
      {
        hasNewerRequest: false,
        shouldScheduleRerun: false,
        shouldClearRerunRequested: false,
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveRefreshCompletionActions(...input), rule).toEqual(expected);
  }
});

describe("shouldRequestTileRefreshForStructureBoundsChange", () => {
  const renderSize = { width: 48, height: 48 };
  const chunkSize = 24;

  it("returns false when current chunk is null", () => {
    expect(
      shouldRequestTileRefreshForStructureBoundsChange({
        currentChunk: "null",
        isChunkTransitioning: false,
        oldHex: { col: 0, row: 0 },
        newHex: { col: 1, row: 1 },
        renderSize,
        chunkSize,
      }),
    ).toBe(false);
  });

  it("returns false while chunk transition is active", () => {
    expect(
      shouldRequestTileRefreshForStructureBoundsChange({
        currentChunk: "0,0",
        isChunkTransitioning: true,
        oldHex: { col: 0, row: 0 },
        newHex: { col: 1, row: 1 },
        renderSize,
        chunkSize,
      }),
    ).toBe(false);
  });

  it("returns false for malformed current chunk key", () => {
    expect(
      shouldRequestTileRefreshForStructureBoundsChange({
        currentChunk: "bad-key",
        isChunkTransitioning: false,
        oldHex: { col: 0, row: 0 },
        newHex: { col: 1, row: 1 },
        renderSize,
        chunkSize,
      }),
    ).toBe(false);
  });

  it("returns true when old or new hex falls inside render bounds", () => {
    expect(
      shouldRequestTileRefreshForStructureBoundsChange({
        currentChunk: "0,0",
        isChunkTransitioning: false,
        oldHex: { col: 0, row: 0 },
        newHex: { col: 100, row: 100 },
        renderSize,
        chunkSize,
      }),
    ).toBe(true);

    expect(
      shouldRequestTileRefreshForStructureBoundsChange({
        currentChunk: "0,0",
        isChunkTransitioning: false,
        oldHex: { col: 100, row: 100 },
        newHex: { col: 0, row: 0 },
        renderSize,
        chunkSize,
      }),
    ).toBe(true);
  });

  it("returns false when both old and new hex are outside render bounds", () => {
    expect(
      shouldRequestTileRefreshForStructureBoundsChange({
        currentChunk: "0,0",
        isChunkTransitioning: false,
        oldHex: { col: 100, row: 100 },
        newHex: { col: 200, row: 200 },
        renderSize,
        chunkSize,
      }),
    ).toBe(false);
  });

  it("keeps structure bounds decisions in parity with canonical getRenderBounds edges", () => {
    const cases = [
      { currentChunk: "0,0", renderSize: { width: 48, height: 48 }, chunkSize: 24 },
      { currentChunk: "24,-24", renderSize: { width: 49, height: 49 }, chunkSize: 24 },
      { currentChunk: "72,48", renderSize: { width: 80, height: 65 }, chunkSize: 24 },
    ];

    cases.forEach(({ currentChunk, renderSize, chunkSize }) => {
      const [startRow, startCol] = currentChunk.split(",").map(Number);
      const bounds = getRenderBounds(startRow, startCol, renderSize, chunkSize);

      expect(
        shouldRequestTileRefreshForStructureBoundsChange({
          currentChunk,
          isChunkTransitioning: false,
          oldHex: { col: bounds.minCol, row: bounds.minRow },
          newHex: undefined,
          renderSize,
          chunkSize,
        }),
      ).toBe(true);

      expect(
        shouldRequestTileRefreshForStructureBoundsChange({
          currentChunk,
          isChunkTransitioning: false,
          oldHex: undefined,
          newHex: { col: bounds.maxCol, row: bounds.maxRow },
          renderSize,
          chunkSize,
        }),
      ).toBe(true);

      expect(
        shouldRequestTileRefreshForStructureBoundsChange({
          currentChunk,
          isChunkTransitioning: false,
          oldHex: { col: bounds.minCol - 1, row: bounds.minRow },
          newHex: { col: bounds.maxCol + 1, row: bounds.maxRow + 1 },
          renderSize,
          chunkSize,
        }),
      ).toBe(false);
    });
  });
});

it("shouldForceShortcutNavigationRefresh holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldForceShortcutNavigationRefresh>, unknown][] = [
    [
      "forces refresh for instant shortcut camera jump",
      [
        {
          isShortcutNavigation: true,
          transitionDurationSeconds: 0,
          chunkChanged: true,
        },
      ],
      true,
    ],
    [
      "does not force refresh for animated shortcut camera moves",
      [
        {
          isShortcutNavigation: true,
          transitionDurationSeconds: 0.25,
          chunkChanged: true,
        },
      ],
      false,
    ],
    [
      "does not force refresh when shortcut target stays in the same chunk",
      [
        {
          isShortcutNavigation: true,
          transitionDurationSeconds: 0,
          chunkChanged: false,
        },
      ],
      false,
    ],
    [
      "does not force refresh for non-shortcut navigation",
      [
        {
          isShortcutNavigation: false,
          transitionDurationSeconds: 0,
          chunkChanged: true,
        },
      ],
      false,
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldForceShortcutNavigationRefresh(...input), rule).toEqual(expected);
  }
});

it("shouldRunShortcutForceFallback holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldRunShortcutForceFallback>, unknown][] = [
    [
      "runs fallback when chunk changed and initial shortcut switch did not switch",
      [
        {
          isShortcutNavigation: true,
          chunkChanged: true,
          initialSwitchSucceeded: false,
        },
      ],
      true,
    ],
    [
      "does not run fallback when initial shortcut switch already succeeded",
      [
        {
          isShortcutNavigation: true,
          chunkChanged: true,
          initialSwitchSucceeded: true,
        },
      ],
      false,
    ],
    [
      "does not run fallback when chunk did not change",
      [
        {
          isShortcutNavigation: true,
          chunkChanged: false,
          initialSwitchSucceeded: false,
        },
      ],
      false,
    ],
    [
      "does not run fallback for non-shortcut navigation",
      [
        {
          isShortcutNavigation: false,
          chunkChanged: true,
          initialSwitchSucceeded: false,
        },
      ],
      false,
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldRunShortcutForceFallback(...input), rule).toEqual(expected);
  }
});

describe("waitForChunkTransitionToSettle", () => {
  it("waits through transition promise replacement races", async () => {
    let resolveFirst: (() => void) | undefined;
    let resolveSecond: (() => void) | undefined;
    let reads = 0;

    const first = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise<void>((resolve) => {
      resolveSecond = resolve;
    });

    const getTransitionPromise = () => {
      reads += 1;
      if (reads <= 2) return first;
      if (reads === 3) return second;
      return null;
    };

    const waitPromise = waitForChunkTransitionToSettle(getTransitionPromise);
    resolveFirst?.();

    let settled = false;
    void waitPromise.then(() => {
      settled = true;
    });

    await Promise.resolve();
    expect(settled).toBe(false);

    resolveSecond?.();
    await waitPromise;
    expect(settled).toBe(true);
  });

  it("invokes error handler and continues waiting for newer transitions", async () => {
    let rejectFirst: ((error?: unknown) => void) | undefined;
    let resolveSecond: (() => void) | undefined;
    const capturedErrors: unknown[] = [];
    let reads = 0;

    const first = new Promise<void>((_, reject) => {
      rejectFirst = reject;
    });
    const second = new Promise<void>((resolve) => {
      resolveSecond = resolve;
    });

    const getTransitionPromise = () => {
      reads += 1;
      if (reads <= 2) return first;
      if (reads === 3) return second;
      return null;
    };

    const waitPromise = waitForChunkTransitionToSettle(getTransitionPromise, (error) => {
      capturedErrors.push(error);
    });

    const failure = new Error("first switch failed");
    rejectFirst?.(failure);
    await Promise.resolve();
    expect(capturedErrors).toEqual([failure]);

    resolveSecond?.();
    await waitPromise;
  });

  it("returns after max iterations when getTransitionPromise always returns a new promise", async () => {
    let iterations = 0;
    const getTransitionPromise = () => {
      iterations++;
      return Promise.resolve();
    };

    await waitForChunkTransitionToSettle(getTransitionPromise, undefined, { maxIterations: 50 });
    expect(iterations).toBeGreaterThan(1);
    expect(iterations).toBeLessThanOrEqual(51);
  });

  it("reads no transition once the scene is switched off: none if it is off at the start, five if it goes off after the fifth", async () => {
    const readsUntil = async (switchedOffAfter: number) => {
      let reads = 0;
      const getTransitionPromise = () => {
        reads++;
        return Promise.resolve();
      };
      await waitForChunkTransitionToSettle(getTransitionPromise, undefined, {
        isSwitchedOff: () => reads >= switchedOffAfter,
        maxIterations: 100,
      });
      return reads;
    };

    expect(await readsUntil(0)).toBe(0);
    expect(await readsUntil(5)).toBe(5);
  });
});

it("resolveHydratedChunkRefreshFlushPlan holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveHydratedChunkRefreshFlushPlan>, unknown][] = [
    [
      "defers and preserves queued chunk keys while transition is in progress",
      [
        {
          queuedChunkKeys: ["24,0", "48,0"],
          currentChunk: "24,0",
          isChunkTransitioning: true,
        },
      ],
      {
        shouldDefer: true,
        shouldForceRefreshCurrentChunk: false,
        remainingQueuedChunkKeys: ["24,0", "48,0"],
      },
    ],
    [
      "forces refresh when current chunk is queued and scene is stable",
      [
        {
          queuedChunkKeys: ["24,0", "48,0"],
          currentChunk: "24,0",
          isChunkTransitioning: false,
        },
      ],
      {
        shouldDefer: false,
        shouldForceRefreshCurrentChunk: true,
        remainingQueuedChunkKeys: ["48,0"],
      },
    ],
    [
      "skips refresh when current chunk is not queued and scene is stable",
      [
        {
          queuedChunkKeys: ["48,0"],
          currentChunk: "24,0",
          isChunkTransitioning: false,
        },
      ],
      {
        shouldDefer: false,
        shouldForceRefreshCurrentChunk: false,
        remainingQueuedChunkKeys: ["48,0"],
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveHydratedChunkRefreshFlushPlan(...input), rule).toEqual(expected);
  }
});

it("shouldForceChunkRefreshForZoomDistanceChange holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldForceChunkRefreshForZoomDistanceChange>, unknown][] = [
    [
      "forces refresh when zoom distance delta reaches the threshold",
      [
        {
          previousDistance: 20,
          nextDistance: 20.75,
          threshold: 0.75,
        },
      ],
      true,
    ],
    [
      "does not force refresh for small zoom drift below threshold",
      [
        {
          previousDistance: 20,
          nextDistance: 20.4,
          threshold: 0.75,
        },
      ],
      false,
    ],
    [
      "does not force refresh when previous distance is unavailable",
      [
        {
          previousDistance: null,
          nextDistance: 40,
          threshold: 0.75,
        },
      ],
      false,
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldForceChunkRefreshForZoomDistanceChange(...input), rule).toEqual(expected);
  }
});
