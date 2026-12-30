import { cameraLayer } from "@bibliothecadao/eternum";
import { describe, expect, it } from "vitest";
import { FRONTIER_STINGERS, type FrontierMoment, frontierSlot, stingersBetween } from "./frontier-slot";

const moment = (overrides: Partial<FrontierMoment> = {}): FrontierMoment => ({
  onMap: false,
  layer: 0,
  day: 3,
  shareLeft: 0.9,
  lastHour: false,
  baneActive: false,
  questDone: false,
  questProgress: 1,
  phase: "day",
  seasonOver: false,
  ...overrides,
});

describe("Frontier's music slot", () => {
  it("follows the day on the realm board: morning, day, evening", () => {
    expect(frontierSlot(moment({ shareLeft: 0.9 }))).toBe("frontier.realm.morning");
    expect(frontierSlot(moment({ shareLeft: 0.5 }))).toBe("frontier.realm.day");
    expect(frontierSlot(moment({ shareLeft: 0.2 }))).toBe("frontier.realm.evening");
  });

  it("puts the last hour before a bane, and a bane before the time of day", () => {
    expect(frontierSlot(moment({ baneActive: true, lastHour: true }))).toBe("frontier.realm.last-hour");
    expect(frontierSlot(moment({ baneActive: true }))).toBe("frontier.realm.bane");
  });

  it("plays the layer the camera is on", () => {
    expect(frontierSlot(moment({ onMap: true, layer: 0 }))).toBe("frontier.surface");
    expect(frontierSlot(moment({ onMap: true, layer: 1 }))).toBe("frontier.veil");
    expect(frontierSlot(moment({ onMap: true, layer: 2 }))).toBe("frontier.hollow");
    expect(frontierSlot(moment({ onMap: true, layer: 3 }))).toBe("frontier.deep");
  });

  it("keeps the surface soundtrack when a shared position is below the map", () => {
    const rules = { spacing: 10 };
    for (const row of [-1, -4 * rules.spacing]) {
      const layer = cameraLayer(rules, null, 7, { col: 5, row, alt: false });
      expect(frontierSlot(moment({ onMap: true, layer }))).toBe("frontier.surface");
    }
  });

  it("plays the layer below the Surface while the player looks below it from a spire", () => {
    expect(frontierSlot(moment({ onMap: true, layer: null, lastHour: true }))).toBe("frontier.veil");
  });

  it("turns tense on the Surface only in the last hour", () => {
    expect(frontierSlot(moment({ onMap: true, layer: 0, lastHour: true }))).toBe("frontier.surface.last-hour");
    expect(frontierSlot(moment({ onMap: true, layer: 3, lastHour: true }))).toBe("frontier.deep");
  });

  it("plays the rollover from the summary until dawn, wherever the player was", () => {
    expect(frontierSlot(moment({ onMap: true, phase: "summary" }))).toBe("frontier.rollover");
    expect(frontierSlot(moment({ phase: "black" }))).toBe("frontier.rollover");
    expect(frontierSlot(moment({ phase: "dawn", shareLeft: 1 }))).toBe("frontier.realm.morning");
  });
});

describe("Frontier's stingers", () => {
  it("answer a quest finished, the last hour and a new day", () => {
    expect(stingersBetween(moment(), moment({ questDone: true }))).toEqual([FRONTIER_STINGERS.questDone]);
    expect(stingersBetween(moment(), moment({ lastHour: true }))).toEqual([FRONTIER_STINGERS.lastHour]);
    expect(stingersBetween(moment({ phase: "black" }), moment({ phase: "dawn" }))).toEqual([FRONTIER_STINGERS.newDay]);
  });

  it("tick the quest forward and tell the day's turn from its veil to its dawn", () => {
    expect(stingersBetween(moment(), moment({ questProgress: 2 }))).toEqual([FRONTIER_STINGERS.questProgress]);
    expect(stingersBetween(moment(), moment({ phase: "veil" }))).toEqual([FRONTIER_STINGERS.dayEnds]);
    expect(stingersBetween(moment({ phase: "veil" }), moment({ phase: "summary" }))).toEqual([
      FRONTIER_STINGERS.daySummary,
    ]);
    expect(stingersBetween(moment({ phase: "black" }), moment({ phase: "dawn", baneActive: true }))).toEqual([
      FRONTIER_STINGERS.baneDay,
    ]);
  });

  it("close the season with the gong when it ends during play, wherever the player is", () => {
    expect(stingersBetween(moment({ onMap: true }), moment({ onMap: true, seasonOver: true }))).toEqual([
      FRONTIER_STINGERS.seasonEnds,
    ]);
    expect(stingersBetween(moment({ seasonOver: true }), moment({ seasonOver: true }))).toEqual([]);
  });

  it("stay silent for what was already true when the facts first arrive", () => {
    expect(stingersBetween(moment({ questDone: null }), moment({ questDone: true }))).toEqual([]);
    expect(stingersBetween(moment({ day: undefined }), moment({ lastHour: true }))).toEqual([]);
  });
});
