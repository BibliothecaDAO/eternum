import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import type { GalleryStand, PartSamples } from "./gallery";

const tabsSample = ({ kit, iconUrl, hold, width, phone }: GalleryStand) => {
  const [board, showBoard] = hold<string>("board", "first");
  const [shelf, showShelf] = hold<string>("shelf", "first");
  return column(
    [
      kit.tabs({
        phone,
        label: "Boards",
        chosen: board,
        choose: showBoard,
        choices: [
          { key: "first", label: words.season.allPlayers, iconUrl, narrow: true },
          { key: "second", label: "Second", iconUrl, tint: "good" },
          { key: "third", label: "Third", iconUrl, badge: { word: "3" } },
          { key: "fourth", label: "Fourth", iconUrl },
          { key: "fifth", label: "Fifth", iconUrl, disabled: true },
        ],
      }),
      kit.tabs({
        phone,
        label: "Shelves",
        chosen: shelf,
        choose: showShelf,
        choices: [
          { key: "first", label: "First" },
          { key: "second", label: "Second" },
          { key: "third", label: "Third" },
        ],
      }),
    ],
    { width, gap: 12 },
  );
};

export const tabsSamples: PartSamples = (stand) => [tabsSample(stand)];
