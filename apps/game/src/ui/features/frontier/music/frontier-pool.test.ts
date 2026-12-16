import { describe, expect, it } from "vitest";
import { FRONTIER_POOLS } from "@/audio/config/playlists";
import type { DayHour } from "../hud/day-clock";
import { FRONTIER_STINGERS, type FrontierMoment, frontierPool, layerSound, stingersBetween } from "./frontier-pool";
import { AREA_MOMENTS, frontierMoment as moment } from "./frontier-moment.test-fixture";

const HOURS: Record<string, DayHour | null> = { "first hour": "first", "mid-day": null, "last hour": "last" };

const poolsByHour = (also: Partial<FrontierMoment> = {}) =>
  Object.fromEntries(
    Object.entries(HOURS).map(([label, hour]) => [
      label,
      Object.fromEntries(
        Object.entries(AREA_MOMENTS).map(([area, at]) => [area, frontierPool({ ...at, ...also, hour })]),
      ),
    ]),
  );

describe("Frontier's music pools", () => {
  it("play the area's pool all day, and the hour's pool in the first and last hours", () => {
    expect(poolsByHour()).toEqual({
      "first hour": {
        realm: "frontier.first-hour",
        surface: "frontier.first-hour",
        veil: "frontier.first-hour",
        hollow: "frontier.first-hour",
        deep: "frontier.deep",
      },
      "mid-day": {
        realm: "frontier.realm-surface",
        surface: "frontier.realm-surface",
        veil: "frontier.veil-hollow",
        hollow: "frontier.veil-hollow",
        deep: "frontier.deep",
      },
      "last hour": {
        realm: "frontier.last-hour",
        surface: "frontier.last-hour",
        veil: "frontier.last-hour",
        hollow: "frontier.last-hour",
        deep: "frontier.last-hour-deep",
      },
    });
  });

  it.each(["music.no_time", "music.signal"])("reach %s only in the Deep's last hour", (deepTrack) => {
    const listingIt = Object.entries(FRONTIER_POOLS)
      .filter(([, playlist]) => new Set<string>(playlist.tracks).has(deepTrack))
      .map(([key]) => key);
    const reaching = Object.entries(poolsByHour()).flatMap(([label, pools]) =>
      Object.entries(pools)
        .filter(([, pool]) => listingIt.includes(pool))
        .map(([area]) => `${area} ${label}`),
    );
    expect(reaching).toEqual(["deep last hour"]);
  });

  it("open the last hour with Sunrise I'll Never See", () => {
    expect(FRONTIER_POOLS["frontier.last-hour"].tracks[0]).toBe("music.sunrise_ill_never_see");
  });

  it("play the layer below the Surface while the player looks below it from a spire", () => {
    expect(frontierPool(moment({ onMap: true, layer: null }))).toBe("frontier.veil-hollow");
  });

  it("do not change for a bane, whatever the area and hour", () => {
    expect(poolsByHour({ baneActive: true })).toEqual(poolsByHour());
  });
});

describe("Frontier's stingers", () => {
  it("answer a quest finished, a bane broken, the last hour and a new day", () => {
    expect(stingersBetween(moment(), moment({ questDone: true }))).toEqual([FRONTIER_STINGERS.questDone]);
    expect(stingersBetween(moment({ baneActive: true }), moment())).toEqual(["bane.broken"]);
    expect(stingersBetween(moment(), moment({ hour: "last" }))).toEqual([FRONTIER_STINGERS.lastHour]);
    expect(stingersBetween(moment({ phase: "black" }), moment({ phase: "dawn" }))).toEqual([FRONTIER_STINGERS.newDay]);
  });

  it("tick the quest forward and tell the day's turn from its veil to its dawn", () => {
    expect(stingersBetween(moment(), moment({ questProgress: 2 }))).toEqual([FRONTIER_STINGERS.questProgress]);
    expect(stingersBetween(moment(), moment({ phase: "veil" }))).toEqual([]);
    expect(stingersBetween(moment({ phase: "veil" }), moment({ phase: "summary" }))).toEqual([
      FRONTIER_STINGERS.daySummary,
    ]);
    expect(stingersBetween(moment({ phase: "black" }), moment({ phase: "dawn", baneActive: true }))).toEqual([
      FRONTIER_STINGERS.baneDay,
    ]);
  });

  it("leaves the season ending to the timed cue alone", () => {
    expect(stingersBetween(moment(), moment({ sound: "seasonOver" }))).toEqual([]);
  });

  it("stay silent for what was already true when the facts first arrive", () => {
    expect(stingersBetween(moment({ questDone: null }), moment({ questDone: true }))).toEqual([]);
    expect(stingersBetween(moment({ day: undefined }), moment({ hour: "last" }))).toEqual([]);
  });

  it("do not take a bane ended by the new day for a bane broken", () => {
    expect(stingersBetween(moment({ baneActive: true }), moment({ day: 4 }))).toEqual([]);
  });
});

it("sounds only a change of rank, for every board and map pair", () => {
  const areas = Object.values(AREA_MOMENTS);
  const table = areas.map((before) => areas.map((after) => layerSound(before, after)));
  const down = "map.layer.down",
    up = "map.layer.up";
  expect(table).toEqual([
    [null, null, down, down, down],
    [null, null, down, down, down],
    [up, up, null, down, down],
    [up, up, up, null, down],
    [up, up, up, up, null],
  ]);
});
