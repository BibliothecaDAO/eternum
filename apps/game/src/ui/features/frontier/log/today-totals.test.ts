import { ResourcesIds, StructureType, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { totalToday } from "./today-totals";

const whole = (amount: number) => String(BigInt(amount) * RESOURCE_PRECISION_BIGINT);
const story = (name: string, payload: Record<string, unknown>, owner = "0x111", timestampMs = 5_000) => ({
  story: name,
  storyPayload: payload,
  owner,
  timestampMs,
});

describe("the player's day in totals", () => {
  it("adds up the player's own reveals, clears and what the day's quest paid", () => {
    const stories = [
      story("ExplorationReward", { resource_type: ResourcesIds.Essence, amount: whole(150) }),
      story("ExplorationReward", { resource_type: ResourcesIds.Labor, amount: whole(149) }),
      story("SitePayout", {
        category: 7,
        reward: { Some: { resource_type: ResourcesIds.Labor, amount: whole(550) } },
      }),
      story("SitePayout", { category: 11, reward: null }),
      story("SitePayout", {
        category: StructureType.Beasts,
        reward: { resource_type: ResourcesIds.Labor, amount: whole(137) },
      }),
      story("SitePayout", {
        category: StructureType.Beasts,
        reward: { resource_type: ResourcesIds.Labor, amount: whole(80) },
      }),
      story("SitePayout", {
        category: 10,
        reward: { Some: { resource_type: ResourcesIds.Lords, amount: whole(200) } },
      }),
      // Another player's reveal, and one of yesterday's, count for nothing today.
      story("ExplorationReward", { resource_type: ResourcesIds.Essence, amount: whole(900) }, "0x222"),
      story("ExplorationReward", { resource_type: ResourcesIds.Essence, amount: whole(900) }, "0x111", 500),
    ];
    const questPaid = { essence: 3_000n * RESOURCE_PRECISION_BIGINT, labor: 1_460n * RESOURCE_PRECISION_BIGINT };
    expect(totalToday(stories, "0x0111", { startMs: 1_000, endMs: 9_000 }, questPaid)).toEqual({
      reveals: 2,
      cleared: 5,
      essence: 3_150,
      labor: 2_376,
    });
  });
});
