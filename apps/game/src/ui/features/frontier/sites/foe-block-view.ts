import { useEffect, useLayoutEffect, useRef } from "react";

import { useFoeBlockStore } from "@/three/map-plates/foe-block";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiColor, type UiNode, withAlpha } from "@/three/ui/ui-node";
import { STAMINA_SEGMENT } from "@/tokens";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { formatExact, formatShort } from "@bibliothecadao/types";

import { useFrameForm, useFrameLook } from "../frame/use-frame";
import { useEnterConfirms } from "../hud/enter-confirms";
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

const LINE_HEIGHT = 26;
const TAG_HEIGHT = 24;
const KEY_HEIGHT = 44;
const KEY_WIDTH = 124;
const STAMINA_LINE = 5;

type Facing = NonNullable<ReturnType<typeof fightOfCard>>;
type AttackVerb = Extract<SiteVerb, { kind: "attack" }>;

export interface FoeDuel {
  card: SiteCard;
  facing: Facing;
  verb: AttackVerb;
  duel: NonNullable<SiteCard["duel"]>;
}

export const foeBlockOf = (card: SiteCard): FoeDuel | null => {
  const { verb, duel, army, boss } = card;
  const facing = fightOfCard(card);
  if (!army || boss || !facing || !duel || verb?.kind !== "attack") return null;
  return { card, facing, verb, duel };
};

const plate = (
  look: HudLook,
  border: UiColor,
  height: number,
  children: readonly (UiNode | false | null | undefined)[],
) =>
  row(children, {
    height,
    pad: [0, 8, 0, 8],
    gap: 4,
    align: "center",
    justify: "center",
    paint: { fill: look.tone.raised, fillTo: look.tone.well, border, borderWidth: 1.5, radius: 7 },
  });

const MESSAGE_FILL = 0.72;

const message = (look: HudLook, children: readonly (UiNode | false | null | undefined)[]) =>
  row(children, {
    height: LINE_HEIGHT,
    pad: [0, 10, 0, 10],
    gap: 4,
    align: "center",
    justify: "center",
    paint: { fill: withAlpha(look.tone.well, MESSAGE_FILL), radius: LINE_HEIGHT / 2 },
  });

const change = (look: HudLook, before: number, after: number, afterColor: UiColor): readonly UiNode[] => [
  text(formatExact(before), look.type.strong, look.tone.ink, { lines: 1 }),
  text("→", look.type.strong, look.tone.muted, { lines: 1 }),
  text(formatExact(after), look.type.strong, afterColor, { lines: 1 }),
];

const outcomeLine = (look: HudLook, { card, facing, verb }: FoeDuel): UiBox => {
  const { type, tone } = look;
  const said = (words: string, color = tone.ink) => text(words, type.strong, color, { lines: 1 });
  if (verb.refused) return message(look, [said(verb.refused, tone.bad)]);
  if (isArmyLost(facing)) return message(look, [said(words.fight.willLoseArmy, tone.bad)]);
  if (!clears(facing)) {
    const attacks = winsLater(facing);
    return message(look, [said(attacks === undefined ? words.fight.willHold : words.opening.winsIn(attacks))]);
  }
  const { pay } = card;
  return message(look, [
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

const ownTag = (look: HudLook, { facing, duel }: FoeDuel, max: number): UiBox => {
  const { tone } = look;
  const { held = 0, cost } = duel.stamina;
  const left = armyLeft(facing);
  return column(
    [
      row(change(look, facing.army.troops, left, left === 0 ? tone.bad : tone.good), {
        gap: 4,
        align: "center",
        justify: "center",
      }),
      kitOf(look).bar({ value: held - cost, max, gain: cost, segment: STAMINA_SEGMENT, height: STAMINA_LINE }),
    ],
    {
      pad: [2, 8, 4, 8],
      paint: { fill: tone.raised, fillTo: tone.well, border: tone.good, borderWidth: 1.5, radius: 7 },
    },
  );
};

const foeTag = (look: HudLook, { facing }: FoeDuel): UiBox =>
  plate(look, look.tone.bad, TAG_HEIGHT, change(look, facing.guard, facing.fight.guardLeft, look.tone.bad));

export const FoeBlockView = (drawn: FoeDuel) => {
  const { facing, verb, duel, card } = drawn;
  const look = useFrameLook("frontier", useFrameForm());
  const stand = useFoeBlockStore((state) => state.stand);
  const max = card.army?.staminaMax ?? duel.stamina.held ?? 1;
  const onAttack = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    onAttack.current = () => {
      useFoeBlockStore.getState().fight(duel.foeId);
      verb.onAttack();
    };
  });
  useEnterConfirms(confirmedByEnter(verb, isArmyLost(facing)));
  const says = JSON.stringify([facing, verb, duel, card.pay, max, look.phone]);
  useEffect(() => {
    if (verb.inFlight) return stand(null);
    stand({
      ownId: duel.ownId,
      foeId: duel.foeId,
      line: outcomeLine(look, drawn),
      key: attackKey(look, drawn, () => onAttack.current()),
      tag: foeTag(look, drawn),
      ownTag: ownTag(look, drawn, max),
    });
  }, [says]);
  useEffect(() => () => stand(null), [stand]);
  return null;
};
