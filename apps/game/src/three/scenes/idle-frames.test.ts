import { describe, expect, it } from "vitest";
import { createIdleFrames } from "./idle-frames";

const harness = () => {
  let clock = 0;
  let busy = false;
  const frames: Array<() => void> = [];
  const listeners = new Map<string, () => void>();
  const idle = createIdleFrames({
    isBusy: () => busy,
    now: () => clock,
    requestFrame: (callback) => frames.push(callback),
    target: {
      addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
    } as never,
  });
  const frame = async (advanceMs = 16) => {
    clock += advanceMs;
    const due = frames.splice(0);
    due.forEach((callback) => callback());
    await Promise.resolve();
    await Promise.resolve();
  };
  return {
    idle,
    frame,
    press: () => listeners.get("pointerdown")?.(),
    setBusy: (value: boolean) => (busy = value),
    advance: (ms: number) => (clock += ms),
    listening: () => listeners.size,
  };
};

describe("idle frames", () => {
  it("runs one job per frame, only after a second without input", async () => {
    const { idle, frame, advance } = harness();
    const ran: number[] = [];
    [1, 2, 3].forEach((job) => idle.run(() => void ran.push(job)));

    await frame();
    expect(ran).toEqual([]);

    advance(1_000);
    await frame();
    expect(ran).toEqual([1]);
    await frame();
    expect(ran).toEqual([1, 2]);
    await frame();
    expect(ran).toEqual([1, 2, 3]);
  });

  it("stops at the first input and resumes once the map is quiet again", async () => {
    const { idle, frame, advance, press } = harness();
    const ran: number[] = [];
    [1, 2, 3].forEach((job) => idle.run(() => void ran.push(job)));
    advance(1_000);
    await frame();
    expect(ran).toEqual([1]);

    press();
    await frame();
    await frame(500);
    expect(ran).toEqual([1]);

    await frame(600);
    expect(ran).toEqual([1, 2]);
  });

  it("runs nothing while a march or a fight replay plays", async () => {
    const { idle, frame, advance, setBusy } = harness();
    const ran: number[] = [];
    idle.run(() => void ran.push(1));
    advance(1_000);
    setBusy(true);
    await frame();
    await frame();
    expect(ran).toEqual([]);

    setBusy(false);
    await frame();
    expect(ran).toEqual([1]);
  });

  it("answers a wait at the next idle frame, and at once when flushed", async () => {
    const { idle, frame, advance } = harness();
    let woke = 0;
    void idle.whenIdle().then(() => (woke += 1));
    void idle.whenIdle().then(() => (woke += 1));
    advance(1_000);
    await frame();
    expect(woke).toBe(1);

    idle.flush();
    await Promise.resolve();
    expect(woke).toBe(2);
  });

  it("drops what is left and stops listening once disposed", async () => {
    const { idle, frame, advance, listening } = harness();
    const ran: number[] = [];
    [1, 2].forEach((job) => idle.run(() => void ran.push(job)));
    idle.dispose();
    advance(1_000);
    await frame();

    expect(ran).toEqual([]);
    expect(listening()).toBe(0);
  });
});
