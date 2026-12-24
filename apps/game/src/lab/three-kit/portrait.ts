import { gloryTiers } from "@bibliothecadao/types";

import type { PartSamples } from "./gallery";

export const portraitSamples: PartSamples = ({ kit, iconUrl, pictureUrl }) => {
  const corner = { iconUrl, label: "In a corner", size: 20 } as const;
  return [
    kit.portrait(pictureUrl, false),
    kit.portrait(pictureUrl, true, 48),
    kit.portrait(null, false, 48),
    kit.portrait(null, false, 48, { initial: "R" }),
    kit.portrait(pictureUrl, false, 48, { side: "foe" }),
    kit.portrait(pictureUrl, false, 48, { side: "own", faded: true }),
    kit.portrait(pictureUrl, false, 48, { marks: { bottomRight: corner } }),
    kit.portrait(pictureUrl, true, 48, {
      marks: { topLeft: corner, bottomRight: { ...corner, tint: "gold" } },
    }),
    kit.portrait(pictureUrl, false, 48, { press: () => undefined, label: "Not chosen", chosen: false }),
    kit.portrait(pictureUrl, false, 48, { press: () => undefined, label: "Chosen", chosen: true }),
    kit.portrait(pictureUrl, false, 48, { tip: kit.tip({ title: "What it says" }), label: "It says more" }),
    ...[32, 62].flatMap((size) =>
      (["none", ...gloryTiers.map(({ id }) => id)] as const).map((rank) =>
        kit.portrait(pictureUrl, false, size, { rank, room: size * 2 }),
      ),
    ),
  ];
};
