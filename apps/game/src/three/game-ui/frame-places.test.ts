import { expect, it, vi } from "vitest";

import { column } from "@/three/ui/ui-node";

import { type FramePart, framePlaces } from "./frame-places";

const partOf = (): FramePart => ({ build: () => column([]) });

it("shows the part that stood last in a place, and the one before it once that one leaves", () => {
  const [first, second] = [partOf(), partOf()];
  const leaveFirst = framePlaces.stand("page", first);
  const leaveSecond = framePlaces.stand("page", second);
  expect(framePlaces.partIn("page")).toBe(second);
  leaveSecond();
  expect(framePlaces.partIn("page")).toBe(first);
  leaveFirst();
  expect(framePlaces.partIn("page")).toBeNull();
});

it("keeps the newer part when the one it replaced leaves late", () => {
  const [first, second] = [partOf(), partOf()];
  const leaveFirst = framePlaces.stand("notice", first);
  const leaveSecond = framePlaces.stand("notice", second);
  leaveFirst();
  expect(framePlaces.partIn("notice")).toBe(second);
  leaveSecond();
});

it("tells its follower once of the parts that change together, until it stops following", async () => {
  const changed = vi.fn();
  const stop = framePlaces.follow(changed);
  const leave = framePlaces.stand("sheet", partOf());
  leave();
  const leaveNext = framePlaces.stand("sheet", partOf());
  await Promise.resolve();
  expect(changed).toHaveBeenCalledTimes(1);
  stop();
  leaveNext();
  await Promise.resolve();
  expect(changed).toHaveBeenCalledTimes(1);
});
