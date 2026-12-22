import "./deploy-view.css";

import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { heldOaths } from "@bibliothecadao/eternum";
import { type TroopType, formatExact, formatWait, sharedWords } from "@bibliothecadao/types";
import {
  HudButton,
  HudLine,
  HudNotice,
  HudPrice,
  HudSheet,
  HudStamina,
  HudWindowFoot,
  type StaminaBar,
} from "@/ui/design-system/kit/hud-elements";
import { shortfallLine, type Wait } from "@/ui/design-system/kit/reasons";
import { words, type TroopFigures } from "@/ui/design-system/kit/words";

import { SizeRow } from "../size-row";
import { KeptOaths } from "../army/kept-oaths";
import { CombatMarkBadge } from "../sites/combat-mark";
import { UnitDetailsTrigger } from "../troops/unit-details-popover";
import { openSlotsByStamina, type SlotStart, wheatStopLine, type wheatStopsAt } from "./deploy-plan";

export interface DeployTroopChoiceView {
  category: TroopType;
  name: string;
  art: IconMeaning;
  atHome: number;
}

export const DeployView = ({
  troopSelection,
  art,
  troopsAtHome,
  count,
  amount,
  onCount,
  start,
  slots,
  atCap,
  troopsWait,
  wheatCost,
  tile,
  canDeploy,
  sending,
  onDeploy,
  wheatLimit,
  onGoToRealm,
  onClose,
}: {
  troopSelection?: {
    choices: readonly DeployTroopChoiceView[];
    selected: TroopType | undefined;
    onPick: (category: TroopType) => void;
    figures: TroopFigures;
  };
  art: IconMeaning | undefined;
  troopsAtHome: number | undefined;
  count: number | undefined;
  amount: { most: number; max: number };
  onCount: (count: number) => void;
  start: SlotStart | undefined;
  slots: { open: SlotStart[] | undefined; onPick: (slot: number) => void };
  atCap: boolean;
  troopsWait: number | undefined;
  wheatCost: number | undefined;
  tile: "open" | "none" | undefined;
  canDeploy: boolean;
  sending: boolean;
  onDeploy: () => void;
  wheatLimit:
    | (NonNullable<ReturnType<typeof wheatStopsAt>> & { held: number; perTroop: number; wait: Wait | undefined })
    | undefined;
  onGoToRealm: () => void;
  onClose: () => void;
}) => {
  const troopName =
    troopSelection?.choices.find(({ category }) => category === troopSelection.selected)?.name ?? words.troops;
  return (
    <HudSheet label={words.deployWord} cue={start?.start && <StartBar stamina={start.start} />} onClose={onClose}>
      {troopSelection && troopSelection.choices.length > 0 && <TroopChoices {...troopSelection} />}
      {amount.most > 0 && (
        <div className="deploy-size">
          <SizeRow
            label={words.deploy.howMany(troopName)}
            value={count ?? 0}
            most={amount.most}
            max={amount.max}
            onChange={onCount}
          />
          {wheatLimit && wheatLimit.troops > 0 && <HudLine icon="wheat" line={wheatStopLine(wheatLimit)} />}
        </div>
      )}
      {slots.open && slots.open.length > 0 && (
        <div className="deploy-slots">
          <span className="deploy-slots__label">{words.deploy.slot}</span>
          <DeploySlots open={slots.open} picked={start?.slot} onPick={slots.onPick} />
        </div>
      )}
      {start !== undefined && start.oaths !== 0 && (
        <p className="deploy-kept-oaths" data-deploy-kept-oaths="">
          <KeptOaths oaths={start.oaths} size={24} />
          {words.deploy.keptOaths(heldOaths(start.oaths).length)}
        </p>
      )}
      {atCap && <HudNotice tone="bad" line={sharedWords.revert.armyLimit} />}
      {troopsAtHome === 0 ? (
        troopsWait === undefined ? (
          <>
            <HudNotice tone="bad" line={words.noTroopsAtHome} />
            <HudButton kind="primary" icon="barracks" onClick={onGoToRealm}>
              {words.build}
            </HudButton>
          </>
        ) : (
          <HudNotice tone="bad" line={words.noTroopsUntil(formatWait(troopsWait))} />
        )
      ) : (
        tile === "none" && <HudNotice tone="warn" line={words.noOpenTile} />
      )}
      {wheatLimit?.troops === 0 && <WheatShort limit={wheatLimit} onGoToRealm={onGoToRealm} />}
      {canDeploy && wheatCost !== undefined && (
        <HudWindowFoot note={<HudPrice prices={[{ of: "wheat", amount: wheatCost }]} />}>
          <HudButton
            kind="primary"
            icon={art}
            aria-label={sending ? undefined : words.deployWord}
            disabled={!count}
            busy={sending ? words.deploying : undefined}
            onClick={onDeploy}
          >
            {words.deploy.deployCount(count ?? 0)}
          </HudButton>
        </HudWindowFoot>
      )}
    </HudSheet>
  );
};

const StartBar = ({ stamina }: { stamina: StaminaBar }) => (
  <span data-deploy-start className="deploy-start">
    <HudStamina stamina={stamina} />
  </span>
);

const TroopChoices = ({
  choices,
  selected,
  onPick,
  figures,
}: {
  choices: readonly DeployTroopChoiceView[];
  selected: TroopType | undefined;
  onPick: (category: TroopType) => void;
  figures: TroopFigures;
}) => (
  <div role="group" aria-label={words.deploy.troopType} className="deploy-troops">
    {choices.map((choice) => (
      <UnitDetailsTrigger
        key={choice.category}
        openOnClick={false}
        className="deploy-troop-trigger"
        subject={{
          role: "player",
          name: choice.name,
          art: choice.art,
          category: choice.category,
          figures,
        }}
      >
        <button
          type="button"
          className="ui-pick deploy-troop-card"
          aria-label={choice.name}
          data-deploy-troop=""
          aria-pressed={selected === choice.category}
          onClick={() => onPick(choice.category)}
        >
          <span className="deploy-troop-card__portrait">
            <Icon name={choice.art} size={46} />
            <CombatMarkBadge category={choice.category} />
          </span>
          <span className="deploy-troop-card__name">{choice.name}</span>
          <span className="deploy-troop-card__home">{formatExact(choice.atHome)}</span>
        </button>
      </UnitDetailsTrigger>
    ))}
  </div>
);

const DeploySlots = ({
  open,
  picked,
  onPick,
}: {
  open: SlotStart[];
  picked: number | undefined;
  onPick: (slot: number) => void;
}) => (
  <div role="group" aria-label={words.armySlots} className="deploy-slots__pips">
    {openSlotsByStamina(open).map((slot) => (
      <button
        key={slot.slot}
        type="button"
        className="ui-pick deploy-slot"
        aria-label={`${words.army} ${slot.number}`}
        aria-pressed={slot.slot === picked}
        onClick={() => onPick(slot.slot)}
      >
        {formatExact(slot.number)}
      </button>
    ))}
  </div>
);

const WheatShort = ({
  limit,
  onGoToRealm,
}: {
  limit: { troops: number; of: number; held: number; perTroop: number; wait: Wait | undefined };
  onGoToRealm: () => void;
}) => (
  <HudNotice
    tone="bad"
    icon="wheat"
    line={shortfallLine({ kind: "short", of: "wheat", held: limit.held, need: limit.perTroop, wait: limit.wait })}
    fix={{ label: words.getWheat, onClick: onGoToRealm }}
  />
);
