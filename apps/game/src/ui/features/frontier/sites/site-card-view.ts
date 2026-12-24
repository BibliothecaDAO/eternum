import { useState } from "react";

import { useBaneCut } from "../day/bane-mark";
import { useEnterConfirms } from "../hud/enter-confirms";
import { useFrameSheet } from "../use-frame-sheet";
import {
  confirmedByEnter,
  facingOf,
  isArmyLost,
  type SiteCard,
  siteCard,
  siteCardSays,
  siteTitle,
} from "./site-card-screen";
import { bossHelp } from "./veil-boss-card";

export const SiteCardView = (card: SiteCard) => {
  const bane = useBaneCut("Warrior");
  const [helping, setHelping] = useState(false);
  useEnterConfirms(confirmedByEnter(card.verb, isArmyLost(facingOf(card.army, card.guard, card.fight))));
  useFrameSheet({
    label: siteTitle(card),
    says: siteCardSays(card),
    close: card.onClose,
    build: (space) =>
      helping ? bossHelp(() => setHelping(false), space) : siteCard(card, bane, () => setHelping(true), space),
  });
  return null;
};
