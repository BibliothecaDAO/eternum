import { posterCardSize, type PosterSheetCut } from "@/three/ui/parts/poster";

import type { GalleryStand, PartSamples } from "./gallery";

const placeOf = (iconUrl: string, rank: number) => ({
  key: `Player ${rank}`,
  rank,
  title: `Player ${rank}`,
  tint: "ink" as const,
  own: rank === 2,
  face: rank === 3 ? { iconUrl } : { portraitUrl: null },
  figures: [
    { iconUrl, value: "1,200" },
    { iconUrl, value: "300", tint: "gold" as const },
  ],
});

const lineOf = (iconUrl: string, rank: number) => ({
  key: `Side ${rank}`,
  iconUrl,
  title: `Side ${rank}`,
  tint: "good" as const,
  own: rank === 1,
  figure: { iconUrl, value: "4,800" },
});

const tileOf = (iconUrl: string, caption: string) => ({ iconUrl, value: "128", caption });

const sampleCards = ({ kit, iconUrl }: GalleryStand, cut: PosterSheetCut) => {
  const poster = kit.posterAt(cut, posterCardSize(cut));
  const tiles = ["Won", "Lost", "Walked", "Found"].map((caption) => tileOf(iconUrl, caption));
  return [
    poster.card({
      title: "A face and a rank",
      light: "bright",
      own: true,
      body: [
        poster.face(null, iconUrl),
        poster.rank("#2"),
        poster.line("of 480 players"),
        poster.named("Its name", "good"),
        poster.award({ iconUrl, value: "300", tint: "gold" }),
      ],
    }),
    poster.card({
      title: "Places held together",
      light: "soft",
      held: true,
      body: [
        poster.motto("Player 1", "good", "came first"),
        poster.places([1, 2, 3].map((rank) => placeOf(iconUrl, rank))),
      ],
    }),
    poster.card({
      title: "A total and tiles",
      light: "faint",
      body: [poster.total("24", "in all"), poster.tiles(tiles.slice(0, 2)), poster.award({ iconUrl, value: "Deep 9" })],
    }),
    poster.card({ title: "Tiles alone", light: "regular", body: [poster.tiles(tiles, { fills: true })] }),
  ];
};

export const posterCardSamples: PartSamples = (stand) => {
  const poster = stand.kit.posterAt("page", { width: 288, height: 420 });
  return [
    ...sampleCards(stand, "wide"),
    poster.card({
      title: "Lines",
      light: "strong",
      body: [poster.emblem(stand.iconUrl), poster.lines([1, 2, 3].map((rank) => lineOf(stand.iconUrl, rank)))],
    }),
  ];
};

export const posterSheetSamples: PartSamples = (stand) =>
  (["wide", "tall"] as const).map((cut) =>
    stand.kit.posterSheet(sampleCards(stand, cut), cut, {
      mark: { url: stand.iconUrl, shape: 1, label: "Its mark" },
      words: ["What it is of", "Where it is from"],
    }),
  );

export const litIconSamples: PartSamples = ({ kit, iconUrl }) =>
  [false, true].map((strong) => kit.litIcon(iconUrl, strong));

export const storyTicksSamples: PartSamples = ({ kit, width }) => [
  { ...kit.storyTicks(4, 1, "The second of four"), width },
];
