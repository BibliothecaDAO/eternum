import { useCallback, useEffect, useRef, useState } from "react";
import { deepDayAt, deepGateTiles, isSpireOpen, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { SLOT_MODELS } from "@bibliothecadao/eternum/troop-stamina";
import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { type ChainTick, useNativeRevision, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useAccountAddress } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { requestOrderAt } from "@/three/scenes/worldmap-order-request";
import { requestCoveredPlacesView } from "@/three/scenes/worldmap-place-request";
import { words } from "@/ui/design-system/kit/words";
import { type ActionFailure, actionFailure } from "@/ui/features/event-feed/notify";
import {
  armyRealmSpire,
  DEEP_DEPTH,
  configManager,
  entityMapPosition,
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
import { useFrameForm } from "./frame/use-frame";
import { useOrderAt } from "./hud/army-order";
import { type DockArmy, useDockArmies } from "./hud/dock-armies";
import { useApproachTile } from "./sites/approach";
import { type OwnSpireView, spireName, spireScreen, type SpireWay } from "./spire-screen";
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

const ANSWERS_AFTER_MS = 500;

export const useAnswersSoon = (asked: string | null): boolean => {
  const [answered, setAnswered] = useState<string | null>(null);
  useEffect(() => {
    const soon = setTimeout(() => setAnswered(asked), ANSWERS_AFTER_MS);
    return () => clearTimeout(soon);
  }, [asked]);
  return asked !== null && answered === asked;
};

const readWayDown = (store: NativeFactStore, spire: Spire, depth: SpireWay["depth"], proven: number): SpireWay => {
  const gameId = configManager.getActiveGameId();
  if (!isSpireOpen(store, spire, proven)) return { depth, why: words.deep.wayDownClosed, open: false };
  if (depth !== DEEP_DEPTH || !hasSharedDeep(store, gameId)) return { depth, why: null, open: true };
  const block = readDeepOrderBlock(store, gameId, proven);
  if (block === "syncing") return { depth, why: words.deep.syncing, open: false };
  return { depth, why: block === "settling" ? words.deep.spireSettling : words.deep.wayDownOpen, open: true };
};

interface ArmyWayDown {
  spire: Spire;
  isBeside: boolean;
  isOpen: boolean;
}

const readArmyWayDown = (store: NativeFactStore, explorerId: number, tick: ChainTick): ArmyWayDown | null => {
  const gameId = configManager.getActiveGameId();
  const spire = armyRealmSpire(store, gameId, explorerId, tick.blockTimestamp);
  if (!spire || spire.targetDepth > spire.deepest) return null;
  return {
    spire,
    isBeside: isAtExpeditionSpire(spire, entityMapPosition(store, gameId, explorerId)),
    isOpen: readWayDown(store, spire, spire.targetDepth, tick.defaultTick).open,
  };
};

export const useArmyWayDown = (explorerId: number | null): ArmyWayDown | null => {
  const { isMapView } = useQuery();
  const select = useCallback(
    (store: NativeFactStore, tick: ChainTick) =>
      isMapView && explorerId !== null ? readArmyWayDown(store, explorerId, tick) : null,
    [isMapView, explorerId],
  );
  return useTickSelection(SPIRE_MODELS, select);
};

export const useEnterSpire = (armyId: number | null, spire: Spire | null) => {
  const { setup, account } = useGame();
  const [failed, setFailed] = useState<{ context: string; failure: ActionFailure } | null>(null);
  const context = `${armyId ?? ""}:${spire?.col},${spire?.row}:${spire?.targetDepth}`;
  const enter = (explorerId: number, depth: number) => {
    setFailed(null);
    return sendOnce("army", explorerId, { order: "move", keepCardOnFailure: true }, () =>
      setup.systemCalls.enter_depth({ signer: account.account as unknown as Account, explorerId, depth }),
    )
      .then(playOnApplied("spire.enter"))
      .catch((error: unknown) => {
        setFailed({ context, failure: actionFailure(error, words.spire.enterFailed) });
      });
  };
  return {
    enter,
    entering: useInFlight("army", armyId) !== undefined,
    failure: failed?.context === context ? failed.failure : null,
  };
};

export const RealmSpireSheet = ({ spire, onClose }: { spire: Spire; onClose: () => void }) => {
  const own = isViewerOwner(spire.realm.owner, useAccountAddress());
  return own ? <OwnSpire spire={spire} onClose={onClose} /> : <SpireSheet own={null} onClose={onClose} />;
};

const SpireSheet = ({ own, onClose }: { own: OwnSpireView | null; onClose: () => void }) => {
  useFrameSheet({ label: spireName(own?.leadsTo), close: onClose, build: (space) => spireScreen(own, onClose, space) });
  return null;
};

const useSpireSeenAboveTheCard = ({ col, row }: Spire, army: { x: number; y: number } | undefined) => {
  const isPhone = useFrameForm() !== "desktop";
  const seen = useRef([{ col, row }, ...(army ? [{ col: army.x, row: army.y }] : [])]);
  useEffect(() => {
    if (isPhone) requestCoveredPlacesView(seen.current);
  }, [isPhone]);
};

const OwnSpire = ({ spire, onClose }: { spire: Spire; onClose: () => void }) => {
  const { store } = useGame().setup;
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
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
  const leadsTo = spire.targetDepth <= spire.deepest ? spire.targetDepth : undefined;
  const deepOffered = sharedDeep && leadsTo === DEEP_DEPTH;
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
    return readWayDown(store, spire, depth, proven);
  };

  useSpireSeenAboveTheCard(spire, beside ? position : undefined);
  const { enter, entering, failure } = useEnterSpire(actor?.explorerId ?? null, spire);

  const answers = useAnswersSoon(layerName(spire.targetDepth));
  const stamina = actor?.stamina && formatHeldAgainst(actor.stamina.current, actor.stamina.max);
  const awayLine = (army: DockArmy): string | undefined => {
    if (depthNow !== sourceDepth) return words.spire.inDepth(army.label, layerName(depthNow));
    return beside ? undefined : words.spire.away(army.label);
  };
  const view: OwnSpireView = {
    gateLine: gate && words.deep.landing(aspectName(gate.aspect)),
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
    leadsTo,
    way: leadsTo !== undefined && depthNow === sourceDepth ? wayDown(leadsTo) : undefined,
    entering,
    failure,
    isBeside: beside,
    answers,
    enter: (depth) => answers && actor && enter(actor.explorerId, depth),
  };
  return <SpireSheet own={view} onClose={onClose} />;
};
