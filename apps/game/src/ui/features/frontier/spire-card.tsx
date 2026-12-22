import { useCallback, useState } from "react";
import {
  deepDayAt,
  deepGateTiles,
  isWayDownOpen,
  type NativeFactStore,
  TRIUMPH_MODELS,
} from "@bibliothecadao/eternum/game-client";
import { SLOT_MODELS } from "@bibliothecadao/eternum/troop-stamina";
import { useGame } from "@/hooks/context/game-context";
import { useCurrentBlockTimestamp, useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { type ChainTick, useNativeRevision, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useAccountAddress } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { requestOrderAt } from "@/three/scenes/worldmap-order-request";
import { Icon } from "@/ui/design-system/icon";
import { HudButton, HudChip, HudPrice, HudRow, HudSheet } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { ActionFailureNotice } from "@/ui/features/event-feed/action-failure-notice";
import { type ActionFailure, actionFailure } from "@/ui/features/event-feed/notify";
import {
  armyAtItsSpire,
  DEEP_DEPTH,
  configManager,
  entityMapPosition,
  expeditionDayEndsAt,
  expeditionSpireAt,
  type ExpeditionSpireView,
  hasSharedDeep,
  isAtExpeditionSpire,
  isViewerOwner,
  readExpeditionRules,
} from "@bibliothecadao/eternum";
import { aspectName, formatHeldAgainst, layerName } from "@bibliothecadao/types";
import type { Account } from "starknet";

import { readDeepOrderBlock } from "./deep/deep-order-block";
import { reachMark } from "./depth-art";
import { useOrderAt } from "./hud/army-order";
import { type DockArmy, useDockArmies } from "./hud/dock-armies";
import { useApproachTile } from "./sites/approach";
import { playOnApplied } from "@/audio/sound-cues";

const SPIRE_MODELS = [
  ...TRIUMPH_MODELS,
  ...SLOT_MODELS,
  "ArmyDay",
  "GameRegistry",
  "SliceRules",
  "SettlementRules",
  "ExplorerTroops",
  "Structure",
  "RealmResearch",
  "TileOccupancy",
  "DeepRules",
  "DeepDay",
  "DeepShadow",
  "DeepSite",
  "Guard",
  "GarrisonSlot",
  "HomeAspect",
  "ExpeditionSpire",
] as const;

const SELECTED_SPIRE_MODELS = [
  "GameRegistry",
  "SliceRules",
  "SettlementRules",
  "Structure",
  "RealmResearch",
  "ExpeditionSpire",
] as const;

type Spire = ExpeditionSpireView;

/**
 * The lit spire on the tile the selection names, with its realm; null otherwise. An army selected on or beside its
 * spire is the army's panel, like an army on any site (owner, 28 October 2026: tapping a tile with his army on it selects
 * the army, whatever site is under it): its spire's card opens from Spire on that panel (SpireButton), or a tap on the
 * spire's tile. The shared Spire reader resolves both the selected card and the map marker.
 */
export const useSelectedSpire = (): Spire | null => {
  const { isMapView } = useQuery();
  const selected = useUIStore((state) => state.selectedHex);
  const select = useCallback(
    (store: NativeFactStore, { blockTimestamp }: ChainTick) =>
      isMapView && selected
        ? (expeditionSpireAt(store, configManager.getActiveGameId(), selected, blockTimestamp) ?? null)
        : null,
    [isMapView, selected],
  );
  return useTickSelection(SELECTED_SPIRE_MODELS, select);
};

export const useArmySpireStatus = (explorerId: number) => {
  const { isMapView } = useQuery();
  const select = useCallback(
    (store: NativeFactStore, { blockTimestamp }: ChainTick) =>
      isMapView ? (armyAtItsSpire(store, configManager.getActiveGameId(), explorerId, blockTimestamp) ?? null) : null,
    [isMapView, explorerId],
  );
  const spire = useTickSelection(SPIRE_MODELS, select);
  return spire ? <SpireButton explorerId={explorerId} spire={spire} /> : null;
};

/**
 * The way from an army's panel to its spire's card, while the army stands on or beside the spire: the army stays
 * selected and the card acts for it, as a tap on the spire's tile does.
 */
const SpireButton = ({ explorerId, spire }: { explorerId: number; spire: Spire }) => (
  <HudButton
    kind="primary"
    icon="spire"
    onClick={() =>
      useUIStore
        .getState()
        .selectOnMap({ kind: "army", entityId: explorerId, tile: { col: spire.col, row: spire.row } })
    }
  >
    {words.spire.title}
  </HudButton>
);

export const RealmSpireSheet = ({ spire, onClose }: { spire: Spire; onClose: () => void }) => {
  const own = isViewerOwner(spire.realm.owner, useAccountAddress());
  return (
    <HudSheet label={words.spire.title} onClose={onClose}>
      {own ? <OwnSpire spire={spire} /> : <p className="text-hud-body text-hud-ink">{words.spire.foreign}</p>}
    </HudSheet>
  );
};

const OwnSpire = ({ spire }: { spire: Spire }) => {
  const { setup, account } = useGame();
  const { store, systemCalls } = setup;
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const now = useCurrentBlockTimestamp();
  const proven = useCurrentDefaultTick();
  useNativeRevision(SPIRE_MODELS);
  const armies = useDockArmies(spire.realm);
  const gameId = configManager.getActiveGameId();
  const rules = readExpeditionRules(store, gameId);
  if (!rules) throw new Error("A spire stands only in an expedition game");
  const at = (army: DockArmy) => entityMapPosition(store, gameId, army.explorerId);
  const actor =
    selectedId === null
      ? armies.find((army) => isAtExpeditionSpire(spire, at(army)))
      : armies.find((army) => army.explorerId === selectedId);
  const position = actor && at(actor);
  const sourceDepth = spire.targetDepth === 3 ? 2 : spire.targetDepth === 2 ? 1 : 0;
  const depthNow = actor?.ethereal ?? sourceDepth;
  const beside = position !== undefined && depthNow === sourceDepth && isAtExpeditionSpire(spire, position);
  const approach = useOrderAt(useApproachTile(spire, actor !== undefined && depthNow === sourceDepth && !beside));

  const sharedDeep = hasSharedDeep(store, gameId);
  const offered = spire.targetDepth === undefined ? ([1, 2, 3] as const) : [spire.targetDepth];
  const depths = offered.filter((depth) => depth <= spire.deepest);
  const deepOffered = sharedDeep && depths.includes(DEEP_DEPTH);
  const day =
    deepOffered && store.absenceKnown("DeepRules", { game_id: gameId }).known
      ? deepDayAt(store, gameId, proven)
      : undefined;
  const aspect = day && store.get("HomeAspect", { game_id: gameId, home: spire.realm.entity_id })?.aspect;
  const gate =
    day && aspect
      ? deepGateTiles(store.require("DeepRules", { game_id: gameId }), day, rules.spacing).find(
          (each) => each.aspect === aspect,
        )
      : undefined;
  const choice = (depth: 1 | 2 | 3) => {
    if (!actor || !position || !beside) return { why: null, open: false };
    if (depth === DEEP_DEPTH && sharedDeep) {
      if (!isWayDownOpen(store, gameId, spire.realm.entity_id, proven))
        return { why: words.deep.wayDownClosed, open: false };
      const block = readDeepOrderBlock(store, gameId, proven);
      return {
        why: block === "syncing" ? words.deep.syncing : block === "settling" ? words.deep.spireSettling : null,
        open: block !== "syncing",
      };
    }
    if (spire.targetDepth !== undefined) return { why: null, open: true };
    const landing = { game_id: gameId, alt: false, col: position.x, row: position.y + depth * rules.spacing };
    if (store.get("TileOccupancy", landing)) return { why: words.spire.landingTaken, open: false };
    return { why: null, open: true };
  };

  const [failed, setFailed] = useState<{ context: string; failure: ActionFailure } | null>(null);
  const failureContext = `${actor?.explorerId ?? ""}:${spire.col},${spire.row}:${spire.targetDepth ?? ""}`;
  const failure = failed?.context === failureContext ? failed.failure : null;
  const entering = useInFlight("army", actor?.explorerId ?? null) !== undefined;

  const enter = (army: DockArmy, depth: number) => {
    setFailed(null);
    return sendOnce("army", army.explorerId, { order: "move", keepCardOnFailure: true }, () =>
      systemCalls.enter_depth({
        signer: account.account as unknown as Account,
        explorerId: army.explorerId,
        depth,
      }),
    )
      .then(playOnApplied("spire.enter"))
      .catch((error: unknown) => {
        setFailed({ context: failureContext, failure: actionFailure(error, words.spire.enterFailed) });
      });
  };

  const stamina = actor?.stamina && formatHeldAgainst(actor.stamina.current, actor.stamina.max);
  return (
    <div className="flex flex-col gap-2">
      {gate && <p className="text-hud-body text-hud-ink">{words.deep.todayGate(aspectName(gate.aspect))}</p>}
      {actor ? (
        <div className="flex flex-wrap items-center gap-2">
          <HudChip icons={[actor.art]} label={words.army}>
            {actor.label}
          </HudChip>
          {stamina && (
            <HudChip icons={["stamina"]} label={words.stamina}>
              {`${stamina.held} / ${stamina.need}`}
            </HudChip>
          )}
        </div>
      ) : (
        <p className="text-hud-body text-hud-ink">{words.spire.pickArmy}</p>
      )}
      {actor && depthNow !== sourceDepth && (
        <p className="text-hud-body text-hud-ink">{words.spire.inDepth(actor.label, layerName(depthNow))}</p>
      )}
      {actor && depthNow === sourceDepth && !beside && (
        <>
          <p className="text-hud-body text-hud-ink">{words.spire.away(actor.label)}</p>
          {approach && (
            <div className="flex items-center gap-2">
              <HudButton kind="primary" icon="move" onClick={() => requestOrderAt(approach.target)}>
                {words.move}
              </HudButton>
              <HudPrice
                prices={[
                  { of: "stamina", amount: approach.stamina.cost },
                  { of: "wheat", amount: approach.wheat.cost },
                ]}
              />
            </div>
          )}
        </>
      )}
      {depthNow === sourceDepth && (
        <div className="flex flex-col gap-1" data-spire-depths>
          {depths.map((depth) => {
            const { why, open } = choice(depth);
            return (
              <HudRow
                key={depth}
                lead={<Icon name={reachMark(depth)} size={22} />}
                title={layerName(depth)}
                detail={why ?? undefined}
                disabled={!open}
                controls={
                  <HudButton
                    kind="secondary"
                    size="sm"
                    disabled={!open}
                    busy={entering ? words.onItsWay : undefined}
                    aria-label={`${words.spire.enter} ${layerName(depth)}`}
                    onClick={() => actor && enter(actor, depth)}
                  >
                    {words.spire.enter}
                  </HudButton>
                }
              />
            );
          })}
        </div>
      )}
      {failure && <ActionFailureNotice failure={failure} />}
      {actor && beside && (
        <p className="text-hud-body text-hud-ink" data-spire-commitment>
          {words.spire.commits(actor.label, words.dayLeft(expeditionDayEndsAt(rules, now) - now).reading)}
        </p>
      )}
    </div>
  );
};
