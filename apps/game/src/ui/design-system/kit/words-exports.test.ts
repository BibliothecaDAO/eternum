import { expect, it } from "vitest";
import * as kit from "./words";

it("offers every phrase through words alone, the one table a language translates", () => {
  expect(Object.keys(kit).sort()).toEqual([
    "DESKTOP_APP_PLACES",
    "countdownParts",
    "deviceTimeZone",
    "getArmyFoodRequirementLabel",
    "rankedText",
    "tierNumeral",
    "words",
  ]);
});
