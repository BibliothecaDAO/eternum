import { readFrontierBeast, readStandingFrontierBeast } from "@bibliothecadao/eternum";
import { BEASTS } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import { chainOf } from "@/testing/frontier/facts";
import { beastsScenario, LAB_BEASTS } from "./beasts-scenario";

it.each(LAB_BEASTS)("names lab beast $entity from its guard, standing or cleared", ({ entity, guard, cleared }) => {
  const chain = chainOf(beastsScenario());
  const { name } = guard === "Archer" ? BEASTS.wraith : BEASTS.cyclops;
  expect(readFrontierBeast(chain, 1, entity)?.name).toBe(name);
  expect(readStandingFrontierBeast(chain, 1, entity)?.name).toBe(cleared ? undefined : name);
});
