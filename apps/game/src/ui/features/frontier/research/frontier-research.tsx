import { useState } from "react";

import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { words } from "@/ui/design-system/kit/words";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import type { TroopType } from "@bibliothecadao/types";

import { useFrameSheet } from "../use-frame-sheet";
import { useResearchActions } from "./research-actions";
import { useResearchTree } from "./research-facts";
import { researchScreen, type ResearchView } from "./research-screen";

export const FrontierResearch = ({
  realm,
  pick,
  onClose,
}: {
  realm: NativeRows["Structure"];
  pick?: string;
  onClose: () => void;
}) => {
  const nodes = useResearchTree(realm)?.nodes ?? null;
  const [picked, setPicked] = useState<string | null>(pick ?? null);
  const actions = useResearchActions(realm, setPicked);
  useResearchSheet({
    nodes,
    picked,
    openedOn: pick,
    castleLevel: realm.base.level,
    sending: actions.sending,
    fixFor: (need, node) => actions.fixFor(need, node, nodes ?? []),
    perHour: actions.perHour,
    pick: setPicked,
    research: actions.research,
    close: onClose,
  });
  return null;
};

export const useResearchSheet = (given: Omit<ResearchView, "troop" | "pickTroop">): void => {
  const desktop = useHudLayout() === "desktop";
  const level = given.nodes?.find(({ key }) => key === given.picked)?.level;
  const choosing = `${given.picked}:${level}`;
  const [choice, setChoice] = useState<{ choosing: string; troop: TroopType } | null>(null);
  const troop = choice?.choosing === choosing ? choice.troop : null;
  const pickTroop = (picked: TroopType) => setChoice({ choosing, troop: picked });
  const view: ResearchView = { ...given, troop, pickTroop };
  useFrameSheet({
    label: words.research,
    place: "page",
    size: desktop ? "wide" : "tall",
    close: given.close,
    build: (space) => researchScreen(view, space),
  });
};
