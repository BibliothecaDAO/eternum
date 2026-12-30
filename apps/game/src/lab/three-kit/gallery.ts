import type { kitOf } from "@/three/ui/ui-kit";
import type { UiLook } from "@/three/ui/ui-look";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { badgeSamples } from "./badge";
import {
  buttonSamples,
  emptyStateSamples,
  iconButtonSamples,
  loadingRowsSamples,
  panelSamples,
  readSamples,
  ruledSamples,
  ruleSamples,
  tipSamples,
} from "./basics";
import { chipSamples } from "./chip";
import { codeBoxesSamples, sizeRowSamples, typingFieldSamples } from "./fields";
import { figureSamples } from "./figure";
import { listRowSamples, listSamples } from "./list";
import { markSamples, turnSignSamples } from "./mark";
import { nameSamples } from "./name";
import { shelfSamples } from "./shelf";
import { tabsSamples } from "./tabs";
import { chatFrameSamples, confirmSamples, frameSamples, messageCardSamples } from "./windows";
import { barSamples } from "./bar";
import { hexagonSamples } from "./hexagon";
import { mapLabelSamples } from "./map-label";
import { mapMarkSamples } from "./map-mark";
import { switchSamples } from "./switch";
import { bigButtonSamples, bigTitleSamples, shadeSamples } from "./over-scene";
import { priceSamples } from "./price";
import { placeBarSamples } from "./place-bar";
import { noticeSamples } from "./notice";
import { menuSamples } from "./menu";
import { treeSamples } from "./tree";
import { paragraphSamples } from "./paragraph";
import { floatingSamples } from "./floating";
import { cardGridSamples, cardSamples } from "./card";
import { paneGroupSamples, paneLineSamples } from "./pane";
import { portraitSamples } from "./portrait";
import { quoteSamples, speechSamples } from "./speech";

type Kit = ReturnType<typeof kitOf>;

export interface GalleryStand {
  kit: Kit;
  look: UiLook;
  iconUrl: string;
  pictureUrl: string;
  width: number;
  phone: boolean;
  hold: <Value>(key: string, first: Value) => [value: Value, set: (value: Value) => void];
}

export type PartSamples = (stand: GalleryStand) => readonly UiNode[];

const GALLERY = {
  read: readSamples,
  button: buttonSamples,
  iconButton: iconButtonSamples,
  chip: chipSamples,
  badge: badgeSamples,
  mark: markSamples,
  turnSign: turnSignSamples,
  portrait: portraitSamples,
  figure: figureSamples,
  bar: barSamples,
  hexagon: hexagonSamples,
  mapMark: mapMarkSamples,
  mapLabel: mapLabelSamples,
  switch: switchSamples,
  price: priceSamples,
  placeBar: placeBarSamples,
  bigButton: bigButtonSamples,
  shade: shadeSamples,
  bigTitle: bigTitleSamples,
  notice: noticeSamples,
  name: nameSamples,
  rule: ruleSamples,
  ruled: ruledSamples,
  typingField: typingFieldSamples,
  codeBoxes: codeBoxesSamples,
  sizeRow: sizeRowSamples,
  tabs: tabsSamples,
  shelf: shelfSamples,
  list: listSamples,
  listRow: listRowSamples,
  card: cardSamples,
  cardGrid: cardGridSamples,
  floating: floatingSamples,
  paragraph: paragraphSamples,
  tree: treeSamples,
  menu: menuSamples,
  panel: panelSamples,
  chatFrame: chatFrameSamples,
  quote: quoteSamples,
  speech: speechSamples,
  paneLine: paneLineSamples,
  paneGroup: paneGroupSamples,
  frame: frameSamples,
  titleRow: ({ kit, width, phone }) => [kit.titleRow({ title: "Camp", width, phone })],
  banner: ({ kit, width, iconUrl }) => [
    kit.banner({ artUrl: iconUrl, title: "North", eyebrow: "East", width, height: 100 }),
  ],
  confirm: confirmSamples,
  messageCard: messageCardSamples,
  tip: tipSamples,
  loadingRows: loadingRowsSamples,
  emptyState: emptyStateSamples,
} satisfies Record<Exclude<keyof Kit, "viewStyle" | "outlined">, PartSamples>;

const SIDE = 16;
const WIDEST_SAMPLE = 420;

export const galleryScreen = (
  stand: Omit<GalleryStand, "width">,
  { width, height }: { width: number; height: number },
): UiBox => {
  const { kit, look } = stand;
  const sampleWidth = Math.min(WIDEST_SAMPLE, width - 2 * SIDE);
  return column(
    Object.entries<PartSamples>(GALLERY).map(([part, samplesOf]) =>
      column(
        [
          text(part, look.type.heading, look.tone.accent, { element: { tag: "h2" } }),
          kit.rule(),
          row(samplesOf({ ...stand, width: sampleWidth }), { gap: 12, wrap: true, align: "center" }),
        ],
        { gap: 12, element: { tag: "section", label: part, attributes: { "data-part": part } } },
      ),
    ),
    { key: "gallery", width, height, gap: 32, pad: [24, SIDE, 48, SIDE], scroll: {} },
  );
};
