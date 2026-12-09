import { ResourcesIds } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { words } from "./words";

it("names a relic's chip by its resource name, without the word the chip's shape already says", () => {
  expect(words.relicShortName(ResourcesIds.DamageRelic1)).toBe("Damage I");
  expect(words.relicShortName(ResourcesIds.DamageReductionRelic2)).toBe("Damage Reduction II");
});
