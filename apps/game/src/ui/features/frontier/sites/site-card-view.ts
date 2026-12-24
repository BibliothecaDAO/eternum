import { createElement, useState } from "react";

import { useBaneCut } from "../day/bane-mark";
import { useEnterConfirms } from "../hud/enter-confirms";
import { useFrameSheet } from "../use-frame-sheet";
import {
  confirmedByEnter,
  fightOfCard,
  isArmyLost,
  type SiteCard,
  bossMovedToHelp,
  siteCard,
  siteCardSays,
  siteTitle,
} from "./site-card-screen";
import { FoeBlockView, foeBlockOf } from "./foe-block-view";
import { bossHelp } from "./veil-boss-card";

export const SiteCardView = (card: SiteCard) => {
  const duel = foeBlockOf(card);
  return duel ? createElement(FoeBlockView, duel) : createElement(SiteSheetView, card);
};

const SiteSheetView = (card: SiteCard) => {
  const bane = useBaneCut("Warrior");
  const [helping, setHelping] = useState(false);
  useEnterConfirms(confirmedByEnter(card.verb, isArmyLost(fightOfCard(card))));
  useFrameSheet({
    label: siteTitle(card),
    says: siteCardSays(card),
    close: card.onClose,
    build: (space) =>
      helping && card.boss
        ? bossHelp(() => setHelping(false), bossMovedToHelp(card, space.look), space)
        : siteCard(card, bane, () => setHelping(true), space),
  });
  return null;
};
