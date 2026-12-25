import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import type { Price } from "@/ui/design-system/kit/price-faces";
import { words } from "@/ui/design-system/kit/words";
import type { ActionFailure } from "@/ui/features/event-feed/notify";
import { layerName } from "@bibliothecadao/types";

import { reachMark } from "./depth-art";
import { pricesOf } from "./sites/site-card-screen";

export interface SpireWay {
  depth: 1 | 2 | 3;
  why: string | null;
  open: boolean;
}

export interface OwnSpireView {
  gateLine: string | undefined;
  army: { art: IconMeaning; label: string; stamina: string | undefined } | undefined;
  awayLine: string | undefined;
  approach: { prices: readonly Price[]; go: () => void } | undefined;
  leadsTo: SpireWay["depth"] | undefined;
  way: SpireWay | undefined;
  entering: boolean;
  failure: ActionFailure | null;
  isBeside: boolean;
  answers: boolean;
  enter: (depth: SpireWay["depth"]) => void;
}

const PICTURE = 52;
const LINE_PICTURE = 28;
const HEADING = { tag: "h2", label: words.spire.title } as const;

export const spireScreen = (own: OwnSpireView | null, close: () => void, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  return kitOf(look).frame({
    title: { spoken: words.spire.title },
    cue: [spireHead(own?.leadsTo, space)],
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "", ...(own && { "data-answers": String(own.answers) }) },
    body: [own ? ownSpire(own, look) : said(words.spire.foreign, look)],
    actions: own?.way?.open ? [enterButton(own.way, own, look)] : undefined,
  });
};

const spireHead = (leadsTo: OwnSpireView["leadsTo"], { look, width }: FrameSpace): UiBox => {
  const { type, tone } = look;
  const title = (name: string) => text(name, look.windowTitle(width), tone.ink, { lines: 1, shrink: true });
  if (leadsTo === undefined) return row([title(words.spire.title)], { grow: 1, align: "center", element: HEADING });
  return row(
    [
      image(iconUrl(reachMark(leadsTo)), PICTURE),
      column([title(layerName(leadsTo)), text(words.spire.title, type.strong, tone.muted, { lines: 1 })], {
        grow: 1,
        element: HEADING,
      }),
    ],
    { gap: 8, grow: 1, align: "center" },
  );
};

const said = (line: string, { type, tone }: HudLook, attributes?: Readonly<Record<string, string>>): UiNode =>
  text(line, type.body, tone.ink, { element: { tag: "p", attributes } });

const ownSpire = (view: OwnSpireView, look: HudLook): UiBox =>
  column(
    [
      view.way && wayLine(view.way, look),
      view.gateLine !== undefined && said(view.gateLine, look),
      view.army ? armyAt(view.army, look) : said(words.spire.pickArmy, look),
      view.awayLine !== undefined && said(view.awayLine, look),
      view.approach && approachRow(view.approach, look),
      view.failure && failureNotice(view.failure, look),
      view.isBeside && said(words.spire.commits, look, { "data-spire-commitment": "" }),
    ],
    { gap: 8 },
  );

const wayLine = ({ depth, why }: SpireWay, look: HudLook): UiBox =>
  column([why !== null && said(why, look)], {
    element: {
      tag: "div",
      attributes: { "data-spire-depth": layerName(depth), ...(why !== null && { "data-spire-why": why }) },
    },
  });

const armyAt = ({ art, label, stamina }: NonNullable<OwnSpireView["army"]>, { type, tone }: HudLook): UiBox =>
  row(
    [
      image(iconUrl(art), LINE_PICTURE),
      text(label, type.strong, tone.ink, { lines: 1, grow: 1, shrink: true }),
      stamina !== undefined && image(iconUrl("stamina"), 18),
      stamina !== undefined && text(stamina, type.strong, tone.ink, { lines: 1 }),
    ],
    { gap: 6, align: "center" },
  );

const approachRow = ({ prices, go }: NonNullable<OwnSpireView["approach"]>, look: HudLook): UiBox =>
  row([kitOf(look).button(words.move, go, { kind: "primary", iconUrl: iconUrl("move") }), pricesOf(prices, look)], {
    gap: 8,
    align: "center",
  });

const enterButton = ({ depth }: SpireWay, { entering, enter }: OwnSpireView, look: HudLook): UiBox => {
  const label = words.spire.enterLayer(layerName(depth));
  return kitOf(look).button(label, () => enter(depth), {
    kind: "primary",
    iconUrl: iconUrl(reachMark(depth)),
    busy: entering ? words.onItsWay : undefined,
    spoken: label,
  });
};

const failureNotice = ({ reason, refused }: ActionFailure, look: HudLook): UiBox =>
  kitOf(look).notice({ tint: refused ? "muted" : "bad", line: reason, urgent: !refused });
