import { PerspectiveCamera, Vector3 } from "three";
import { expect, it, vi } from "vitest";

import { pathDuration } from "./camera-path";
import { StudioStage } from "./stage";
import { STUDIO_TAKES } from "./takes";

const FRAME = 1 / 60;

function stageOnBareLand(onCue: (name: string, args: Record<string, unknown>) => void) {
  const stage = new StudioStage(onCue);
  const terrain = {
    sampleSurface: () => ({ height: 0 }),
    sampleHeight: () => 0,
    present: vi.fn(),
    refreshPropOccupancy: vi.fn(),
    cancelShroudReveals: vi.fn(),
    queueShroudReveal: vi.fn(),
    whenShroudRevealed: vi.fn(),
  };
  Object.assign(stage, {
    context: { camera: new PerspectiveCamera(), controls: { target: new Vector3(), enabled: true }, terrain },
  });
  vi.spyOn(stage, "castReady").mockResolvedValue(undefined);
  return stage;
}

it.each(Object.entries(STUDIO_TAKES))("the %s take opens and plays every cue in order", async (_, take) => {
  const played: string[] = [];
  const stage = stageOnBareLand((trigger, args) => {
    played.push(trigger);
    if (trigger !== "strike") stage.trigger(trigger as never, args);
  });
  const path = take.path(stage.places());
  let ended = false;
  void stage.play(path).then(() => (ended = true));
  for (let frame = 0; frame < 60 * (pathDuration(path) + 1) && !ended; frame += 1) {
    stage.update(FRAME);
    await Promise.resolve();
  }
  expect(ended).toBe(true);
  expect(played).toEqual((path.cues ?? []).toSorted((a, b) => a.at - b.at).map((cue) => cue.trigger));
});
