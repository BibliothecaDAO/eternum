import type { GalleryStand, PartSamples } from "./gallery";

const LINES = Array.from({ length: 12 }, (_, index) => `Line ${index + 1} of what the page holds.`);
const press = () => {};

const sizeOf = ({ width, phone }: GalleryStand) => ({ width: phone ? width : 1200, height: phone ? 640 : 560, phone });

const footerOf = (iconUrl: string) => ({
  columns: [
    { title: "First", links: [{ word: "With an icon", href: "/one", iconUrl }] },
    { title: "Second", links: [{ word: "Without", href: "/two" }] },
  ],
  line: "The line under the links",
  follow: press,
});

export const pageSamples: PartSamples = (stand) => {
  const { kit, iconUrl } = stand;
  const size = sizeOf(stand);
  return [
    kit.page(
      { title: "A page", aside: kit.chip("Beside"), body: () => [kit.read(LINES[0]!)], footer: footerOf(iconUrl) },
      size,
    ),
    kit.page(
      {
        body: () => LINES.map((line) => kit.panel({ title: line, body: [kit.read(line)] })),
        foot: kit.button("Always in sight", press, { kind: "primary" }),
      },
      size,
    ),
  ];
};

export const doorPageSamples: PartSamples = (stand) => [
  stand.kit.doorPage(
    {
      mark: { url: stand.iconUrl, width: 1, height: 1 },
      title: "A door",
      line: "What it opens on",
      closing: { label: "Shut it", iconUrl: stand.iconUrl, close: press },
      body: () => [stand.kit.button("Go in", press, { kind: "primary" })],
    },
    sizeOf(stand),
  ),
];
