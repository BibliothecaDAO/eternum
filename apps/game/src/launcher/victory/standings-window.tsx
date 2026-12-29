import type { BlitzPlace } from "@bibliothecadao/eternum";
import { formatExact, formatOrdinal } from "@bibliothecadao/types";

import { usePlayerNames } from "@/hooks/use-player-profile";
import { faceOf } from "../season/player-face";
import { usePlayerLink } from "@/shell/profile/player-route";
import { listRow, TONE, TYPE } from "@/three/ui/ui-kit";
import { text } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { rankedPortrait, ROW_FACE } from "../ranked-portrait";
import { useSeasonRanks } from "../season-ranks";
import { windowBanner, smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";

const PLACE_WIDTH = 34;

interface StandingsWindowProps {
  places: readonly BlitzPlace[];
  own: bigint | null;
  onClose: () => void;
}

export const StandingsWindow = ({ places, own, onClose }: StandingsWindowProps) => {
  const names = usePlayerNames();
  const rankOf = useSeasonRanks();
  const playerLink = usePlayerLink(null);
  useSmallWindow(
    smallWindow({
      banner: windowBanner("winter-fortress", "victory"),
      title: words.app.results,
      close: onClose,
      body: (_width, _height, phone) =>
        places.map(({ player, points, place }) => {
          const account = `0x${player.toString(16)}`;
          const { name, portraitUrl } = faceOf(names, account);
          return listRow({
            key: account,
            lead: [
              text(formatOrdinal(place), TYPE.strong, TONE.gold, { width: PLACE_WIDTH, lines: 1 }),
              rankedPortrait(
                { portraitUrl, own: player === own, rank: rankOf(account) },
                ROW_FACE[phone ? "phone" : "desktop"],
              ),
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
