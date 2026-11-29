import "./army-panel.css";

import { usePlayerName } from "@/hooks/use-player-profile";
import { PlayerSeatMark } from "@/hooks/use-watched-side";
import type { Side } from "@/tokens";
import { Icon } from "@/ui/design-system/icon";
import { HudAspectName, HudPortrait, HudStamina } from "@/ui/design-system/kit/hud-elements";
import { FULL_IN, STAMINA, staminaReading, TROOPS } from "@/ui/design-system/kit/words";
import { type AspectId, formatDuration, FRONTIER_TROOP_NAMES } from "@bibliothecadao/types";

import { LordName } from "../board/realm-marks";
import { BaneFigure, BaneLine } from "../day/bane-mark";
import { DeepDrain, EtherealMark } from "../hud/army-token";
import { CombatMarkBadge } from "../sites/combat-mark";
import { TroopTraitStrip } from "../troops/troop-traits-card";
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
    </div>
  );
};

export const ArmyDetail = ({
  army,
  owner,
  ownerAspect = null,
  side = "own",
}: {
  army: ArmyView;
  owner?: bigint | string | null;
  ownerAspect?: AspectId | null;
  side?: Side | null;
}) => {
  const portrait = (
    <span className="army-detail__portrait">
      <HudPortrait icon={army.art} label={TROOPS} />
      {army.category && <CombatMarkBadge category={army.category} />}
      <EtherealMark layer={army.ethereal} />
    </span>
  );
  return (
    <div data-army-step="stats" className="army-detail">
      {owner !== undefined && owner !== null && <ArmyOwner account={owner} aspect={ownerAspect} />}
      <div className="army-detail__head">
        {army.category ? (
          <UnitDetailsTrigger
            subject={{
              role: side === "enemy" ? "enemyArmy" : "player",
              name: FRONTIER_TROOP_NAMES[army.category].many,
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
        <span className="army-detail__body">
          {(army.category && army.figures) || (army.secondsToFull !== undefined && army.secondsToFull > 0) ? (
            <span className="army-detail__row">
              {army.category && army.figures && <TroopTraitStrip category={army.category} figures={army.figures} />}
              {army.secondsToFull !== undefined && army.secondsToFull > 0 && (
                <span className="army-detail__full">
                  <BaneFigure figure="stamina">{`${FULL_IN} ${formatDuration(army.secondsToFull)}`}</BaneFigure>
                </span>
              )}
            </span>
          ) : null}
          {army.stamina && (
            <span data-stamina-line className="army-detail__stamina">
              <Icon name="stamina" size={14} alt={STAMINA} />
              <HudStamina stamina={army.stamina} />
              <span className="army-detail__figure tabular-nums">
                <BaneFigure figure="stamina" altered={army.stamina.current < army.stamina.max}>
                  {staminaReading(army.stamina.current, army.stamina.max)}
                </BaneFigure>
              </span>
            </span>
          )}
        </span>
      </div>
      <BaneLine figure="stamina" />
      {army.drain && <DeepDrain drain={army.drain} words />}
    </div>
  );
};
