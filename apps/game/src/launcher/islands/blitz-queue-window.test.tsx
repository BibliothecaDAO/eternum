import { BLITZ_SEATS } from "@bibliothecadao/eternum";
import { afterEach, expect, it, vi } from "vitest";

import type { BlitzQueue } from "@/shell/blitz-queue/blitz-queue";
import { leaveLauncherPages } from "@/testing/launcher-page";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { BlitzQueueWindow } from "./blitz-queue-window";

const JOINED = "2027-01-01T19:01:00.000Z";
const QUEUE: BlitzQueue = { window: { open: true, opensAt: null, closesAt: null }, place: null, match: null };

afterEach(async () => {
  await leaveLauncherPages();
  vi.restoreAllMocks();
});

const openQueue = async (queue: Partial<BlitzQueue>) => {
  const leave = vi.fn();
  return {
    leave,
    window: await openWindowInTestPage(<BlitzQueueWindow queue={{ ...QUEUE, ...queue }} leave={leave} />),
  };
};

it("tells how many players were found and lets the player stop looking", async () => {
  const { leave, window } = await openQueue({ place: { joinedAt: JOINED, found: 3, noMatch: false } });
  expect(window.title()).toBe(words.blitzQueue.finding(3, BLITZ_SEATS));
  await window.press(words.blitzQueue.leave);
  expect(leave).toHaveBeenCalledOnce();
});

it("shows a found match before the player's place in the queue", async () => {
  const { window } = await openQueue({
    place: { joinedAt: JOINED, found: 3, noMatch: false },
    match: { chainId: "0x1", gameId: null, startsAt: JOINED },
  });
  expect(window.title()).toBe(words.blitzQueue.matchFound);
});

it("offers no Close on a found match, which only the match's start ends", async () => {
  const { window } = await openQueue({ match: { chainId: "0x1", gameId: null, startsAt: JOINED } });
  expect(window.text()).toContain(words.blitzQueue.startsWhenAllIn);
  expect(window.button(words.close)).toBeUndefined();
});

it("opens no window when the player is not looking", async () => {
  const { window } = await openQueue({});
  expect(window.dialog()).toBeNull();
});
