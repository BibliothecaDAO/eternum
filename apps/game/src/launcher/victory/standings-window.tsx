import type { BlitzPlace } from "@bibliothecadao/eternum";
import { formatExact, formatOrdinal } from "@bibliothecadao/types";

import { usePlayerNames } from "@/hooks/use-player-profile";
import { faceOf } from "../season/player-face";
import { usePlayerLink } from "@/shell/profile/player-route";
import { listRow, portrait, TONE, TYPE } from "@/three/ui/ui-kit";
import { text } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";

const PLACE_WIDTH = 34;
const FACE = 36;

interface StandingsWindowProps {
  places: readonly BlitzPlace[];
  own: bigint | null;
  onClose: () => void;
}

export const StandingsWindow = ({ places, own, onClose }: StandingsWindowProps) => {
  const names = usePlayerNames();
  const playerLink = usePlayerLink(null);
  useSmallWindow(
    smallWindow({
      title: words.app.results,
      close: onClose,
      body: () =>
        places.map(({ player, points, place }) => {
          const account = `0x${player.toString(16)}`;
          const { name, portraitUrl } = faceOf(names, account);
          return listRow({
            key: account,
            lead: [
              text(formatOrdinal(place), TYPE.strong, TONE.gold, { width: PLACE_WIDTH, lines: 1 }),
              portrait(portraitUrl, player === own, FACE),
            ],
            title: name,
            end: [text(`${formatExact(points)} ${words.result.points}`, TYPE.strong, TONE.ink, { lines: 1 })],
            chosen: player === own,
            press: playerLink(account),
          });
        }),
    }),
  );
  return null;
};
