import { drawPart } from "@/testing/drawn-part";
import { nonEmpty } from "@/testing/non-empty";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import {
  formatExact,
  type PrizePoolName,
  type PrizePoolStanding,
  RACE_POOL_LORDS,
  sharedWords,
} from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it } from "vitest";

import { prizesPage } from "./prizes-screen";

beforeEach(giveTestPageAnInterfaceSurface);

const LORDS = 10n ** 18n;
const NAMES = nonEmpty(Object.keys(RACE_POOL_LORDS) as PrizePoolName[]);

let clear: (() => void) | undefined;
afterEach(() => clear?.());

const draw = (shares: Partial<Record<PrizePoolName, bigint>>) => {
  const look = hudLook("frontier", true);
  const pools = NAMES.map(
    (name): PrizePoolStanding => ({
      name,
      lords: RACE_POOL_LORDS[name],
      share: shares[name] ?? null,
    }),
  );
  const drawn = drawPart(
    look,
    prizesPage(pools, () => {}, { look, width: 390, height: 800 }),
  );
  clear = drawn.clear;
  return (name: PrizePoolName) => drawn.surface.querySelector(`[data-prize-pool="${name}"]`)!;
};

it("opens on the sum of its pools and when it is paid", () => {
  draw({});
  const whole = NAMES.reduce((sum, name) => sum + RACE_POOL_LORDS[name], 0n) / LORDS;
  const said = document.querySelector("[data-prize-whole]")!.textContent;
  expect(said).toBe(`${formatExact(whole)} ${sharedWords.lords}${words.prizes.paid}`);
});

it("names every pool with the LORDS it holds and how to join it", () => {
  const cardOf = draw({});
  for (const name of nonEmpty(NAMES)) {
    const said = cardOf(name).textContent;
    expect(said).toContain(words.prizes.pools[name]);
    expect(said).toContain(formatExact(RACE_POOL_LORDS[name] / LORDS));
    expect(said).toContain(words.prizes.joins[name]);
  }
});

it("says you are in a pool and what it would pay now, and only that pool", () => {
  const cardOf = draw({ glory: 240n * LORDS + LORDS / 2n });
  expect(cardOf("glory").textContent).toContain(`240${words.prizes.ifEndedNow}`);
  expect(cardOf("glory").textContent).not.toContain(words.prizes.joins.glory);
  expect(cardOf("progress").textContent).not.toContain(words.prizes.ifEndedNow);
});
