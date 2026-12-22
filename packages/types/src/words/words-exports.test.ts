import { expect, it } from "vitest";
import * as wordsModule from "./index";

it("offers every phrase through sharedWords alone, the one table a language translates", () => {
  const values = Object.entries(wordsModule)
    .filter(([, value]) => typeof value !== "function")
    .map(([name]) => name)
    .sort();
  expect(values).toEqual([
    "BANNED_WORDS",
    "BEASTS",
    "BEAST_ROWS",
    "CONTRACT_REASON_WORDS",
    "DATE_LOCALE",
    "DEEPLESS_FOURTH_LAYER_BEASTS",
    "DEEP_BEASTS",
    "DEEP_SHADOW",
    "FRONTIER_BUILDING_TYPES",
    "GAME_MODES",
    "LANGUAGE",
    "LAYER_PLACES",
    "NUMBER_LOCALE",
    "PLAIN_WORDS",
    "REALM_LEVELS",
    "STRAGGLERS",
    "SURFACE_DARK_BEASTS",
    "VEIL_BOSSES",
    "VOICE_RULES",
    "sharedWords",
  ]);
});
