import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { readOnTicks } from "./tick-readers";

const tickTo = (seconds: number) =>
  useBlockTimestampStore.setState(
    {
      currentBlockTimestamp: seconds,
      currentDefaultTick: seconds,
      currentArmiesTick: 1,
      armiesTickTimeRemaining: 1,
      tick: () => {},
    },
    true,
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "clearTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

let clock = 0;

const readingFor = (ms: number, name: string, read: string[]) => () => {
  read.push(name);
  clock += ms;
};

it("lets quick readers read at the tick and slow ones take turns, a frame each", () => {
  const time = vi.spyOn(performance, "now").mockImplementation(() => clock);
  const read: string[] = [];
  const stops = [
    readOnTicks(readingFor(1, "quick", read)),
    readOnTicks(readingFor(9, "stores", read)),
    readOnTicks(readingFor(9, "research", read)),
    readOnTicks(readingFor(9, "gone", read)),
  ];

  tickTo(100);
  expect(read).toEqual(["quick", "stores"]);
  stops[3]!();
  vi.advanceTimersToNextFrame();
  expect(read).toEqual(["quick", "stores", "research"]);
  vi.advanceTimersByTime(200);
  expect(read).toEqual(["quick", "stores", "research"]);

  stops.forEach((stop) => stop());
  tickTo(101);
  expect(read).toHaveLength(3);
  time.mockRestore();
});
