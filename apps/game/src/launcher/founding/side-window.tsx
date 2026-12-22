import { aspectName } from "@bibliothecadao/types";
import { canonicalRealm } from "@bibliothecadao/eternum";

import { button, read, TONE, TYPE } from "@/three/ui/ui-kit";
import { text } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { aspectOfOrder } from "@/ui/features/game-entry/aspect-offer";
import { type SeasonSide, sideAspect } from "@/ui/features/game-entry/season-side";

import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";

interface SideWindowProps {
  side: SeasonSide;
  realmId: number;
  onPlayRealm: () => void;
  onJoinFree: () => void;
}

export const SideWindow = ({ side, realmId, onPlayRealm, onJoinFree }: SideWindowProps) => {
  const aspect = aspectName(sideAspect(side));
  const realms = aspectName(aspectOfOrder(canonicalRealm(realmId).order));
  const sender = side.kind === "invited" ? side.offer.sender : null;
  const apart = side.kind === "invited" ? ` ${words.realmSide.apart(sender)}` : "";
  useSmallWindow(
    smallWindow({
      title: words.aspectStep.title,
      close: onPlayRealm,
      body: () => [
        text(
          side.kind === "kept" ? words.realmSide.kept(aspect, realms) : words.realmSide.invited(sender, aspect, realms),
          TYPE.body,
          TONE.ink,
        ),
        button(words.realmSide.playRealm, onPlayRealm, { kind: "primary" }),
        read(`${words.realmSide.keeps}${apart}`),
        button(words.launcherFounding.freeRealm, onJoinFree),
        read(words.realmSide.loses),
      ],
    }),
  );
  return null;
};
