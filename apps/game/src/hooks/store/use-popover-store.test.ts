import { configManager, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { beforeEach, describe, expect, it } from "vitest";

import { useEventFeedStore } from "@/ui/features/event-feed/event-feed-store";
import { frontierDay } from "@/ui/features/frontier/deploy/deploy-fixture";
import { refusalBefore } from "@/utils/can-issue-orders";
import { usePopoverStore } from "./use-popover-store";

const PLAY_OPENS_AT = 100;
const clock = { now: 0 };

const openProductionFromAnEntrance = () =>
  usePopoverStore.getState().openSurface({ id: "production", content: null, anchor: "right-edge" });

const told = () => useEventFeedStore.getState().notices.map((notice) => notice.title);

beforeEach(() => {
  configManager.setActiveGame(1);
  configManager.setStore(frontierDay().store);
  setBlockTimestampSource(() => clock.now);
  clock.now = PLAY_OPENS_AT - 240;
  useEventFeedStore.setState({ notices: [] });
  usePopoverStore.getState().close();
});

describe("an order surface", () => {
  it("does not open before play opens, whichever entrance asks, and the player is told when it does", () => {
    const startsIn = refusalBefore(PLAY_OPENS_AT, clock.now);
    openProductionFromAnEntrance();
    expect(usePopoverStore.getState().openId).toBeNull();
    expect(told()).toEqual([startsIn]);
    useEventFeedStore.getState().dismiss();
    usePopoverStore.getState().openSurface({ id: "quick-attack", content: null });
    expect(usePopoverStore.getState().openId).toBeNull();
    expect(told()).toEqual([startsIn]);
  });

  it("opens once play opens", () => {
    clock.now = PLAY_OPENS_AT;
    openProductionFromAnEntrance();
    expect(usePopoverStore.getState().openId).toBe("production");
    expect(told()).toEqual([]);
  });
});

it("leaves a surface that gives no order, the leaderboard, open before play opens", () => {
  usePopoverStore.getState().openSurface({ id: "leaderboard", content: null });
  expect(usePopoverStore.getState().openId).toBe("leaderboard");
  expect(told()).toEqual([]);
});
