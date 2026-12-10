import { expect, it } from "vitest";
import { deepScenario, HELD_SITE, siteId } from "@/lab/game/deep-scenario";
import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { setGameScope } from "@bibliothecadao/eternum/game-client";
import { deepSites, sharedWords } from "@bibliothecadao/types";

import { buildDeepAttackHeadline } from "./capture-headline";
import { deepAttackOf, tellsDeepAttack } from "./deep-attack-headlines";

const HELD = deepSites.find(({ key }) => key === HELD_SITE)!;
const START = Date.UTC(2026, 11, 10, 12);
const MINUTE = 60_000;

const fight = (at: number, guard: string, troopsLeft: number) =>
  ({
    timestampMs: at,
    storyPayload: { defender_id: String(siteId(HELD_SITE)), defender: { player: guard, after: troopsLeft } },
  }) as unknown as ProcessedStoryEvent;

const cardsFor = (fights: (viewer: string) => ProcessedStoryEvent[]) => {
  setGameScope(1);
  const { store, player } = deepScenario();
  const lastCard = new Map<string, number>();
  return fights(player)
    .map((battle) => deepAttackOf(store, battle, BigInt(player)))
    .filter((attack) => attack !== null && tellsDeepAttack(lastCard, attack))
    .map((attack) => buildDeepAttackHeadline(attack!).title);
};

it("tells a guard that fell ten minutes after it was attacked, though both cards say Your guard", () => {
  const cards = cardsFor((viewer) => [fight(START, viewer, 3), fight(START + 10 * MINUTE, viewer, 0)]);
  expect(cards).toEqual([
    sharedWords.alerts.cards.guardAttacked.title,
    sharedWords.alerts.pushes.guardFell(HELD.name).title,
  ]);
});

it("tells attacks on the same guard within the merge window once, and again after it", () => {
  const cards = cardsFor((viewer) => [
    fight(START, viewer, 3),
    fight(START + 10 * MINUTE, viewer, 2),
    fight(START + 40 * MINUTE, viewer, 1),
  ]);
  expect(cards).toEqual([sharedWords.alerts.cards.guardAttacked.title, sharedWords.alerts.cards.guardAttacked.title]);
});

it("tells an attack on an ally's guard at the viewer's Aspect site as the Aspect site card", () => {
  const cards = cardsFor(() => [fight(START, "0x222", 3)]);
  expect(cards).toEqual([sharedWords.alerts.cards.aspectSiteAttacked.title]);
});
