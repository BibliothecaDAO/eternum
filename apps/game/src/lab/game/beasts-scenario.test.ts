import { readFrontierBeast, readStandingFrontierBeast } from "@bibliothecadao/eternum";
import { BEASTS } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import { chainOf } from "@/testing/frontier/facts";
import { beastsScenario } from "./beasts-scenario";

it.each([
  { entity: 961, beast: BEASTS.cyclops, stands: true },
  { entity: 962, beast: BEASTS.wraith, stands: true },
  { entity: 963, beast: BEASTS.cyclops, stands: false },
  { entity: 964, beast: BEASTS.wraith, stands: false },
])("names lab beast $entity from its guard, standing or cleared", ({ entity, beast, stands }) => {
  const chain = chainOf(beastsScenario());
  expect(readFrontierBeast(chain, 1, entity)?.name).toBe(beast.name);
  expect(readStandingFrontierBeast(chain, 1, entity)?.name).toBe(stands ? beast.name : undefined);
});
