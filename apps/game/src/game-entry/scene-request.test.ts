import { afterEach, expect, it, vi } from "vitest";

import { getGameEntryTimelineSnapshot } from "@/ui/layouts/game-entry-timeline";
import { markSceneRequested } from "./scene-request";

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, "__eternumGameEntryTimeline");
});

it.each([
  { opened: "/", marked: ["entry-requested"] },
  { opened: "/g/0x1ab9/1", marked: ["entry-requested"] },
  { opened: "/g/0x1ab9/1/map?col=3", marked: [] },
])("marks the scene asked for as the entry's start, unless the page itself opened in one: $opened", (page) => {
  vi.stubGlobal(
    "performance",
    Object.assign(Object.create(performance), {
      now: () => 2_000,
      mark: () => undefined,
      getEntriesByType: () => [{ name: `https://play.realms.party${page.opened}` }],
    }),
  );

  markSceneRequested();

  expect(getGameEntryTimelineSnapshot().milestones.map(({ name }) => name)).toEqual(page.marked);
});
