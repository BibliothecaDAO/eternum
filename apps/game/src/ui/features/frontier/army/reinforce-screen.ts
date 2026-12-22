import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { windowsOf } from "@/three/ui/ui-window";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { formatExact, formatShort } from "@bibliothecadao/types";

import { pricesOf } from "../sites/site-card-screen";
import { TARGET_MARKS } from "../sites/site-marks";
import { iconLine, troopChange } from "./army-parts";

interface ReinforceLimit {
  kind: "cap" | "no-troops" | "wheat-stop" | "no-wheat";
  line: string;
}

export interface ReinforceView {
  title: string;
  post: { name: string; endsIn: string } | undefined;
  order:
    | {
        army: { art: IconMeaning; name: string; before: number };
        adding: number;
        amount: { most: number; max: number };
        limit: ReinforceLimit | null;
        stock: number;
        wheatCost: number;
      }
    | undefined;
  sending: boolean;
  onSize: (count: number) => void;
  onReinforce: () => void;
  onClose: () => void;
}

type ReinforceOrder = NonNullable<ReinforceView["order"]>;

const PORTRAIT = 46;

export const reinforceScreen = (view: ReinforceView, { look, width, height }: FrameSpace): UiBox => {
  const { order, post } = view;
  const raises = order !== undefined && order.amount.most > 0;
  return windowsOf(look).frame({
    title: view.title,
    cue: [post && kitOf(look).chip(post.name, { iconUrl: iconUrl(TARGET_MARKS.VeilBoss.icon) })],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.onClose },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    note: raises ? pricesOf([{ of: "wheat", amount: order.wheatCost }], look) : undefined,
    actions: raises ? [reinforceButton(view, order, look)] : undefined,
    body: [
      order &&
        column(
          [
            armyGain(order, look),
            reinforceSize(view, order, look),
            order.limit && limitLine(order.limit, look),
            source(order, post, look),
          ],
          { gap: 12 },
        ),
    ],
  });
};

const reinforceButton = ({ sending, onReinforce }: ReinforceView, { adding }: ReinforceOrder, look: HudLook): UiBox =>
  kitOf(look).button(words.reinforce.verbAmount(formatExact(adding)), onReinforce, {
    kind: "primary",
    iconUrl: iconUrl("military"),
    disabled: adding === 0,
    busy: sending ? words.reinforce.sending : undefined,
  });

const armyGain = ({ army, adding }: ReinforceOrder, look: HudLook): UiBox =>
  row(
    [
      kitOf(look).portrait(iconUrl(army.art, 128), false, PORTRAIT, { border: "good" }),
      column([text(army.name, look.type.strong, look.tone.ink), troopChange(army.before, army.before + adding, look)], {
        gap: 2,
        grow: 1,
      }),
      kitOf(look).chip(formatShort(adding, { signed: true }), { iconUrl: iconUrl(army.art), tint: "good" }),
    ],
    { gap: 10, align: "center", element: { tag: "div", attributes: { "data-supply-army": "" } } },
  );

const reinforceSize = ({ sending, onSize }: ReinforceView, { adding, amount }: ReinforceOrder, look: HudLook): UiBox =>
  kitOf(look).sizeRow({
    label: words.deploy.howMany(words.troops),
    words: words.sizeRow,
    value: adding,
    most: amount.most,
    max: amount.max,
    disabled: amount.most === 0 || sending,
    touch: look.phone,
    onSize,
  });

const limitLine = ({ kind, line }: ReinforceLimit, look: HudLook): UiNode => {
  if (kind === "wheat-stop") return iconLine("wheat", line, look);
  return kitOf(look).notice({
    tint: kind === "cap" ? "warn" : "bad",
    iconUrl: kind === "no-wheat" ? iconUrl("wheat") : undefined,
    line,
  });
};

const source = ({ army, stock }: ReinforceOrder, post: ReinforceView["post"], look: HudLook): UiBox =>
  row(
    [
      iconLine(army.art, words.reinforce.stockReady(formatExact(stock)), look),
      post && iconLine("hourglass", post.endsIn, look),
    ],
    { gap: 12, wrap: true, align: "center", justify: "between" },
  );
