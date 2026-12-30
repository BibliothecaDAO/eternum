import { expect, it } from "vitest";
import { standingMilestones, useHeadlineFeedStore } from "./headline-feed-store";
it("keeps a milestone standing for a minute, once however often it is published", () => {
  const headline = {
    id: "capture:1",
    type: "realm-fall" as const,
    icon: "realm-fall" as const,
    title: "Captured",
    description: ["Realm captured"],
    timestamp: 61000,
  };
  useHeadlineFeedStore.setState({ headlines: [] });
  useHeadlineFeedStore.getState().publish(headline);
  useHeadlineFeedStore.getState().publish(headline);
  expect(useHeadlineFeedStore.getState().headlines).toHaveLength(1);
  const later = { ...headline, id: "capture:2", timestamp: 62000 };
  expect(standingMilestones([headline, later], 120999)).toEqual([later, headline]);
  expect(standingMilestones([headline, later], 121000)).toEqual([later]);
});
