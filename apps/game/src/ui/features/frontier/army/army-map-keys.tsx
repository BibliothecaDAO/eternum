import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useGame } from "@/hooks/context/game-context";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { type MapKey, type MapKeyName, useMapKeysStore } from "@/three/map-plates/map-keys";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import {
  configManager,
  expeditionDayEndsAt,
  type ExpeditionSpireView,
  readExpeditionRules,
} from "@bibliothecadao/eternum";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { layerName } from "@bibliothecadao/types";

import { reachMark } from "../depth-art";
import { useFrameForm, useFrameLook } from "../frame/use-frame";
import { useArmyOrder } from "../hud/army-order";
import { type DockArmy, useDockArmies } from "../hud/dock-armies";
import { cannotExplore } from "../shop/held-item-press";
import { isEnteredOnTheMap, useEnterSpire, useSelectedSpire, useSpireAtArmy } from "../spire-card";
import { useArmyRefill } from "./army-refill";

const REFILL_WIDTH = 116;
const ENTER = { width: 158, height: 44 } as const;
const WARNING = { width: 248, height: 48 } as const;
const ANSWERS_AFTER_MS = 500;

export const ArmyMapKeys = ({ realm }: { realm: NativeRows["Structure"] }) => {
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const army = useDockArmies(realm).find(({ explorerId }) => explorerId === selectedId);
  const spire = useSpireAtArmy(army?.explorerId ?? null);
  if (!army) return null;
  return (
    <>
      <RefillKey army={army} />
      {spire && <SpireKey key={`${army.explorerId}:${spire.col},${spire.row}`} army={army} spire={spire} />}
    </>
  );
};

const useKeyOnTheMap = (name: MapKeyName, key: MapKey | null, says: readonly unknown[]) => {
  const stand = useMapKeysStore((state) => state.stand);
  const latest = useRef(key);
  useLayoutEffect(() => {
    latest.current = key;
  });
  const said = JSON.stringify([key !== null, ...says]);
  useEffect(() => {
    stand(name, latest.current);
  }, [name, said, stand]);
  useEffect(() => {
    return () => stand(name, null);
  }, [name, stand]);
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
  useKeyOnTheMap("refill", key, [army.explorerId, refill?.label, refill?.busy, refill?.disabled, look.phone]);
  return null;
};

type Asked = "no" | "just" | "yes";

const SpireKey = ({ army, spire }: { army: DockArmy; spire: ExpeditionSpireView }) => {
  const look = useFrameLook("frontier", useFrameForm());
  const { store } = useGame().setup;
  const now = useCurrentBlockTimestamp();
  const { enter, entering, failure } = useEnterSpire(army.explorerId, spire);
  const [asked, setAsked] = useState<Asked>("no");
  useEffect(() => {
    if (asked !== "just") return;
    const answers = setTimeout(() => setAsked("yes"), ANSWERS_AFTER_MS);
    return () => clearTimeout(answers);
  }, [asked]);
  const isOpened = useSelectedSpire() !== null;
  const rules = readExpeditionRules(store, configManager.getActiveGameId());
  if (!rules) throw new Error("A spire stands only in an expedition game");
  const { explorerId, label } = army;
  const isOnTheMap = isEnteredOnTheMap(spire);
  const tile = { col: spire.col, row: spire.row };
  const press = () => {
    if (!isOnTheMap) useUIStore.getState().selectOnMap({ kind: "army", entityId: explorerId, tile });
    else if (asked === "no") setAsked("just");
    else if (asked === "yes") {
      setAsked("no");
      void enter(explorerId, spire.targetDepth);
    }
  };
  const latestPress = useRef(press);
  useLayoutEffect(() => {
    latestPress.current = press;
  });
  const view: SpireKeyView = {
    depth: spire.targetDepth,
    asked,
    entering,
    refusal: failure?.reason,
    commits: words.spire.commits(label, words.dayLeft(expeditionDayEndsAt(rules, now) - now).reading),
    press: () => latestPress.current(),
    putBack: () => setAsked("no"),
  };
  const key = isOnTheMap || !isOpened ? { armyId: explorerId, beside: tile, piece: spireKey(view, look) } : null;
  useKeyOnTheMap("spire", key, [explorerId, view, look.phone]);
  return null;
};

interface SpireKeyView {
  depth: ExpeditionSpireView["targetDepth"];
  asked: Asked;
  entering: boolean;
  refusal: string | undefined;
  commits: string;
  press: () => void;
  putBack: () => void;
}

const spireKey = (view: SpireKeyView, look: HudLook): UiBox => {
  const { depth, asked, entering, press, putBack } = view;
  const layer = layerName(depth);
  const enterKey = kitOf(look).button(asked === "no" ? words.spire.enterLayer(layer) : words.spire.enter, press, {
    kind: "primary",
    iconUrl: iconUrl(reachMark(depth)),
    spoken: words.spire.enterLayer(layer),
    busy: entering ? words.onItsWay : undefined,
  });
  return column([warningOf(view, look), { ...enterKey, ...ENTER }], {
    width: WARNING.width,
    height: WARNING.height + ENTER.height,
    align: "center",
    justify: "end",
    gap: 2,
    untouched: true,
    element: {
      tag: "div",
      layer: asked === "no" ? undefined : { modal: false, close: putBack, closesOutside: true },
      attributes: { "data-map-key": "spire", "data-spire-depth": layer, "data-asked": asked },
    },
  });
};

const warningOf = ({ asked, commits, refusal }: SpireKeyView, look: HudLook): UiBox => {
  const { warning, refusal: refused, message } = kitOf(look).mapLabel;
  if (asked !== "no") return { ...warning(commits), element: SAID };
  if (refusal !== undefined) return refused(refusal);
  return message([kitOf(look).read(words.spire.staysUntilDayEnd, { lines: 1 })]);
};

const SAID = { tag: "span", attributes: { "data-spire-commitment": "" } } as const;
