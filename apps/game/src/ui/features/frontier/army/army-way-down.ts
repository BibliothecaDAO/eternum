import { requestPlaceView } from "@/three/scenes/worldmap-place-request";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { layerName } from "@bibliothecadao/types";

import { reachMark } from "../depth-art";
import { useAnswersSoon, useArmyWayDown, useEnterSpire } from "../spire-card";

export interface WayDownView {
  label: string;
  icon: IconMeaning;
  press: () => void;
  entry?: { layer: string; answers: boolean; refusal?: string; busy?: string };
}

export const useWayDownView = (explorerId: number | null): WayDownView | null => {
  const way = useArmyWayDown(explorerId);
  const { enter, entering, failure } = useEnterSpire(explorerId, way?.spire ?? null);
  const answers = useAnswersSoon(way?.isBeside && way.isOpen ? `${explorerId}:${way.spire.targetDepth}` : null);
  if (!way || explorerId === null) return null;
  const { spire, isBeside, isOpen } = way;
  if (!isBeside)
    return {
      label: words.spire.show,
      icon: "spire",
      press: () => requestPlaceView({ col: spire.col, row: spire.row }),
    };
  if (!isOpen) return null;
  const layer = layerName(spire.targetDepth);
  return {
    label: words.spire.enterLayer(layer),
    icon: reachMark(spire.targetDepth),
    press: () => {
      if (answers) void enter(explorerId, spire.targetDepth);
    },
    entry: { layer, answers, refusal: failure?.reason, busy: entering ? words.onItsWay : undefined },
  };
};

export const wayDownButton = (look: HudLook, view: WayDownView, grow?: number): UiBox =>
  kitOf(look).button(view.label, view.press, {
    kind: view.entry ? "primary" : "quiet",
    iconUrl: iconUrl(view.icon),
    spoken: view.label,
    busy: view.entry?.busy,
    grow,
  });

export const wayDownLine = (look: HudLook, { layer, answers, refusal }: NonNullable<WayDownView["entry"]>): UiNode =>
  text(refusal ?? words.spire.cannotComeBack, look.type.body, refusal === undefined ? look.tone.ink : look.tone.bad, {
    shrink: true,
    element: {
      tag: "p",
      attributes: {
        "data-way-down": layer,
        "data-answers": String(answers),
        ...(refusal !== undefined && { role: "alert" }),
      },
    },
  });
