import { aspectMeaning } from "@/ui/design-system/icon-meaning";
import { aspectName } from "@bibliothecadao/types";
import { canonicalRealm } from "@bibliothecadao/eternum";

import { button, read, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, text, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { aspectOfOrder } from "@/ui/features/game-entry/aspect-offer";
import { type SeasonSide, sideAspect } from "@/ui/features/game-entry/season-side";

import { windowBanner, smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";

const sideLine = (side: SeasonSide, aspect: string, realms: string): string => {
  if (side.kind === "picked") return words.realmSide.picked(aspect, realms);
  if (side.kind === "kept") return words.realmSide.kept(aspect, realms);
  return words.realmSide.invited(side.offer.sender, aspect, realms);
};

interface SideWindowProps {
  side: SeasonSide;
  realmId: number;
  onPlayRealm: () => void;
  onJoinFree: () => void;
}

const answer = (press: UiBox, means: string): UiBox => column([press, read(means)], { gap: 4 });

export const SideWindow = ({ side, realmId, onPlayRealm, onJoinFree }: SideWindowProps) => {
  const aspect = aspectName(sideAspect(side));
  const realms = aspectName(aspectOfOrder(canonicalRealm(realmId).order));
  const apart = side.kind === "invited" ? ` ${words.realmSide.apart(side.offer.sender)}` : "";
  useSmallWindow(
    smallWindow({
      banner: windowBanner("season-citadel", aspectMeaning(sideAspect(side))),
      title: words.aspectStep.title,
      close: onPlayRealm,
      gap: 16,
      body: () => [
        text(sideLine(side, aspect, realms), TYPE.body, TONE.ink),
        answer(button(words.realmSide.playRealm, onPlayRealm, { kind: "primary" }), `${words.realmSide.keeps}${apart}`),
        answer(button(words.launcherFounding.freeRealm, onJoinFree), words.realmSide.loses),
      ],
    }),
  );
  return null;
};
