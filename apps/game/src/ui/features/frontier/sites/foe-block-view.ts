import { useEffect, useLayoutEffect, useRef } from "react";

import { useFoeBlockStore } from "@/three/map-plates/foe-block";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { image, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { STAMINA_SEGMENT } from "@/tokens";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { useIsSheetOpen } from "@/ui/design-system/kit/open-frames";
import { words } from "@/ui/design-system/kit/words";
import { formatExact, formatShort } from "@bibliothecadao/types";

import { useFrameForm, useFrameLook } from "../frame/use-frame";
import { useEnterConfirms } from "../hud/enter-confirms";
import { spokenFightSide } from "./fight-figures";
import { attackStamina } from "./fight-screen";
import {
  armyLeft,
  clears,
  confirmedByEnter,
  fightOfCard,
  isArmyLost,
  type SiteCard,
  type SiteVerb,
  winsLater,
} from "./site-card-screen";

const KEY_HEIGHT = 44;
const KEY_WIDTH = 124;
const STAMINA_LINE = 5;

type Facing = NonNullable<ReturnType<typeof fightOfCard>>;
type AttackVerb = Extract<SiteVerb, { kind: "attack" }>;

export interface FoeDuel {
  facing: Facing;
  verb: AttackVerb;
  duel: NonNullable<SiteCard["duel"]>;
  staminaMax: number | undefined;
  pay: SiteCard["pay"];
  holds: string;
  foe: string;
}

export const foeBlockOf = (card: SiteCard): FoeDuel | null => {
  const { verb, duel, army, boss } = card;
  const facing = fightOfCard(card);
  if (!army || boss || !facing || !duel || verb?.kind !== "attack") return null;
  const foe = card.beast?.name ?? words.troops;
  return { facing, verb, duel, staminaMax: army.staminaMax, pay: card.pay, holds: words.fight.holds, foe };
};

const change = (look: HudLook, before: number, after: number, turns: "good" | "bad"): readonly UiNode[] => [
  text(formatExact(before), look.type.strong, look.tone.ink, { lines: 1 }),
  text("→", look.type.strong, look.tone.muted, { lines: 1 }),
  text(formatExact(after), look.type.strong, look.tone[turns], { lines: 1 }),
];

const outcomeLine = (look: HudLook, { facing, verb, pay, holds }: FoeDuel): UiBox => {
  const { type, tone } = look;
  const said = (words: string, color = tone.ink) => text(words, type.strong, color, { lines: 1 });
  if (verb.refused) return kitOf(look).mapLabel.refusal(verb.refused);
  if (isArmyLost(facing)) return kitOf(look).mapLabel.message([said(words.fight.willLoseArmy, tone.bad)]);
  if (!clears(facing)) {
    const attacks = winsLater(facing);
    return kitOf(look).mapLabel.message([said(attacks === undefined ? holds : words.opening.winsIn(attacks))]);
  }
  return kitOf(look).mapLabel.message([
    said(words.fight.willWin),
    pay && image(iconUrl(pay.icon), 22),
    pay && said(formatShort(pay.fits ?? pay.amount, { signed: true }), tone.bright),
  ]);
};

const attackKey = (look: HudLook, { facing, verb }: FoeDuel, attack: () => void): UiBox => ({
  ...kitOf(look).button(words.attack, attack, {
    kind: isArmyLost(facing) ? "secondary" : "danger",
    end: attackStamina(verb.stamina, look),
    endWords: words.unitDetails.staminaCost(verb.stamina),
  }),
  width: KEY_WIDTH,
  height: KEY_HEIGHT,
});

const spokenAs = (side: "ours" | "theirs", spoken: string, tag: UiBox): UiBox => ({
  ...tag,
  element: { tag: "div", label: spoken, attributes: { role: "group", "data-fight-side": side } },
});

const ownTag = (look: HudLook, { facing, duel }: FoeDuel, max: number): UiBox => {
  const { held = 0, cost } = duel.stamina;
  const left = armyLeft(facing);
  const tag = kitOf(look).mapLabel.count(change(look, facing.army.troops, left, left === 0 ? "bad" : "good"), {
    tint: "good",
    under: kitOf(look).bar({
      value: held - cost,
      max,
      gain: cost,
      segment: STAMINA_SEGMENT,
      height: STAMINA_LINE,
    }),
  });
  return spokenAs("ours", spokenFightSide(words.army, facing.army.troops, left), tag);
};

const foeTag = (look: HudLook, { facing, foe }: FoeDuel): UiBox =>
  spokenAs(
    "theirs",
    spokenFightSide(foe, facing.guard, facing.fight.guardLeft),
    kitOf(look).mapLabel.count(change(look, facing.guard, facing.fight.guardLeft, "bad"), { tint: "bad" }),
  );

export const FoeBlockView = (drawn: FoeDuel) => {
  const { facing, verb, duel, pay, staminaMax } = drawn;
  const look = useFrameLook("frontier", useFrameForm());
  const stand = useFoeBlockStore((state) => state.stand);
  const isSheetOpen = useIsSheetOpen();
  const max = staminaMax ?? duel.stamina.held ?? 1;
  const onAttack = () => {
    useFoeBlockStore.getState().fight(duel.foeId);
    verb.onAttack();
  };
  const latestAttack = useRef(onAttack);
  useLayoutEffect(() => {
    latestAttack.current = onAttack;
  });
  useEnterConfirms(isSheetOpen ? undefined : confirmedByEnter({ ...verb, onAttack }, isArmyLost(facing)));
  const says = JSON.stringify([facing, verb, duel, pay, max, look.phone]);
  const latest = useRef(drawn);
  useLayoutEffect(() => {
    latest.current = drawn;
  });
  useEffect(() => {
    const { verb: asked, duel: fighters } = latest.current;
    if (asked.inFlight || isSheetOpen) return stand(null);
    stand({
      ownId: fighters.ownId,
      foeId: fighters.foeId,
      line: outcomeLine(look, latest.current),
      key: attackKey(look, latest.current, () => latestAttack.current()),
      tag: foeTag(look, latest.current),
      ownTag: ownTag(look, latest.current, max),
    });
  }, [says, look, max, stand, isSheetOpen]);
  useEffect(() => {
    return () => stand(null);
  }, [stand]);
  return null;
};
