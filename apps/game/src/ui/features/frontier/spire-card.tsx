import { useCallback, useState } from "react";
import { deepDayAt, deepGateTiles, isWayDownOpen, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { SLOT_MODELS } from "@bibliothecadao/eternum/troop-stamina";
import { useGame } from "@/hooks/context/game-context";
import { useCurrentBlockTimestamp, useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { type ChainTick, useNativeRevision, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useAccountAddress } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { requestOrderAt } from "@/three/scenes/worldmap-order-request";
import { words } from "@/ui/design-system/kit/words";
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
import { useOrderAt } from "./hud/army-order";
import { type DockArmy, useDockArmies } from "./hud/dock-armies";
import { useApproachTile } from "./sites/approach";
import { type OwnSpireView, spireScreen, type SpireWay } from "./spire-screen";
import { useFrameSheet } from "./use-frame-sheet";
import { playOnApplied } from "@/audio/sound-cues";

const SPIRE_MODELS = [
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
  "HomeAspect",
  "ExpeditionSpire",
] as const;

type Spire = ExpeditionSpireView;

export const useSelectedSpire = (): Spire | null => {
  const { isMapView } = useQuery();
  const selected = useUIStore((state) => state.selectedHex);
  const viewer = useAccountAddress();
  const select = useCallback(
    (store: NativeFactStore, { blockTimestamp }: ChainTick) =>
      isMapView && selected
        ? (expeditionSpireAt(store, configManager.getActiveGameId(), selected, blockTimestamp, viewer) ?? null)
        : null,
    [isMapView, selected, viewer],
  );
  return useTickSelection(SELECTED_SPIRE_MODELS, select);
};

export const useArmySpire = (explorerId: number): (() => void) | null => {
  const { isMapView } = useQuery();
  const select = useCallback(
    (store: NativeFactStore, { blockTimestamp }: ChainTick) =>
      isMapView ? (armyAtItsSpire(store, configManager.getActiveGameId(), explorerId, blockTimestamp) ?? null) : null,
    [isMapView, explorerId],
  );
  const spire = useTickSelection(SPIRE_MODELS, select);
  if (!spire) return null;
  return () =>
    useUIStore.getState().selectOnMap({ kind: "army", entityId: explorerId, tile: { col: spire.col, row: spire.row } });
};

export const RealmSpireSheet = ({ spire, onClose }: { spire: Spire; onClose: () => void }) => {
  const own = isViewerOwner(spire.realm.owner, useAccountAddress());
  return own ? <OwnSpire spire={spire} onClose={onClose} /> : <SpireSheet own={null} onClose={onClose} />;
};

const SpireSheet = ({ own, onClose }: { own: OwnSpireView | null; onClose: () => void }) => {
  useFrameSheet({ label: words.spire.title, close: onClose, build: (space) => spireScreen(own, onClose, space) });
  return null;
};

const OwnSpire = ({ spire, onClose }: { spire: Spire; onClose: () => void }) => {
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
  const sourceDepth = spire.targetDepth - 1;
  const depthNow = actor?.ethereal ?? sourceDepth;
  const beside = position !== undefined && depthNow === sourceDepth && isAtExpeditionSpire(spire, position);
  const approach = useOrderAt(useApproachTile(spire, actor !== undefined && depthNow === sourceDepth && !beside));

  const sharedDeep = hasSharedDeep(store, gameId);
  const depths = [spire.targetDepth].filter((depth) => depth <= spire.deepest);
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
  const wayDown = (depth: SpireWay["depth"]): SpireWay => {
    if (!actor || !position || !beside) return { depth, why: null, open: false };
    if (depth === DEEP_DEPTH && sharedDeep) {
      if (!isWayDownOpen(store, gameId, spire.realm.entity_id, proven))
        return { depth, why: words.deep.wayDownClosed, open: false };
      const block = readDeepOrderBlock(store, gameId, proven);
      return {
        depth,
        why:
          block === "syncing"
            ? words.deep.syncing
            : block === "settling"
              ? words.deep.spireSettling
              : words.deep.wayDownOpen,
        open: block !== "syncing",
      };
    }
    return { depth, why: null, open: true };
  };

  const [failed, setFailed] = useState<{ context: string; failure: ActionFailure } | null>(null);
  const failureContext = `${actor?.explorerId ?? ""}:${spire.col},${spire.row}:${spire.targetDepth}`;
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
  const awayLine = (army: DockArmy): string | undefined => {
    if (depthNow !== sourceDepth) return words.spire.inDepth(army.label, layerName(depthNow));
    return beside ? undefined : words.spire.away(army.label);
  };
  const view: OwnSpireView = {
    gateLine: gate && words.deep.todayGate(aspectName(gate.aspect)),
    army: actor && {
      art: actor.art,
      label: actor.label,
      stamina: stamina ? `${stamina.held} / ${stamina.need}` : undefined,
    },
    awayLine: actor && awayLine(actor),
    approach: approach
      ? {
          prices: [
            { of: "stamina", amount: approach.stamina.cost },
            { of: "wheat", amount: approach.wheat.cost },
          ],
          go: () => requestOrderAt(approach.target),
        }
      : undefined,
    ways: depthNow === sourceDepth ? depths.map(wayDown) : [],
    entering,
    failure,
    commits:
      actor && beside
        ? words.spire.commits(actor.label, words.dayLeft(expeditionDayEndsAt(rules, now) - now).reading)
        : undefined,
    enter: (depth) => actor && enter(actor, depth),
  };
  return <SpireSheet own={view} onClose={onClose} />;
};
