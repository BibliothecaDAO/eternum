import { createElement, useEffect } from "react";
import { useFoeBlockStore } from "@/three/map-plates/foe-block";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { STAMINA_SEGMENT } from "@/tokens";
import { hudPortraitUrl, iconUrl } from "@/ui/design-system/icon-meaning";
import { useOpenFrames } from "@/ui/design-system/kit/open-frames";
import { words } from "@/ui/design-system/kit/words";
import { sharedWords } from "@bibliothecadao/types";

import { useEnterConfirms } from "../hud/enter-confirms";
import { useFrameSheet } from "../use-frame-sheet";
import { fightFigures, spokenFightSide } from "./fight-figures";
import {
  armyLeft,
  clears,
  confirmedByEnter,
  fightOfCard,
  fightResult,
  guardIconOf,
  isArmyLost,
  rewardOf,
  siteTitle,
  siteVerbFoot,
  type SiteCard,
  type SiteVerb,
} from "./site-card-screen";

export interface FoeDuel {
  facing: NonNullable<ReturnType<typeof fightOfCard>>;
  verb: Extract<SiteVerb, { kind: "attack" }>;
  duel: NonNullable<SiteCard["duel"]>;
  army: NonNullable<SiteCard["army"]>;
  site?: SiteCard;
  title: string;
  artUrl: string;
  close: () => void;
}

export const foeBlockOf = (card: SiteCard): FoeDuel | null => {
  const { verb, duel, army, boss, beast } = card;
  const facing = fightOfCard(card);
  if (!army || boss || !facing || !duel || verb?.kind !== "attack") return null;
  return {
    facing,
    verb,
    duel,
    army,
    site: card,
    title: siteTitle(card),
    close: card.onClose,
    artUrl: beast?.beast === "golem" ? hudPortraitUrl("golem") : iconUrl(guardIconOf(card), 128),
  };
};

const force = (look: HudLook, side: "ours" | "theirs", name: string, before: number, kept: number): UiBox => {
  const { type, tone } = look;
  const figures = fightFigures(before, kept);
  const own = side === "ours";
  const spoken = spokenFightSide(own ? words.army : name, before, kept);
  const letters = look.phone ? type.strong : type.title;
  return column(
    [
      text(name, type.labelStrong, tone.ink, { align: "center", lines: 1, shrink: true }),
      row(
        [
          text(figures.before, letters, tone.muted, { shrink: true, lines: 1 }),
          text("→", type.body, tone.gold),
          text(figures.kept, letters, tone.ink, { shrink: true, lines: 1 }),
        ],
        { gap: 5, justify: "center", align: "center" },
      ),
      kitOf(look).bar({ label: name, value: kept, max: before, tint: own ? "good" : "bad" }),
      text(kept === 0 ? words.fight.defeated : figures.taken!, type.labelStrong, own ? tone.bad : tone.good, {
        align: "center",
      }),
    ],
    {
      grow: 1,
      gap: 5,
      element: { tag: "div", label: spoken, tip: spoken, attributes: { role: "group", "data-fight-side": side } },
    },
  );
};

const exchange = ({ facing, army, site }: FoeDuel, look: HudLook) =>
  row(
    [
      force(
        look,
        "ours",
        army.category ? sharedWords.frontierTroopNames[army.category].other : words.army,
        army.troops,
        armyLeft(facing),
      ),
      image(iconUrl("attack"), 22),
      force(look, "theirs", site?.beast?.name ?? words.troops, facing.guard, facing.fight.guardLeft),
    ],
    { gap: 8, align: "center" },
  );

export const FoeBlockView = (drawn: FoeDuel) => {
  const covered = useOpenFrames().some((frame) => !frame.isBesideTheMap && frame.label !== drawn.title);
  return covered || drawn.verb.inFlight ? null : createElement(ForecastSheet, drawn);
};

const ForecastSheet = (drawn: FoeDuel) => {
  const { facing, duel, site, title, artUrl, close, army } = drawn;
  const { ownId, foeId, stamina } = duel;
  useEffect(() => {
    const { stand } = useFoeBlockStore.getState();
    stand({ ownId, foeId });
    return () => stand(null);
  }, [ownId, foeId]);
  const verb = {
    ...drawn.verb,
    onAttack: () => {
      useFoeBlockStore.getState().fight(foeId);
      drawn.verb.onAttack();
    },
  };
  const lost = isArmyLost(facing);
  useEnterConfirms(confirmedByEnter(verb, lost));
  useFrameSheet({
    label: title,
    close,
    build: ({ look, width, height }) => {
      const foot = siteVerbFoot(verb, { site: title, look, lost });
      const reward = site && clears(facing) && rewardOf(site, false, look);
      return kitOf(look).frame({
        title,
        width,
        maxHeight: height,
        banner: { eyebrow: words.fight.forecast, artUrl },
        closing: { label: words.close, iconUrl: iconUrl("close"), close },
        attributes: { "data-kit-sheet": "" },
        body: [exchange(drawn, look), foot.line],
        note: column(
          [
            fightResult(facing, !!site, reward ? [reward] : [], look),
            stamina.held !== undefined &&
              army.staminaMax !== undefined &&
              kitOf(look).bar({
                label: words.stamina,
                value: stamina.held - stamina.cost,
                max: army.staminaMax,
                gain: stamina.cost,
                segment: STAMINA_SEGMENT,
                height: 5,
              }),
          ],
          { gap: 6 },
        ),
        actions: foot.actions,
      });
    },
  });
  return null;
};
