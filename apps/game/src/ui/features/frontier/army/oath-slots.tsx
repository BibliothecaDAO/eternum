import "./oath-slots.css";

import { heldOaths } from "@bibliothecadao/eternum";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { orderMeaning } from "@/ui/design-system/icon-meaning";
import { usePickEffectBase } from "../pick-effect-text";
import { oathEffectDescription, oathName, oathStatBadge } from "./oath-details";
import { OathHeroFigure } from "./oath-hero-figure";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { words } from "@/ui/design-system/kit/words";
import { configManager, oathSlotsAt, readResearchRow } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";

export const useHeldOaths = (explorerId: number) => {
  const { store } = useNativeFacts(["ArmyProgress", "ResearchRules", "SliceRules"]);
  const baseFor = usePickEffectBase(explorerId);
  const gameId = configManager.getActiveGameId();
  const progress = store.get("ArmyProgress", { game_id: gameId, explorer_id: explorerId });
  if (!progress) return undefined;
  const lastLevel = readResearchRow(store, gameId, research.OATH_SLOTS_RESEARCH)?.lastLevel;
  const oaths = heldOaths(progress.oaths).map((oath) => ({
    icon: orderMeaning(oath),
    name: oathName(oath),
    effect: oathEffectDescription(oath, baseFor(oath)),
    badge: oathStatBadge(oath, baseFor(oath)),
  }));
  const most = lastLevel === undefined ? progress.oath_slots : oathSlotsAt(lastLevel);
  return { oaths, slots: progress.oath_slots, most };
};

export function ArmyOathSockets({ explorerId }: { explorerId: number }) {
  const held = useHeldOaths(explorerId);
  return held ? <OathSockets oaths={held.oaths} slots={held.slots} most={held.most} /> : null;
}

export function ArmyOathEffects({ explorerId }: { explorerId: number }) {
  const held = useHeldOaths(explorerId);
  if (!held || held.oaths.length === 0) return null;
  return (
    <ul data-oath-effects className="oath-effects">
      {held.oaths.map(({ name, badge }) => (
        <li key={name} className="oath-effects__row">
          <b className="oath-effects__name">{name}</b>
          <span className="oath-effects__hero">
            <OathHeroFigure hero={badge.hero} />
          </span>
          <span className="oath-effects__unit">{badge.unit}</span>
        </li>
      ))}
    </ul>
  );
}

export function OathSockets({
  oaths,
  slots,
  most,
}: {
  oaths: readonly { icon: IconMeaning; name: string; effect: string }[];
  slots: number;
  most: number;
}) {
  return (
    <div role="group" aria-label={words.researchTree.oathSlots(slots)} data-oath-slots={slots} className="oath-sockets">
      <span className="oath-sockets__label" aria-hidden="true">
        {words.unitDetails.oaths} <b>{words.researchTree.oathsHeld(oaths.length, slots)}</b>
      </span>
      {Array.from({ length: most }, (_, index) => {
        const oath = oaths[index];
        if (oath)
          return (
            <span
              key={index}
              role="img"
              aria-label={oath.name}
              data-tip={`${oath.name}: ${oath.effect}`}
              className="oath-socket"
              data-filled=""
            >
              <Icon name={oath.icon} size={30} />
            </span>
          );
        if (index < slots)
          return (
            <span
              key={index}
              role="img"
              aria-label={words.armyInspect.openOathSlot}
              className="oath-socket"
              data-open=""
            >
              +
            </span>
          );
        return (
          <span
            key={index}
            role="img"
            aria-label={words.researchTree.oathLocked}
            className="oath-socket"
            data-locked=""
          >
            <Icon name="lock" size={15} />
          </span>
        );
      })}
    </div>
  );
}
