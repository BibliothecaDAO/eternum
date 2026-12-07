import { expect, it } from "vitest";
import { SceneName } from "./types";
import {
  resolvePendingTransitionStart,
  resolveSceneSwitchRequest,
  resolveTransitionFinalizePlan,
} from "./scene-manager-transition-policy";
import { nonEmpty } from "@/testing/non-empty";

it("resolveSceneSwitchRequest holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveSceneSwitchRequest>, unknown][] = [
    [
      "ignores requests for scenes that are not registered",
      [
        {
          requestedSceneName: SceneName.WorldMap,
          hasRequestedScene: false,
          transitionRequestToken: 3,
          transitionInProgress: true,
          pendingSceneName: SceneName.Hexception,
        },
      ],
      {
        shouldStartPendingTransition: false,
        nextTransitionRequestToken: 3,
        nextPendingSceneName: SceneName.Hexception,
      },
    ],
    [
      "queues and starts transition when no transition is in progress",
      [
        {
          requestedSceneName: SceneName.WorldMap,
          hasRequestedScene: true,
          transitionRequestToken: 5,
          transitionInProgress: false,
          pendingSceneName: undefined,
        },
      ],
      {
        shouldStartPendingTransition: true,
        nextTransitionRequestToken: 6,
        nextPendingSceneName: SceneName.WorldMap,
      },
    ],
    [
      "queues latest request without starting when transition is already in progress",
      [
        {
          requestedSceneName: SceneName.Hexception,
          hasRequestedScene: true,
          transitionRequestToken: 8,
          transitionInProgress: true,
          pendingSceneName: SceneName.WorldMap,
        },
      ],
      {
        shouldStartPendingTransition: false,
        nextTransitionRequestToken: 9,
        nextPendingSceneName: SceneName.Hexception,
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveSceneSwitchRequest(...input), rule).toEqual(expected);
  }
});

it("resolvePendingTransitionStart holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolvePendingTransitionStart>, unknown][] = [
    [
      "does nothing when there is no pending scene",
      [
        {
          pendingSceneName: undefined,
          hasPendingScene: false,
          transitionRequestToken: 1,
        },
      ],
      {
        shouldStartTransition: false,
        sceneNameToTransition: undefined,
        transitionToken: undefined,
        nextPendingSceneName: undefined,
      },
    ],
    [
      "clears stale pending scene names that are no longer registered",
      [
        {
          pendingSceneName: SceneName.WorldMap,
          hasPendingScene: false,
          transitionRequestToken: 2,
        },
      ],
      {
        shouldStartTransition: false,
        sceneNameToTransition: undefined,
        transitionToken: undefined,
        nextPendingSceneName: undefined,
      },
    ],
    [
      "consumes pending scene and starts transition for the active request token",
      [
        {
          pendingSceneName: SceneName.Hexception,
          hasPendingScene: true,
          transitionRequestToken: 7,
        },
      ],
      {
        shouldStartTransition: true,
        sceneNameToTransition: SceneName.Hexception,
        transitionToken: 7,
        nextPendingSceneName: undefined,
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolvePendingTransitionStart(...input), rule).toEqual(expected);
  }
});

it("resolveTransitionFinalizePlan holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveTransitionFinalizePlan>, unknown][] = [
    [
      "skips post-setup effects for superseded transitions but still chains pending transitions",
      [
        {
          transitionToken: 4,
          latestTransitionRequestToken: 5,
          hasPendingScene: true,
        },
      ],
      {
        isSuperseded: true,
        shouldRunPostSetupEffects: false,
        shouldStartPendingTransition: true,
      },
    ],
    [
      "runs post-setup effects for authoritative transitions",
      [
        {
          transitionToken: 6,
          latestTransitionRequestToken: 6,
          hasPendingScene: false,
        },
      ],
      {
        isSuperseded: false,
        shouldRunPostSetupEffects: true,
        shouldStartPendingTransition: false,
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveTransitionFinalizePlan(...input), rule).toEqual(expected);
  }
});
