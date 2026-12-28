import { ratePeriod } from "../deep/rate-period";
import { useSelectArmyOnMap } from "@/hooks/helpers/use-navigate";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useKept } from "@/hooks/use-kept";
import { useFallenStore } from "@/three/combat/fallen-fighters";
import { useFightHoldStore } from "@/three/combat/fight-hold";
import { useOpenFrames } from "@/ui/design-system/kit/open-frames";
import { words } from "@/ui/design-system/kit/words";
import { orderMeaning } from "@/ui/design-system/icon-meaning";
import { openArmyDeployment } from "@/ui/features/military/utils/open-army-deployment";
import type { HudStageView } from "@/three/game-ui/hud-stage-view";
import type { FigureRoll } from "@/three/ui/figure-roll";
import { canIssueOrders, useIsWatching } from "@/utils/can-issue-orders";
import { configManager, heldOaths } from "@bibliothecadao/eternum";
import { type DeepArmyLife, type NativeRows, safeInteger } from "@bibliothecadao/eternum/game-client";
import { formatAmount, formatDuration, formatShortDuration, RESOURCE_PRECISION } from "@bibliothecadao/types";
import { useEffect, useRef } from "react";

import { oathName, oathRule } from "../army/oath-details";
import { openSlotsByStamina, type SlotStart } from "../deploy/deploy-plan";
import { slotStart } from "../deploy/slot-start";
import { useOpenSlots } from "../deploy/use-deploy-plan";
import { useOpeningStore } from "../opening/opening-store";
import type { DockArmy } from "../hud/dock-armies";
import { cannotExplore } from "../shop/held-item-press";
import { REFILL_BEAT_MS, takeWellRefill } from "../sites/well-refill";
import type { ArmyView, DrainView, NamedMark, OpenSlotView, SlotView } from "./army-view";

const staminaKey = (explorerId: number): string => `stamina-${explorerId}`;

export const useArmiesBeforeBlow = (armies: readonly DockArmy[]): readonly DockArmy[] => {
  const presses = useFightHoldStore((state) => state.presses);
  const fallen = useFallenStore((state) => state.fallen);
  const shown = useRef(new Map<number, DockArmy>());
  const inTheFight = [...shown.current.values()].flatMap((army) => {
    const id = `${army.explorerId}`;
    if (fallen.includes(id)) return [army.troops === 0 ? army : { ...army, troops: 0 }];
    return presses.some(({ fighter }) => fighter === id) ? [army] : [];
  });
  const isInTheFight = new Set(inTheFight.map(({ explorerId }) => explorerId));
  const kept = [...inTheFight, ...armies.filter(({ explorerId }) => !isInTheFight.has(explorerId))].toSorted(
    (left, right) => left.number - right.number,
  );
  shown.current = new Map(kept.map((army) => [army.explorerId, army]));
  return useKept(kept, sameArmies);
};

const sameArmies = (one: readonly DockArmy[], other: readonly DockArmy[]): boolean =>
  one.length === other.length && one.every((army, index) => army === other[index]);

export const useRolledStamina = (armies: readonly DockArmy[], roll: FigureRoll): void => {
  useEffect(() => {
    for (const { explorerId, stamina } of armies) {
      const key = staminaKey(explorerId);
      if (!stamina) {
        roll.forget(key);
        continue;
      }
      const rises = stamina.current > (roll.shown(key) ?? stamina.current);
      roll.aim(key, stamina.current, { lastsMs: rises && takeWellRefill(explorerId) ? REFILL_BEAT_MS : 0 });
    }
  }, [armies, roll]);
};

const drainView = (drain: DeepArmyLife): DrainView => {
  const loss = Number(drain.lossPerTick) / RESOURCE_PRECISION;
  const period = ratePeriod(drain.tickSeconds);
  const time = formatDuration(drain.secondsLeft);
  return {
    line: words.deep.poisonPanel(loss, formatShortDuration(drain.tickSeconds), time),
    fullestFirst: [
      words.deep.poisonToken(loss, period),
      words.deep.poisonTokenShort(loss, period),
      words.deep.poisonTokenBare(loss),
    ],
  };
};

const oathMarks = (oaths: number): NamedMark[] =>
  heldOaths(oaths).map((oath) => ({
    icon: orderMeaning(oath),
    label: oathName(oath),
    tip: `${oathName(oath)}: ${oathRule(oath)}`,
  }));

const armyView = (
  army: DockArmy,
  roll: FigureRoll,
  { side, selected, oathWaiting, pick }: Pick<ArmyView, "side" | "selected" | "oathWaiting" | "pick">,
): ArmyView => {
  const stamina = army.stamina && {
    ...army.stamina,
    current: roll.shown(staminaKey(army.explorerId)) ?? army.stamina.current,
  };
  return {
    kind: "army",
    id: army.explorerId,
    label: army.label,
    number: army.number,
    icon: army.art,
    stamina,
    troops: formatAmount(army.troops),
    drain: army.drain && drainView(army.drain),
    ethereal: army.ethereal,
    side,
    selected,
    oathWaiting,
    pick,
  };
};

const useOathsWaiting = (): ((explorerId: number) => boolean) => {
  const { store } = useNativeFacts(["ArmyProgress"]);
  const gameId = configManager.getActiveGameId();
  return (explorerId) =>
    (store.get("ArmyProgress", { game_id: gameId, explorer_id: explorerId })?.oath_pick ?? 0) !== 0;
};

interface ArmySlots {
  count?: string;
  slots: (roll: FigureRoll) => readonly SlotView[];
}

export const useArmySlots = (
  realm: NativeRows["Structure"] | null,
  armies: readonly DockArmy[],
  openArmy: ((explorerId: number) => void) | undefined,
): ArmySlots | null => {
  const ordersAllowed = useUIStore(canIssueOrders);
  const watching = useIsWatching();
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const actor = useAccountStore((state) => state.account?.address ?? null);
  const openSlots = useOpenSlots(realm);
  const selectArmy = useSelectArmyOnMap();
  const oathWaiting = useOathsWaiting();
  const realmId = realm ? safeInteger(realm.entity_id) : null;
  const isDeploySheetOpen = useOpenFrames().some(({ label }) => label === words.deployWord);
  const asksToDeploy = useOpeningStore((state) => state.showing === "deploy") && !isDeploySheetOpen;
  const deploying = useInFlight("deploy", realmId ?? 0);
  if (!realm || realmId === null) return null;
  const own = actor !== null && BigInt(realm.owner) === BigInt(actor);
  const pick = openArmy ?? selectArmy;
  const held = new Set(armies.map(({ number }) => number));
  const free = ordersAllowed ? openSlotsByStamina(openSlots ?? []).filter(({ number }) => !held.has(number)) : [];
  const openSlot = (slot: SlotStart, place: number): OpenSlotView => {
    const start = slotStart(slot);
    return {
      kind: "open",
      key: `slot-${slot.slot}`,
      filling: deploying === slot.slot ? words.deploying : undefined,
      tip: start?.words,
      stamina: start?.bar,
      oaths: oathMarks(start?.oaths ?? 0),
      keptOaths: start?.oaths ?? 0,
      lit: asksToDeploy && place === 0,
      deploy: () => openArmyDeployment({ structureId: realmId, isExplorer: true, slot: slot.slot }),
    };
  };
  return {
    slots: (roll) => [
      ...armies
        .toSorted((left, right) => left.number - right.number)
        .map((army) =>
          armyView(army, roll, {
            side: own && !watching ? "own" : "none",
            selected: army.explorerId === selectedId,
            oathWaiting: oathWaiting(army.explorerId),
            pick: own ? () => pick(army.explorerId) : undefined,
          }),
        ),
      ...free.map(openSlot),
    ],
  };
};

export const stagedArmies = (slots: readonly SlotView[], armies: readonly DockArmy[]): HudStageView["slots"] => {
  const standing = new Map(armies.map((army) => [army.explorerId, army]));
  return slots.map((slot) => {
    if (slot.kind === "open") return null;
    const army = standing.get(slot.id);
    if (!army) throw new Error(`Army ${slot.id} stands in the row without its troops`);
    return {
      id: slot.id,
      category: army.troopsFact.category,
      skin: army.skin,
      tired: cannotExplore(slot),
      selected: slot.selected,
    };
  });
};
