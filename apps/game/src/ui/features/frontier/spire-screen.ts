import type { OrderInFlight } from "@/hooks/store/use-actions-in-flight";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { ActionFailure } from "@/ui/features/event-feed/notify";
import { layerName } from "@bibliothecadao/types";

import { reachMark } from "./depth-art";
import { moveButton, type MoveAction } from "./sites/move-action";

export interface SpireWay {
  depth: 1 | 2 | 3;
  why: string | null;
  open: boolean;
}

export interface OwnSpireView {
  gateLine: string | undefined;
  army: { art: IconMeaning; label: string; stamina: string | undefined } | undefined;
  awayLine: string | undefined;
  approach: MoveAction | undefined;
  leadsTo: SpireWay["depth"] | undefined;
  way: SpireWay | undefined;
  order: OrderInFlight | undefined;
  failure: ActionFailure | null;
  isBeside: boolean;
  answers: boolean;
  enter: (depth: SpireWay["depth"]) => void;
}

const LINE_PICTURE = 28;

export const spireScreen = (own: OwnSpireView | null, close: () => void, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  const crossing = own?.way?.open && !own.approach ? own.way : undefined;
  return kitOf(look).frame({
    label: spireName(own?.leadsTo),
    title: crossing ? layerName(crossing.depth) : spireName(own?.leadsTo),
    banner: crossing
      ? {
          eyebrow: words.spire.title,
          artUrl: iconUrl(reachMark(crossing.depth), 128),
          painting: "frontier-mist",
        }
      : undefined,
    iconUrl: own?.leadsTo !== undefined ? iconUrl(reachMark(own.leadsTo)) : undefined,
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "", ...(own && { "data-answers": String(own.answers) }) },
    body: [own ? ownSpire(own, look) : said(words.spire.foreign, look)],
    actions: own?.approach
      ? [moveButton(own.approach, look)]
      : crossing && own
        ? [enterButton(look, crossing.depth, own.order, () => own.enter(crossing.depth))]
        : undefined,
  });
};

export const spireName = (leadsTo: OwnSpireView["leadsTo"]): string =>
  leadsTo === undefined ? words.spire.title : words.spire.leadsTo(layerName(leadsTo));

const said = (line: string, { type, tone }: HudLook, attributes?: Readonly<Record<string, string>>): UiNode =>
  text(line, type.body, tone.ink, { element: { tag: "p", attributes } });

const ownSpire = (view: OwnSpireView, look: HudLook): UiBox =>
  column(
    [
      view.way && wayLine(view.way, look),
      view.gateLine !== undefined && said(view.gateLine, look),
      view.army ? armyAt(view.army, look) : said(words.spire.pickArmy, look),
      view.awayLine !== undefined && said(view.awayLine, look),
      view.failure && failureNotice(view.failure, look),
      view.isBeside && said(words.spire.cannotComeBack, look, { "data-spire-commitment": "" }),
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

export const enterButton = (
  look: HudLook,
  depth: SpireWay["depth"],
  order: OwnSpireView["order"],
  press: () => void,
): UiBox => {
  const label = words.spire.enterLayer(layerName(depth));
  return kitOf(look).button(label, press, {
    kind: "crossing",
    iconUrl: iconUrl(reachMark(depth)),
    disabled: order !== undefined,
    busy: order === "enter" ? words.onItsWay : undefined,
    spoken: label,
  });
};

const failureNotice = ({ reason, refused }: ActionFailure, look: HudLook): UiBox =>
  kitOf(look).notice({ tint: refused ? "muted" : "bad", line: reason, urgent: !refused });
