import { createElement, useState } from "react";

import { useBaneCut } from "../day/bane-mark";
import { useEnterConfirms } from "../hud/enter-confirms";
import { useFrameSheet } from "../use-frame-sheet";
import {
  confirmedByEnter,
  fightOfCard,
  isArmyLost,
  type SiteCard,
  siteCard,
  siteCardSays,
  siteTitle,
} from "./site-card-screen";
import { FoeBlockView, foeBlockOf } from "./foe-block-view";

export const SiteCardView = (card: SiteCard) => {
  const duel = foeBlockOf(card);
  return duel ? createElement(FoeBlockView, duel) : createElement(SiteSheetView, card);
};

const SiteSheetView = (card: SiteCard) => {
  const bane = useBaneCut("Warrior");
  const [helping, setHelping] = useState(false);
  const help = helping && card.boss;
  const close = help ? () => setHelping(false) : card.onClose;
  useEnterConfirms(confirmedByEnter(card.verb, isArmyLost(fightOfCard(card))));
  useFrameSheet({
    label: siteTitle(card),
    size: card.boss ? "tray" : undefined,
    says: siteCardSays(card),
    close,
    build: (space) =>
      siteCard(card, bane, { expanded: Boolean(help), toggle: () => setHelping((value) => !value) }, space),
  });
  return null;
};
