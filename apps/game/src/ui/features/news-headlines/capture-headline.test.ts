import { expect, it } from "vitest";
import { CAPTURE_AFTERMATH } from "@bibliothecadao/eternum";
import {
  sharedWords,
  aspectName,
  catalogAspectId,
  DEEP_BEASTS,
  deepSites,
  NEUTRAL_OWNER_NAME,
} from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import {
  buildCaptureHeadline,
  buildDeepAttackHeadline,
  buildDeepCaptureHeadline,
  type DeepAttackKind,
} from "./capture-headline";

const TOOK = words.headline.took("Stolsli");
const AFTERMATH = `. ${CAPTURE_AFTERMATH}.`;
const CAPTOR = 0xc1n;
const HOLDER = 0xa1n;
const capture = (previousOwner: bigint, viewer: bigint | null) =>
  buildCaptureHeadline({
    structureId: 5,
    isHyperstructure: false,
    structureName: "Stolsli",
    previousOwner,
    newOwner: CAPTOR,
    site: { x: 3, y: 4 },
    viewer,
    at: 1_000,
  });

it("tells the captor what they took from whom, and that its armies and deliveries came with it", () => {
  expect(capture(HOLDER, CAPTOR)).toMatchObject({
    type: "realm-fall",
    title: words.headline.realmCaptured,
    description: [{ player: CAPTOR }, TOOK, { player: HOLDER }, AFTERMATH],
    location: { x: 3, y: 4, entityId: 5 },
  });
});

it("tells the player who lost it that it was taken from them, and what went with it", () => {
  expect(capture(HOLDER, HOLDER)).toMatchObject({
    title: words.headline.realmLost,
    description: [{ player: CAPTOR }, TOOK, words.headline.you, AFTERMATH],
  });
});

it("tells a bystander the fall, and nothing went with a structure no player held", () => {
  expect(capture(HOLDER, null).title).toBe(words.headline.realmFalls);
  expect(capture(0n, CAPTOR).description).toEqual([{ player: CAPTOR }, TOOK, NEUTRAL_OWNER_NAME]);
});

const SITE = deepSites.find(({ key }) => key === "altar")!.name;
const BEAST = DEEP_BEASTS.altar.name;
const deepCapture = (holderAspect: number | undefined, viewerAspects: number[]) =>
  buildDeepCaptureHeadline({
    structureId: 7,
    site: { name: SITE, icon: "flame", beast: BEAST, at: { x: 1, y: 2 } },
    newOwner: CAPTOR,
    takerAspect: 2,
    holderAspect,
    viewerAspects: new Set(viewerAspects),
    at: 9,
  });
const told = (headline: ReturnType<typeof deepCapture>) =>
  headline.type === "deep-capture" ? [headline.look, headline.title, headline.description] : null;

it("tells a Deep site taken from its beast, naming the beast it slew, in the gold of a capture", () => {
  expect(told(deepCapture(undefined, [2]))).toEqual([
    { icon: "flame", eyebrow: words.deepCapture.eyebrow(aspectName(2)), aspect: catalogAspectId(2) },
    words.deepCapture.taken(SITE),
    [{ player: CAPTOR }, words.deepCapture.sentence(sharedWords.deepCaptureLines.slew(aspectName(2), BEAST, SITE))],
  ]);
});

it("tells a Deep site seized from another Aspect: lost in red to that Aspect, seized in gold to everyone else", () => {
  const seized = [
    { player: CAPTOR },
    words.deepCapture.sentence(sharedWords.deepCaptureLines.seized(aspectName(2), SITE, aspectName(3))),
  ];
  expect(told(deepCapture(3, [3]))).toEqual([
    { icon: "flame", eyebrow: words.deepCapture.siteLost, tone: "bad", aspect: catalogAspectId(2) },
    words.deepCapture.lost(SITE),
    seized,
  ]);
  expect(told(deepCapture(3, [1]))).toEqual([
    { icon: "flame", eyebrow: words.deepCapture.eyebrow(aspectName(2)), aspect: catalogAspectId(2) },
    words.deepCapture.seized(SITE),
    seized,
  ]);
});

it("tells an attack on a Deep site of yours in red under your Aspect's mark: your guard, your guard fallen, or your Aspect's site", () => {
  const attack = (target: DeepAttackKind) =>
    buildDeepAttackHeadline({
      structureId: 9,
      site: { name: "Bane Altar", icon: "deep-crystal", at: { x: 4, y: 7 } },
      target,
      aspect: 3,
      at: 1_000,
    });
  const cards = sharedWords.alerts.cards;
  const read = (target: Parameters<typeof attack>[0]) => {
    const headline = attack(target);
    return [headline.look.eyebrow, headline.title, headline.description, headline.look.tone, headline.look.aspect];
  };
  expect(read("guard-attacked")).toEqual([
    cards.guardAttacked.kicker,
    cards.guardAttacked.title,
    [cards.guardAttackedLine("Bane Altar", 1)],
    "bad",
    catalogAspectId(3),
  ]);
  const fell = sharedWords.alerts.pushes.guardFell("Bane Altar");
  expect(read("guard-fell")).toEqual([cards.guardFell.kicker, fell.title, [fell.line], "bad", catalogAspectId(3)]);
  expect(read("aspect-site-attacked")).toEqual([
    cards.aspectSiteAttacked.kicker,
    cards.aspectSiteAttacked.title,
    [cards.aspectSiteAttackedLine("Bane Altar")],
    "bad",
    catalogAspectId(3),
  ]);
  expect(attack("aspect-site-attacked").location).toEqual({ x: 4, y: 7, entityId: 9 });
});
