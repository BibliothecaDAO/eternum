import { useBaneCut } from "../day/bane-mark";
import { useEnterConfirms } from "../hud/enter-confirms";
import { useFrameSheet } from "../use-frame-sheet";
import { confirmedByEnter, facingOf, isArmyLost, type SiteCard, siteCard, siteTitle } from "./site-card-screen";

export const SiteCardView = (card: SiteCard) => {
  const bane = useBaneCut("Warrior");
  useEnterConfirms(confirmedByEnter(card.verb, isArmyLost(facingOf(card.army, card.guard, card.fight))));
  useFrameSheet({
    label: siteTitle(card),
    close: card.onClose,
    build: (space) => siteCard(card, bane, space),
  });
  return null;
};
