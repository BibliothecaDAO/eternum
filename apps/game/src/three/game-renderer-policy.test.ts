import { expect, it } from "vitest";
import {
  resolveRendererEnvironmentPolicy,
  resolveLabelRenderDecision,
  resolveLabelRenderIntervalMs,
} from "./game-renderer-policy";
import { nonEmpty } from "@/testing/non-empty";

it("resolveLabelRenderIntervalMs holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveLabelRenderIntervalMs>, unknown][] = [
    ["floors the close-view cadence at one frame on desktop", ["close", false], 16],
    ["scales the close-view floor on mobile", ["close", true], 24],
    ["scales medium cadence on mobile", ["medium", true], 50],
    ["returns far-view cadence for desktop", ["far", false], 100],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveLabelRenderIntervalMs(...input), rule).toEqual(expected);
  }
});

it("resolveLabelRenderDecision holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveLabelRenderDecision>, unknown][] = [
    [
      "renders immediately when labels are dirty",
      [
        {
          now: 200,
          lastLabelRenderTime: 120,
          labelsDirty: true,
          lastLabelsActive: false,
          labelsActive: false,
          intervalMs: 33,
        },
      ],
      {
        shouldRender: true,
        nextLabelsDirty: false,
        nextLastLabelsActive: false,
        nextLastLabelRenderTime: 200,
      },
    ],
    [
      "marks labels dirty when active state changes and renders",
      [
        {
          now: 350,
          lastLabelRenderTime: 340,
          labelsDirty: false,
          lastLabelsActive: false,
          labelsActive: true,
          intervalMs: 100,
        },
      ],
      {
        shouldRender: true,
        nextLabelsDirty: false,
        nextLastLabelsActive: true,
        nextLastLabelRenderTime: 350,
      },
    ],
    [
      "renders on cadence when labels are active",
      [
        {
          now: 1000,
          lastLabelRenderTime: 890,
          labelsDirty: false,
          lastLabelsActive: true,
          labelsActive: true,
          intervalMs: 100,
        },
      ],
      {
        shouldRender: true,
        nextLabelsDirty: false,
        nextLastLabelsActive: true,
        nextLastLabelRenderTime: 1000,
      },
    ],
    [
      "skips render when labels are stable and cadence not reached",
      [
        {
          now: 930,
          lastLabelRenderTime: 890,
          labelsDirty: false,
          lastLabelsActive: true,
          labelsActive: true,
          intervalMs: 100,
        },
      ],
      {
        shouldRender: false,
        nextLabelsDirty: false,
        nextLastLabelsActive: true,
        nextLastLabelRenderTime: 890,
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveLabelRenderDecision(...input), rule).toEqual(expected);
  }
});

it("resolveRendererEnvironmentPolicy holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveRendererEnvironmentPolicy>, unknown][] = [
    [
      "applies environment IBL with the requested intensity when the backend supports it",
      [
        {
          capabilities: { supportsEnvironmentIbl: true },
          intensity: 0.55,
        },
      ],
      {
        degradations: [],
        intensity: 0.55,
        shouldApplyEnvironment: true,
      },
    ],
    [
      "reports an explicit fallback lighting degradation when environment IBL is unavailable",
      [
        {
          capabilities: { supportsEnvironmentIbl: false },
          intensity: 0.45,
        },
      ],
      {
        degradations: [
          {
            detail: "Using scene key/fill fallback lighting policy at target environment intensity 0.45",
            feature: "environmentIbl",
            reason: "unsupported-backend",
          },
        ],
        intensity: 0.45,
        shouldApplyEnvironment: false,
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveRendererEnvironmentPolicy(...input), rule).toEqual(expected);
  }
});
