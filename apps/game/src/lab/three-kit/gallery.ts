import type { kitOf } from "@/three/ui/ui-kit";
import type { UiLook } from "@/three/ui/ui-look";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { badgeSamples } from "./badge";
import {
  buttonSamples,
  emptyStateSamples,
  failureSamples,
  iconButtonSamples,
  loadingRowsSamples,
  panelSamples,
  readSamples,
  ruleSamples,
  textLinkSamples,
  tipSamples,
} from "./basics";
import { chipSamples } from "./chip";
import { amountFieldSamples, codeBoxesSamples, slideSamples, typingFieldSamples } from "./fields";
import { figureSamples } from "./figure";
import { listRowSamples, listSamples } from "./list";
import { markSamples } from "./mark";
import { medallionSamples } from "./medallion";
import { signpostSamples } from "./signpost";
import { nameSamples } from "./name";
import { tabsSamples } from "./tabs";
import { frameSamples } from "./windows";
import { barSamples } from "./bar";
import { hexagonSamples } from "./hexagon";
import { mapLabelSamples } from "./map-label";
import { mapMarkSamples } from "./map-mark";
import { switchSamples } from "./switch";
import { bigButtonSamples, bigTitleSamples, placeTitleSamples, shadeSamples } from "./over-scene";
import { priceSamples } from "./price";
import { noticeSamples } from "./notice";
import { menuSamples } from "./menu";
import { bulletsSamples } from "./bullets";
import { paragraphSamples } from "./paragraph";
import { plateSamples } from "./plate";
import { floatingSamples } from "./floating";
import { risingSamples } from "./rising";
import { artSamples } from "./art";
import { cardGridSamples, cardSamples } from "./card";
import { doorPageSamples, pageSamples } from "./page";
import { litIconSamples, posterCardSamples, posterSheetSamples, storyTicksSamples } from "./poster";
import { portraitSamples } from "./portrait";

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
  textLink: textLinkSamples,
  chip: chipSamples,
  badge: badgeSamples,
  mark: markSamples,
  medallion: medallionSamples,
  signpost: signpostSamples,
  portrait: portraitSamples,
  figure: figureSamples,
  bar: barSamples,
  hexagon: hexagonSamples,
  mapMark: mapMarkSamples,
  mapLabel: mapLabelSamples,
  switch: switchSamples,
  price: priceSamples,
  bigButton: bigButtonSamples,
  shade: shadeSamples,
  placeTitle: placeTitleSamples,
  bigTitle: bigTitleSamples,
  notice: noticeSamples,
  name: nameSamples,
  rule: ruleSamples,
  typingField: typingFieldSamples,
  amountField: amountFieldSamples,
  codeBoxes: codeBoxesSamples,
  slide: slideSamples,
  tabs: tabsSamples,
  list: listSamples,
  listRow: listRowSamples,
  page: pageSamples,
  doorPage: doorPageSamples,
  art: artSamples,
  posterAt: posterCardSamples,
  posterSheet: posterSheetSamples,
  litIcon: litIconSamples,
  storyTicks: storyTicksSamples,
  card: cardSamples,
  cardGrid: cardGridSamples,
  plate: plateSamples,
  rising: risingSamples,
  floating: floatingSamples,
  paragraph: paragraphSamples,
  bullets: bulletsSamples,
  menu: menuSamples,
  panel: panelSamples,
  frame: frameSamples,
  tip: tipSamples,
  loadingRows: loadingRowsSamples,
  emptyState: emptyStateSamples,
  failure: failureSamples,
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
