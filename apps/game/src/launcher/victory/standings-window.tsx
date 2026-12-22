import type { BlitzPlace } from "@bibliothecadao/eternum";
import { formatExact, formatOrdinal } from "@bibliothecadao/types";

import { usePlayerNames } from "@/hooks/use-player-profile";
import { usePlayerLink } from "@/shell/profile/player-route";
import { button, listRow, TONE, TYPE } from "@/three/ui/ui-kit";
import { text } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";

interface StandingsWindowProps {
  places: readonly BlitzPlace[];
  own: bigint | null;
  onClose: () => void;
}

export const StandingsWindow = ({ places, own, onClose }: StandingsWindowProps) => {
  const names = usePlayerNames();
  const playerLink = usePlayerLink();
  useSmallWindow(
    smallWindow({
      title: words.app.results,
      close: onClose,
      body: () =>
        places.map(({ player, points, place }) => {
          const account = `0x${player.toString(16)}`;
          return listRow({
            key: account,
            title: names.reading(account).text,
            detail: `${formatExact(points)} ${words.result.points}`,
            end: [text(formatOrdinal(place), TYPE.strong, TONE.gold)],
            chosen: player === own,
            press: playerLink(account),
          });
        }),
      actions: [button(words.close, onClose)],
    }),
  );
  return null;
};
