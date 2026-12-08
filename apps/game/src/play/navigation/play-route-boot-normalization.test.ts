import { expect, it } from "vitest";

import { normalizePlayBootLocation } from "./play-route-boot-normalization";
import { nonEmpty } from "@/testing/non-empty";

it("normalizePlayBootLocation holds to each of its rules", () => {
  const cases: [string, Parameters<typeof normalizePlayBootLocation>, unknown][] = [
    [
      "rewrites direct player hex routes into canonical map-first boot routes",
      [{ pathname: "/g/0xa1/3/hex", search: "?col=4&row=9" }, { worldmapReady: false }],
      "/g/0xa1/3/map?col=4&row=9&boot=map-first&resumeScene=hex",
    ],
    [
      "rewrites spectator hex routes into map-first boot routes too, keeping the spectate flag",
      [{ pathname: "/g/0xa1/3/hex", search: "?col=4&row=9&spectate=true" }, { worldmapReady: false }],
      "/g/0xa1/3/map?col=4&row=9&spectate=true&boot=map-first&resumeScene=hex",
    ],
    [
      "preserves an explicit renderer trial and its logs through local boot",
      [
        { pathname: "/g/0xb2/9/hex", search: "?col=4&row=9&rendererMode=webgpu-force-webgl&logs=1" },
        { worldmapReady: false },
      ],
      "/g/0xb2/9/map?col=4&row=9&boot=map-first&resumeScene=hex&rendererMode=webgpu-force-webgl&logs=1",
    ],
    [
      "does not rewrite the handoff in progress back to the world map",
      [{ pathname: "/g/0xa1/3/hex", search: "?col=4&row=9&boot=map-first&resumeScene=hex" }, { worldmapReady: true }],
      null,
    ],
    [
      "boots a handoff route loaded afresh from the world map, where it can complete",
      [{ pathname: "/g/0xa1/3/hex", search: "?col=4&row=9&boot=map-first&resumeScene=hex" }, { worldmapReady: false }],
      "/g/0xa1/3/map?col=4&row=9&boot=map-first&resumeScene=hex",
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(normalizePlayBootLocation(...input), rule).toEqual(expected);
  }
});
