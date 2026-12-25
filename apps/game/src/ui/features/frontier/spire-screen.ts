import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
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
  ways: readonly SpireWay[];
  entering: boolean;
  failure: ActionFailure | null;
  commits: string | undefined;
  answers: boolean;
  enter: (depth: SpireWay["depth"]) => void;
}

export const spireScreen = (own: OwnSpireView | null, close: () => void, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  return kitOf(look).frame({
    title: words.spire.title,
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "", ...(own && { "data-answers": String(own.answers) }) },
    body: [own ? ownSpire(own, look) : said(words.spire.foreign, look)],
    actions: own ? own.ways.filter(({ open }) => open).map((way) => enterButton(way, own, look)) : undefined,
  });
};

const said = (line: string, { type, tone }: HudLook, attributes?: Readonly<Record<string, string>>): UiNode =>
  text(line, type.body, tone.ink, { element: { tag: "p", attributes } });

const ownSpire = (view: OwnSpireView, look: HudLook): UiBox =>
  column(
    [
      view.gateLine !== undefined && said(view.gateLine, look),
      view.army ? armyAt(view.army, look) : said(words.spire.pickArmy, look),
      view.awayLine !== undefined && said(view.awayLine, look),
      view.approach && approachRow(view.approach, look),
      view.ways.length > 0 && waysDown(view, look),
      view.failure && failureNotice(view.failure, look),
      view.commits !== undefined && said(view.commits, look, { "data-spire-commitment": "" }),
    ],
    { gap: 8 },
  );

const armyAt = ({ art, label, stamina }: NonNullable<OwnSpireView["army"]>, look: HudLook): UiBox => {
  const { chip } = kitOf(look);
  return row(
    [
      chip(label, { iconUrl: iconUrl(art), tip: words.army }),
      stamina !== undefined && chip(stamina, { iconUrl: iconUrl("stamina"), tip: words.stamina }),
    ],
    { gap: 8, wrap: true, align: "center" },
  );
};

const approachRow = ({ prices, go }: NonNullable<OwnSpireView["approach"]>, look: HudLook): UiBox =>
  row([kitOf(look).button(words.move, go, { kind: "primary", iconUrl: iconUrl("move") }), pricesOf(prices, look)], {
    gap: 8,
    align: "center",
  });

const waysDown = ({ ways }: OwnSpireView, look: HudLook): UiBox =>
  column(
    ways.map((way) => wayDown(way, look)),
    { gap: 4, element: { tag: "div", attributes: { "data-spire-depths": "" } } },
  );

const wayDown = ({ depth, why, open }: SpireWay, look: HudLook): UiBox => {
  const { listRow } = kitOf(look);
  const name = layerName(depth);
  return column(
    [
      listRow({
        key: name,
        pictureUrl: iconUrl(reachMark(depth)),
        title: name,
        detail: why ?? undefined,
        wraps: true,
        disabled: !open,
      }),
    ],
    {
      element: { tag: "div", attributes: { "data-spire-depth": name, ...(why !== null && { "data-spire-why": why }) } },
    },
  );
};

const enterButton = ({ depth }: SpireWay, { entering, enter }: OwnSpireView, look: HudLook): UiBox =>
  kitOf(look).button(words.spire.enter, () => enter(depth), {
    kind: "primary",
    iconUrl: iconUrl(reachMark(depth)),
    busy: entering ? words.onItsWay : undefined,
    spoken: words.spire.enterLayer(layerName(depth)),
  });

const failureNotice = ({ reason, refused }: ActionFailure, look: HudLook): UiBox =>
  kitOf(look).notice({ tint: refused ? "muted" : "bad", line: reason, urgent: !refused });
