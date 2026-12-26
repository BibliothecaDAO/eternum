import { image } from "@/three/ui/ui-node";

import type { GalleryStand, PartSamples } from "./gallery";

const shelfSample = (count: number, { kit, pictureUrl, iconUrl, hold, width }: GalleryStand) => {
  const [chosen, choose] = hold(`shelf-${count}`, Math.floor(count / 2));
  return kit.shelf({
    key: `shelf-${count}`,
    label: `A shelf of ${count}`,
    width,
    gap: 6,
    inSight: 6,
    count,
    chosen,
    cards: (cardWidth) =>
      Array.from({ length: count }, (_, index) =>
        kit.panel({
          key: `card-${index}`,
          face: index === chosen ? "lit" : "bare",
          width: cardWidth,
          height: 64,
          align: "center",
          justify: "center",
          label: `Card ${index + 1}`,
          press: () => choose(index),
          body: [image(index % 3 === 0 ? iconUrl : pictureUrl, 40)],
        }),
      ),
  });
};

export const shelfSamples: PartSamples = (stand) => [shelfSample(4, stand), shelfSample(30, stand)];
