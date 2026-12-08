import { expect, it } from "vitest";

import { resolveWorldmapChunkHysteresis } from "./worldmap-chunk-hysteresis-policy";

const stay = { shouldStayInCurrentChunk: true, shouldSwitchToTargetChunk: false, targetChunkKey: null };
const switchTo = (targetChunkKey: string) => ({
  shouldStayInCurrentChunk: false,
  shouldSwitchToTargetChunk: true,
  targetChunkKey,
});

it("keeps the chunk while the focus stays inside its hold band, past the next chunk's edge too, and switches to the focus's chunk one hex beyond it", () => {
  for (const [focusCol, focusRow, decision] of [
    [12, 12, stay],
    [25, 12, stay],
    [26, 12, stay],
    [27, 12, switchTo("0,24")],
    [50, 50, switchTo("48,48")],
  ] as const) {
    expect(
      resolveWorldmapChunkHysteresis({
        focusCol,
        focusRow,
        currentChunkStartRow: 0,
        currentChunkStartCol: 0,
        chunkSize: 24,
        renderSize: { width: 60, height: 60 },
        holdBandFraction: 0.25,
      }),
      `${focusCol},${focusRow}`,
    ).toEqual(decision);
  }
});
