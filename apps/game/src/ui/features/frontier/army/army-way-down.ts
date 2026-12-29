import { useEffect, useLayoutEffect, useRef } from "react";

import { useArmyKeyStore } from "@/three/map-plates/army-key";
import { requestPlaceView } from "@/three/scenes/worldmap-place-request";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { layerName } from "@bibliothecadao/types";

import { reachMark } from "../depth-art";
import { useAnswersSoon, useArmyWayDown, useEnterSpire, useSelectedSpire } from "../spire-card";

export const useShowSpire = (explorerId: number | null): (() => void) | null => {
  const way = useArmyWayDown(explorerId);
  if (!way || way.isBeside) return null;
  const { col, row } = way.spire;
  return () => requestPlaceView({ col, row });
};

export const showSpireButton = (look: HudLook, press: () => void, grow?: number): UiBox =>
  kitOf(look).button(words.spire.show, press, {
    kind: "quiet",
    iconUrl: iconUrl("spire"),
    spoken: words.spire.show,
    grow,
  });

export const useEnterOnTheMap = (explorerId: number | null, look: HudLook): void => {
  const way = useArmyWayDown(explorerId);
  const { enter, entering, failure } = useEnterSpire(explorerId, way?.spire ?? null);
  const isCardOpen = useSelectedSpire() !== null;
  const isOffered = way !== null && way.isBeside && way.isOpen && !isCardOpen;
  const depth = way?.spire.targetDepth;
  const answers = useAnswersSoon(isOffered ? `${explorerId}:${depth}` : null);
  const press = useRef(() => {});
  useLayoutEffect(() => {
    press.current = () => {
      if (answers && explorerId !== null && depth !== undefined) void enter(explorerId, depth);
    };
  });
  const armyId = isOffered ? explorerId : null;
  const refusal = failure?.reason;
  useEffect(() => {
    if (armyId === null || depth === undefined) return;
    const piece = enterKey(
      look,
      { layer: layerName(depth), icon: iconUrl(reachMark(depth)), answers, entering, refusal },
      () => press.current(),
    );
    useArmyKeyStore.setState({ key: { armyId, piece } });
    return () => useArmyKeyStore.setState({ key: null });
  }, [armyId, depth, answers, entering, refusal, look]);
};

interface EnterKeyView {
  layer: string;
  icon: string;
  answers: boolean;
  entering: boolean;
  refusal: string | undefined;
}

const enterKey = (
  look: HudLook,
  { layer, icon, answers, entering, refusal }: EnterKeyView,
  press: () => void,
): UiBox => {
  const { mapLabel, read, button } = kitOf(look);
  const label = words.spire.enterLayer(layer);
  const said =
    refusal === undefined
      ? mapLabel.message([read(words.spire.cannotComeBack, { lines: 1, style: look.type.body, color: look.tone.ink })])
      : mapLabel.refusal(refusal);
  return column(
    [
      {
        ...said,
        element: {
          tag: "p",
          attributes: {
            "data-way-down": layer,
            "data-answers": String(answers),
            ...(refusal !== undefined && { role: "alert" }),
          },
        },
      },
      button(label, press, {
        kind: "crossing",
        iconUrl: icon,
        spoken: label,
        busy: entering ? words.onItsWay : undefined,
      }),
    ],
    { align: "center", gap: 4 },
  );
};
