import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useGame } from "@/hooks/context/game-context";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { type MapKey, useMapKeyStore } from "@/three/map-plates/map-keys";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { useIsSheetOpen } from "@/ui/design-system/kit/open-frames";
import { words } from "@/ui/design-system/kit/words";
import {
  configManager,
  entityMapOccupancy,
  expeditionDayEndsAt,
  type ExpeditionSpireView,
  readExpeditionRules,
} from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { layerName } from "@bibliothecadao/types";

import { reachMark } from "../depth-art";
import { useFrameForm, useFrameLook } from "../frame/use-frame";
import { useArmyOrder } from "../hud/army-order";
import { type DockArmy, useDockArmies } from "../hud/dock-armies";
import { cannotExplore } from "../shop/held-item-press";
import {
  isEnteredOnTheMap,
  useAnswersSoon,
  useEnterSpire,
  useIsWayOpen,
  useSelectedSpire,
  useSpireAtArmy,
} from "../spire-card";
import { useArmyRefill } from "./army-refill";

const POSITION_MODELS = ["TileOccupancy"] as const;
const REFILL_WIDTH = 116;
const ENTER = { width: 158, height: 44 } as const;
const WARNING = { width: 248, height: 54 } as const;

export const ArmyMapKeys = ({ realm }: { realm: NativeRows["Structure"] }) => {
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const army = useDockArmies(realm).find(({ explorerId }) => explorerId === selectedId);
  const spire = useSpireAtArmy(army?.explorerId ?? null);
  const isBoundElsewhere = useIsBoundElsewhere(army?.explorerId ?? null, spire);
  const isWayOpen = useIsWayOpen(spire);
  if (!army || isBoundElsewhere) return null;
  return spire && isWayOpen ? (
    <SpireKey key={`${army.explorerId}:${spire.col},${spire.row}`} army={army} spire={spire} />
  ) : (
    <RefillKey army={army} />
  );
};

const useIsBoundElsewhere = (armyId: number | null, spire: ExpeditionSpireView | null): boolean => {
  const picked = useUIStore((state) => state.selectedHex);
  const select = useCallback(
    (store: NativeFactStore) => {
      if (!picked || armyId === null) return false;
      const own = entityMapOccupancy(store, configManager.getActiveGameId(), armyId);
      const isOwn = picked.col === own?.col && picked.row === own.row;
      const isSpire = picked.col === spire?.col && picked.row === spire.row;
      return !isOwn && !isSpire;
    },
    [picked, armyId, spire],
  );
  return useNativeSelection(POSITION_MODELS, select);
};

const useKeyOnTheMap = (asked: MapKey | null, says: readonly unknown[]) => {
  const key = useIsSheetOpen() ? null : asked;
  const stand = useMapKeyStore((state) => state.stand);
  const latest = useRef(key);
  useLayoutEffect(() => {
    latest.current = key;
  });
  const said = JSON.stringify([key !== null, ...says]);
  useEffect(() => {
    stand(latest.current);
  }, [said, stand]);
  useEffect(() => {
    return () => stand(null);
  }, [stand]);
};

const RefillKey = ({ army }: { army: DockArmy }) => {
  const look = useFrameLook("frontier", useFrameForm());
  const refill = useArmyRefill(army);
  const hasGoal = useArmyOrder() !== null;
  const hasNextOrder = useUIStore((state) => state.entityActions.nextOrder) !== null;
  const press = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    press.current = () => refill?.press();
  });
  const isOffered = refill?.uses === true && cannotExplore(army) && !hasGoal && !hasNextOrder;
  const key = isOffered
    ? {
        armyId: army.explorerId,
        piece: {
          ...kitOf(look).button(refill.label, () => press.current(), {
            size: "small",
            iconUrl: iconUrl(shopItemMeaning(refill.item)),
            busy: refill.busy,
            disabled: refill.disabled,
          }),
          width: REFILL_WIDTH,
        },
      }
    : null;
  useKeyOnTheMap(key, [army.explorerId, refill?.label, refill?.busy, refill?.disabled, look.phone]);
  return null;
};

const SpireKey = ({ army, spire }: { army: DockArmy; spire: ExpeditionSpireView }) => {
  const look = useFrameLook("frontier", useFrameForm());
  const { store } = useGame().setup;
  const now = useCurrentBlockTimestamp();
  const { enter, entering, failure } = useEnterSpire(army.explorerId, spire);
  const [isAsked, setAsked] = useState(false);
  const answers = useAnswersSoon(isAsked);
  const isOpened = useSelectedSpire() !== null;
  const rules = readExpeditionRules(store, configManager.getActiveGameId());
  if (!rules) throw new Error("A spire stands only in an expedition game");
  const { explorerId, label } = army;
  const isOnTheMap = isEnteredOnTheMap(spire);
  const tile = { col: spire.col, row: spire.row };
  const press = () => {
    if (!isOnTheMap) useUIStore.getState().selectOnMap({ kind: "army", entityId: explorerId, tile });
    else if (!isAsked) setAsked(true);
    else if (answers) {
      setAsked(false);
      void enter(explorerId, spire.targetDepth);
    }
  };
  const latestPress = useRef(press);
  useLayoutEffect(() => {
    latestPress.current = press;
  });
  const view: SpireKeyView = {
    depth: spire.targetDepth,
    isAsked,
    answers,
    entering,
    refusal: failure?.reason,
    commits: words.spire.commits(label, words.dayLeft(expeditionDayEndsAt(rules, now) - now).reading),
    press: () => latestPress.current(),
    putBack: () => setAsked(false),
  };
  const key = isOnTheMap || !isOpened ? { armyId: explorerId, beside: tile, piece: spireKey(view, look) } : null;
  useKeyOnTheMap(key, [explorerId, view, look.phone]);
  return null;
};

interface SpireKeyView {
  depth: ExpeditionSpireView["targetDepth"];
  isAsked: boolean;
  answers: boolean;
  entering: boolean;
  refusal: string | undefined;
  commits: string;
  press: () => void;
  putBack: () => void;
}

const spireKey = (view: SpireKeyView, look: HudLook): UiBox => {
  const { depth, isAsked, answers, entering, press, putBack } = view;
  const layer = layerName(depth);
  const enterKey = kitOf(look).button(isAsked ? words.spire.enter : words.spire.enterLayer(layer), press, {
    kind: "primary",
    iconUrl: iconUrl(reachMark(depth)),
    spoken: words.spire.enterLayer(layer),
    busy: entering ? words.onItsWay : undefined,
  });
  return column([column([warningOf(view, look)], { align: "center", untouched: true }), { ...enterKey, ...ENTER }], {
    width: WARNING.width,
    height: WARNING.height + ENTER.height,
    align: "center",
    justify: "end",
    gap: 2,
    element: {
      tag: "div",
      layer: isAsked ? { modal: false, close: putBack, closesOutside: true } : undefined,
      attributes: { "data-map-key": "spire", "data-spire-depth": layer, "data-answers": String(answers) },
    },
  });
};

const warningOf = ({ isAsked, commits, refusal }: SpireKeyView, look: HudLook): UiBox => {
  const { warning, refusal: refused, message } = kitOf(look).mapLabel;
  if (isAsked) return { ...warning(commits), element: SAID };
  if (refusal !== undefined) return refused(refusal);
  return message([kitOf(look).read(words.spire.staysUntilDayEnd, { lines: 1 })]);
};

const SAID = { tag: "span", attributes: { "data-spire-commitment": "" } } as const;
