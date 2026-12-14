import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { requireActiveGameClient } from "@/sync/active-game-client";
import { AudioManager } from "@/audio/core/AudioManager";
import { Icon } from "@/ui/design-system/icon";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { HudButton, HudChip, HudLine, HudSheet, HudWindowFoot } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { RefusedVerb } from "@/ui/features/frontier/refused-verb";
import { SizeRow } from "@/ui/features/frontier/size-row";
import { knownAmount } from "@/ui/utils/utils";
import { configManager, getBalance, getBuiltCopies, ResourceManager } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  buildingName,
  type BuildingType,
  formatCharge,
  formatHeldAgainst,
  formatRate,
  formatWait,
  getProducedResource,
  resourceName,
  type ResourcesIds,
} from "@bibliothecadao/types";
import { useState } from "react";

type OrderInput = { resource: ResourcesIds; amount: number; held: number };

export const TroopOrder = ({
  store,
  realm,
  building,
  tick,
  onClose,
}: {
  store: NativeFactStore;
  realm: NativeRows["Structure"];
  building: BuildingType;
  tick: number;
  onClose: () => void;
}) => {
  const realmId = safeInteger(realm.entity_id);
  const troop = getProducedResource(building)!;
  const [picked, setPicked] = useState<number | null>(null);
  const sending = useInFlight("troops", troop) !== undefined;
  const batch = configManager.getRecipeOutput(troop, false)!;
  const inputs = readInputs(store, realm, troop, tick);
  const most = batch * Math.min(...inputs.map(batchesPaidBy));
  const count = Math.min(picked ?? most, most);
  const stock = new ResourceManager(store, realmId);
  const left = stock.productionData(troop, tick)?.outputRemaining ?? 0;
  const perSecond = knownAmount(stock.current(troop)?.production.production_rate) ?? 0;
  const shown = Math.max(count, batch) / batch;
  const missing = inputs.find((input) => batchesPaidBy(input) === 0);

  const make = async () => {
    AudioManager.getInstance().play("ui.build_place");
    try {
      await sendOnce("troops", troop, true, () =>
        requireActiveGameClient().actions.orderTroops({ structureId: realmId, troop, batches: count / batch }),
      );
      onClose();
    } catch (error) {
      toast.failed(error, words.troopOrder.failed);
    }
  };

  return (
    <HudSheet
      label={words.troopOrder.title(resourceName(troop, false))}
      icon={resourceMeaning(troop)}
      cue={
        <HudChip>
          {`${buildingName(building, false)} ${words.shop.packCount(getBuiltCopies(realmId, building, store))}`}
        </HudChip>
      }
      onClose={onClose}
    >
      <div data-troop-order className="troop-order">
        {left > 0 && <RunningOrder left={left} perSecond={perSecond} />}
        <div className="troop-order__costs">
          {inputs.map(({ resource, amount, held }) => (
            <span key={resource} className="troop-order__cost" data-short={held < amount || undefined}>
              <Icon name={resourceMeaning(resource)} size={40} />
              <b>{formatCharge(amount * shown)}</b>
              {resourceName(resource, false, amount * shown)}
            </span>
          ))}
        </div>
        {most > 0 && (
          <SizeRow
            label={words.troopOrder.howMany(resourceName(troop, false))}
            value={count}
            most={most}
            step={batch}
            disabled={sending}
            onChange={setPicked}
          />
        )}
        {missing ? (
          <RefusedVerb
            word={words.troopOrder.make}
            refusal={{ reason: { kind: "failed", line: shortLine(missing) } }}
          />
        ) : (
          <HudWindowFoot
            note={
              perSecond > 0 && (
                <HudLine icon="hourglass" line={words.troopOrder.readyIn(formatWait((left + count) / perSecond))} />
              )
            }
          >
            <HudButton kind="primary" disabled={count === 0 || sending} onClick={make}>
              {words.troopOrder.makeCount(count)}
            </HudButton>
          </HudWindowFoot>
        )}
      </div>
    </HudSheet>
  );
};

const RunningOrder = ({ left, perSecond }: { left: number; perSecond: number }) => (
  <p data-order-running className="troop-order__running">
    <b>{words.troopOrder.left(Math.ceil(left))}</b>
    {perSecond > 0 && (
      <>
        <HudLine icon="hourglass" line={formatWait(left / perSecond)} />
        <span className="text-hud-good">{formatRate(perSecond)}</span>
      </>
    )}
  </p>
);

const readInputs = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  troop: ResourcesIds,
  tick: number,
): OrderInput[] =>
  configManager.getRecipeInputs(troop, false)!.map(({ resource, amount }) => ({
    resource,
    amount,
    held: knownAmount(getBalance(safeInteger(realm.entity_id), resource, tick, store, realm.game_id).balance) ?? 0,
  }));

const batchesPaidBy = ({ amount, held }: OrderInput): number =>
  Math.floor(Math.floor(held * 1_000) / Math.round(amount * 1_000));

const shortLine = ({ resource, amount, held }: OrderInput): string => {
  const pair = formatHeldAgainst(held, amount);
  return words.needsHave(pair.need, resourceName(resource, false), pair.held);
};
