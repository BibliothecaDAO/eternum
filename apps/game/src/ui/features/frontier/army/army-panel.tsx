import "./army-panel.css";

import type { ReactNode } from "react";
import { usePlayerName } from "@/hooks/use-player-profile";
import { PlayerSeatMark } from "@/hooks/use-watched-side";
import type { Side } from "@/tokens";
import { Icon } from "@/ui/design-system/icon";
import { HudAspectName, HudPortrait, HudStamina } from "@/ui/design-system/kit/hud-elements";
import { RealmAspectLine } from "@/ui/design-system/kit/order-emblem";
import { words } from "@/ui/design-system/kit/words";
import { sharedWords, type AspectId, formatDuration } from "@bibliothecadao/types";

import { LordName } from "../board/realm-marks";
import { BaneFigure, BaneLine } from "../day/bane-mark";
import { DeepDrain, EtherealMark } from "../hud/army-token";
import { CombatMarkBadge } from "../sites/combat-mark";
import { UnitDetailsTrigger } from "../troops/unit-details-popover";
import type { ArmyView } from "./army-detail";

const ArmyOwner = ({ account, aspect }: { account: bigint | string; aspect: AspectId | null }) => {
  const reading = usePlayerName(account);
  return (
    <div className="army-detail__owner" data-army-owner="">
      <PlayerSeatMark account={account} name={reading?.text ?? ""} />
      <HudAspectName aspect={aspect}>
        <LordName account={account} />
      </HudAspectName>
      {aspect !== null && (
        <RealmAspectLine orderId={undefined} homeAspect={aspect} size={18} className="army-detail__aspect" />
      )}
    </div>
  );
};

export const ArmyDetail = ({
  army,
  owner,
  ownerAspect = null,
  side = "own",
  refill,
  nextRefill,
}: {
  army: ArmyView;
  owner?: bigint | string | null;
  ownerAspect?: AspectId | null;
  side?: Side | null;
  refill?: ReactNode;
  nextRefill?: ReactNode;
}) => {
  const portrait = (
    <span className="army-detail__portrait">
      <HudPortrait icon={army.art} label={words.troops} />
      {army.category && <CombatMarkBadge category={army.category} />}
      <EtherealMark layer={army.ethereal} />
    </span>
  );
  const fullIn =
    army.secondsToFull !== undefined && army.secondsToFull > 0 ? (
      <span className="army-detail__full">
        <BaneFigure figure="Traveller">{`${words.fullIn} ${formatDuration(army.secondsToFull)}`}</BaneFigure>
      </span>
    ) : null;
  return (
    <div data-army-step="stats" className="army-detail">
      {owner !== undefined && owner !== null && <ArmyOwner account={owner} aspect={ownerAspect} />}
      <div className="army-detail__head">
        {army.category ? (
          <UnitDetailsTrigger
            subject={{
              role: side === "enemy" ? "enemyArmy" : "player",
              name: sharedWords.frontierTroopNames[army.category].other,
              art: army.art,
              category: army.category,
              strength: army.troops,
              figures: army.figures,
              staminaCosts: army.staminaCosts,
            }}
          >
            {portrait}
          </UnitDetailsTrigger>
        ) : (
          portrait
        )}
        <div className="army-detail__body">
          {army.stamina && (
            <span data-stamina-line className="army-detail__stamina">
              <Icon name="stamina" size={14} alt={words.stamina} />
              <HudStamina stamina={army.stamina} />
              <span className="army-detail__figure tabular-nums">
                <BaneFigure figure="Traveller" altered={army.stamina.current < army.stamina.max}>
                  {words.staminaReading(army.stamina.current, army.stamina.max)}
                </BaneFigure>
              </span>
            </span>
          )}
          {(refill || fullIn) && (
            <span className="army-detail__row">
              {refill}
              {fullIn}
            </span>
          )}
        </div>
      </div>
      {nextRefill}
      <BaneLine figure="Traveller" />
      {army.drain && <DeepDrain drain={army.drain} words />}
    </div>
  );
};
