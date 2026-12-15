import { AudioManager } from "@/audio/core/AudioManager";
import { useAllInFlight } from "@/hooks/store/use-actions-in-flight";
import { Icon } from "@/ui/design-system/icon";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { HudButton, HudChip, HudPrice, HudRow } from "@/ui/design-system/kit/hud-elements";
import { RefusedVerb } from "@/ui/features/frontier/refused-verb";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { Gives } from "@/ui/features/frontier/build/build-view";
import type { TappedBuilding } from "@/ui/features/frontier/research/selected-building";
import { BuildingThumbnail } from "@/ui/features/settlement/construction/building-thumbnail";
import { nearestBuilding } from "@/ui/features/settlement/construction/plots";
import { sendRaise } from "@/ui/features/settlement/construction/send-building";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  buildingName,
  type BuildingType,
  formatRate,
  getProducedResource,
  rankName,
  resourceName,
  type ResourcesIds,
  troopOfResource,
} from "@bibliothecadao/types";

import { castleItWaitsFor, type LineLevel, type Raise, readRaise } from "./building-lines";

export const LineRows = ({
  store,
  realm,
  line,
  tapped,
  tick,
  onMake,
}: {
  store: NativeFactStore;
  realm: NativeRows["Structure"];
  line: readonly LineLevel[];
  tapped: TappedBuilding | null;
  tick: number;
  onMake: (building: BuildingType) => void;
}) => {
  const sending = useAllInFlight("plot").size > 0;
  const raise = async (from: BuildingType, to: BuildingType) => {
    const plot =
      tapped?.category === from ? { col: tapped.innerCol, row: tapped.innerRow } : nearestBuilding(store, realm, from);
    if (!plot) return;
    AudioManager.getInstance().play("ui.build_place");
    try {
      await sendRaise({ realmId: safeInteger(realm.entity_id), to, plot });
    } catch (error) {
      toast.failed(error, words.buildingLine.raiseFailed);
    }
  };
  return (
    <div data-building-line className="line-rows">
      {line.map((level, index) => (
        <LevelRow
          key={level.building}
          level={level}
          raise={readRaise(store, realm, level, tick)}
          waitsFor={castleItWaitsFor(realm, level.building)}
          dim={index > 0 && level.copies === 0}
          tapped={tapped?.category === level.building}
          sending={sending}
          onRaise={(to) => raise(level.building, to)}
          onMake={() => onMake(level.building)}
        />
      ))}
    </div>
  );
};

const LevelRow = ({
  level: { building, copies, perSecond, order },
  raise,
  waitsFor,
  dim,
  tapped,
  sending,
  onRaise,
  onMake,
}: {
  level: LineLevel;
  raise: Raise | undefined;
  waitsFor: number | undefined;
  dim: boolean;
  tapped: boolean;
  sending: boolean;
  onRaise: (to: BuildingType) => Promise<void>;
  onMake: () => void;
}) => {
  const made = getProducedResource(building)!;
  return (
    <HudRow
      data-line-level={String(building)}
      lead={<BuildingThumbnail building={building} className="line-picture" />}
      title={
        <>
          {buildingName(building, false)} <span className="text-hud-gold">{words.shop.packCount(copies)}</span>
        </>
      }
      detail={
        <span className="line-detail">
          {perSecond === 0 ? (
            <Makes building={building} />
          ) : (
            <Gives gives={{ icon: resourceMeaning(made), value: formatRate(perSecond) }} />
          )}
          {perSecond > 0 && order && <span>{words.troopOrder.left(Math.ceil(order.left))}</span>}
          {copies === 1 && perSecond > 0 && raise && <span className="text-hud-warn">{lastOne(made)}</span>}
        </span>
      }
      controls={
        waitsFor === undefined ? (
          <span className="line-controls">
            {order && copies > 0 && (
              <HudButton kind="primary" onClick={onMake}>
                {words.troopOrder.make}
              </HudButton>
            )}
            {raise && <RaiseControl raise={raise} sending={sending} onRaise={onRaise} />}
          </span>
        ) : (
          <HudChip icons={["lock"]} tip={words.requiresRank(rankName(waitsFor))}>
            {rankName(waitsFor)}
          </HudChip>
        )
      }
      selected={tapped}
      disabled={dim}
    />
  );
};

const lastOne = (made: ResourcesIds): string => {
  const name = resourceName(made, false);
  return troopOfResource(made) ? words.buildingLine.lastTroops(name) : words.buildingLine.lastOne(name);
};

export const Makes = ({ building }: { building: BuildingType }) => {
  const made = getProducedResource(building)!;
  return (
    <span className="line-makes">
      <Icon name={resourceMeaning(made)} size={16} />
      {resourceName(made, false)}
    </span>
  );
};

const RaiseControl = ({
  raise,
  sending,
  onRaise,
}: {
  raise: Raise;
  sending: boolean;
  onRaise: (to: BuildingType) => Promise<void>;
}) =>
  raise.short ? (
    <RefusedVerb
      inline
      icon="upgrade"
      word={words.buildingLine.raise(buildingName(raise.to, false))}
      refusal={{ reason: raise.short }}
    />
  ) : (
    <HudButton
      kind="primary"
      icon="upgrade"
      aria-label={words.buildingLine.raise(buildingName(raise.to, false))}
      disabled={sending}
      onClick={() => onRaise(raise.to)}
    >
      <HudPrice prices={raise.prices} />
    </HudButton>
  );
