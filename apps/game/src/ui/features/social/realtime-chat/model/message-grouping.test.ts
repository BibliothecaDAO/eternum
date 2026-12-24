// @vitest-environment node
import { formatDate } from "@bibliothecadao/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computeDateSeparators, startsRun } from "./message-grouping";
import { words } from "@/ui/design-system/kit/words";

const at = (createdAt: string) => ({ id: createdAt, createdAt });
const dayLine = (iso: string) => formatDate(Date.parse(`${iso}T12:00:00`) / 1000);

describe("computeDateSeparators", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-18T12:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("puts a day line above the oldest message and above each later day's first", () => {
    const separators = computeDateSeparators([
      at("2026-09-27T23:24:00"),
      at("2026-09-28T02:12:00"),
      at("2026-09-28T09:30:00"),
      at("2026-10-12T22:02:00"),
    ]);
    expect([...separators]).toEqual([
      [0, dayLine("2026-09-27")],
      [1, dayLine("2026-09-28")],
      [3, dayLine("2026-10-12")],
    ]);
  });

  it("puts one line above a single day's messages, at the start", () => {
    const separators = computeDateSeparators([at("2026-10-01T10:00:00"), at("2026-10-01T23:59:00")]);
    expect([...separators]).toEqual([[0, dayLine("2026-10-01")]]);
  });

  it("splits days at the device's own midnight, as the times beside them are read", () => {
    const separators = computeDateSeparators([at("2026-10-01T23:59:00"), at("2026-10-02T00:01:00")]);
    expect([...separators.keys()]).toEqual([0, 1]);
  });

  it("names yesterday and today", () => {
    const separators = computeDateSeparators([at("2026-10-17T08:00:00"), at("2026-10-18T08:00:00")]);
    expect([...separators]).toEqual([
      [0, words.yesterday],
      [1, words.todayWord],
    ]);
  });

  it("has no line for no messages", () => {
    expect(computeDateSeparators([]).size).toBe(0);
  });
});

describe("startsRun", () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 9, 28, 12, minute)).toISOString();
  const by = (senderId: string, minute: number, replies = false) => ({ senderId, createdAt: at(minute), replies });

  it("starts a run at the first message, a new sender, a five-minute gap, a new day and a reply", () => {
    expect(startsRun(undefined, by("a", 0))).toBe(true);
    expect(startsRun(by("a", 0), by("b", 1))).toBe(true);
    expect(startsRun(by("a", 0), by("a", 6))).toBe(true);
    expect(
      startsRun(
        { senderId: "a", createdAt: new Date(2026, 9, 28, 23, 59) },
        { senderId: "a", createdAt: new Date(2026, 9, 29, 0, 1), replies: false },
      ),
    ).toBe(true);
    expect(startsRun(by("a", 0), by("a", 1, true))).toBe(true);
  });

  it("keeps a sender's next message within five minutes in their run", () => {
    expect(startsRun(by("a", 0), by("a", 4))).toBe(false);
  });
});
