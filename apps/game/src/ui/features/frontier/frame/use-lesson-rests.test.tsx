import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useLessonRests } from "./use-lesson-rests";

let host: HTMLDivElement;
let root: Root;
const Lesson = ({ busy, nothing }: { busy: boolean; nothing: boolean }) => (
  <span>{useLessonRests(busy, nothing) ? "away" : "shown"}</span>
);
const show = (busy: boolean, nothing: boolean) => act(() => root.render(<Lesson busy={busy} nothing={nothing} />));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

it("stands from the start, through an army's pick, and steps aside for a fight", () => {
  show(false, true);
  expect(host.textContent).toBe("shown");
  show(false, false);
  expect(host.textContent).toBe("shown");
  show(true, false);
  expect(host.textContent).toBe("away");
});

it("comes back only once nothing is picked and no fight runs for two seconds", () => {
  show(true, false);
  show(false, false);
  wait(10_000);
  expect(host.textContent).toBe("away");
  show(false, true);
  wait(1_900);
  show(true, true);
  show(false, true);
  wait(1_900);
  expect(host.textContent).toBe("away");
  wait(100);
  expect(host.textContent).toBe("shown");
});
