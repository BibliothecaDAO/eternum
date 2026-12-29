import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { TransferLoadout } from "@bibliothecadao/eternum";
import { formatAmount } from "@bibliothecadao/types";

import { lossLine, transferLoadout } from "./transfer-loadout";

interface TransferSide {
  name: string;
  art: IconMeaning;
  troops: number;
  after: number;
  leaves: boolean;
  stamina: { now: number; max: number; after: number | undefined } | undefined;
}

export interface TransferOrder {
  notices: readonly string[];
  from: TransferSide;
  to: TransferSide;
  oathReady: { open: () => void } | undefined;
  amount: { label: string; sent: number; most: number; held: number; choose: (count: number) => void };
  ends: TransferLoadout;
  cap: number | undefined;
  verb: string;
  valid: boolean;
  sending: boolean;
  send: () => void;
  asking: { question: string; keep: () => void } | undefined;
  hasAsked: boolean;
}

export interface TransferView {
  state: { kind: "gone" | "unalike"; line: string } | ({ kind: "order" } & TransferOrder);
  close: () => void;
}

const PORTRAIT = 48;
const ARROW = 28;

export const transferScreen = ({ state, close }: TransferView, space: FrameSpace): UiBox => {
  const { look } = space;
  if (state.kind === "order" && state.asking) return mergeQuestion(state, state.asking, close, space);
  if (state.kind === "order") return orderSheet(state, close, space);
  return transferFrame(close, space, {
    body: [kitOf(look).notice({ tint: "warn", line: state.line })],
    actions: state.kind === "gone" ? [kitOf(look).button(words.close, close)] : undefined,
  });
};

const transferFrame = (
  close: () => void,
  { look, width, height }: FrameSpace,
  inside: { body: readonly (UiNode | undefined)[]; note?: UiNode; actions?: readonly UiNode[] },
): UiBox =>
  kitOf(look).frame({
    title: words.transferTroops.title,
    banner: { eyebrow: words.army, artUrl: iconUrl("transfer", 128), painting: "brooding-plains" },
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    ...inside,
  });

const mergeQuestion = (
  { ends, verb, send, sending }: TransferOrder,
  { question, keep }: NonNullable<TransferOrder["asking"]>,
  close: () => void,
  space: FrameSpace,
): UiBox =>
  transferFrame(close, space, {
    body: [
      kitOf(space.look).confirm({
        title: question,
        loss: transferLoadout(ends, "ends", space.look),
        verb,
        keepWord: words.cancel,
        kind: "danger",
        keep,
        act: send,
        busy: sending ? words.transferTroops.sending : undefined,
      }),
    ],
  });

const orderSheet = (order: TransferOrder, close: () => void, space: FrameSpace): UiBox => {
  const { look } = space;
  const { notice, button } = kitOf(look);
  const { cap, oathReady } = order;
  return transferFrame(close, space, {
    body: [
      column(
        [
          ...order.notices.map((line) => notice({ tint: "warn", line })),
          bothArmies(order, look),
          !oathReady && lossLine(order.ends, look),
          ...(oathReady ? [notice({ tint: "warn", line: words.transferTroops.oathReady })] : amountSent(order, look)),
        ],
        { gap: 12 },
      ),
    ],
    note:
      cap === undefined
        ? undefined
        : text(words.transferTroops.cap(cap), look.type.label, look.tone.muted, { shrink: true }),
    actions: [oathReady ? button(words.oathPick.title, oathReady.open, { kind: "primary" }) : sendButton(order, look)],
  });
};

const sendButton = ({ verb, valid, sending, send, hasAsked }: TransferOrder, look: HudLook): UiBox =>
  kitOf(look).button(verb, send, {
    kind: "primary",
    iconUrl: iconUrl("transfer"),
    disabled: !valid,
    focusWhen: hasAsked ? "asked" : undefined,
    busy: sending ? words.transferTroops.sending : undefined,
  });

const amountSent = ({ amount, sending }: TransferOrder, look: HudLook): (UiBox | undefined)[] => [
  kitOf(look).sizeRow({
    label: amount.label,
    words: words.sizeRow,
    value: amount.sent,
    most: amount.most,
    max: amount.held,
    disabled: amount.most === 0 || sending,
    touch: look.phone,
    onSize: amount.choose,
  }),
];

const bothArmies = ({ from, to }: TransferOrder, look: HudLook): UiBox =>
  row(
    [
      armySide(from, look),
      row([image(iconUrl("arrow-right"), ARROW)], { height: PORTRAIT + 16, align: "center" }),
      armySide(to, look),
    ],
    { gap: 8, align: "start" },
  );

const armySide = ({ name, art, troops, after, leaves, stamina }: TransferSide, look: HudLook): UiBox => {
  const { type, tone } = look;
  const { panel, portrait } = kitOf(look);
  return panel({
    face: "bare",
    grow: 1,
    gap: 4,
    align: "center",
    pad: [0, 8, 0, 8],
    attributes: { "data-transfer-side": "" },
    body: [
      portrait(iconUrl(art, 128), false, PORTRAIT, { side: "own", faded: leaves }),
      text(name, type.strong, tone.ink, { align: "center" }),
      stamina && staminaLeft(stamina, look),
      row(
        [
          text(formatAmount(troops), type.label, tone.muted),
          arrow(look),
          text(formatAmount(after), type.strong, afterInk(troops, after, look)),
        ],
        { gap: 4, align: "center", element: { tag: "span", attributes: { "data-troop-change": "" } } },
      ),
    ],
  });
};

const staminaLeft = ({ now, max, after }: NonNullable<TransferSide["stamina"]>, look: HudLook): UiBox => {
  const { type, tone } = look;
  const falls = after !== undefined && after < now;
  return row(
    [
      image(iconUrl("stamina"), 16),
      text(`${formatAmount(now)}/${formatAmount(max)}`, type.label, tone.muted),
      ...(falls ? [arrow(look), text(formatAmount(after), type.label, tone.bad)] : []),
    ],
    { gap: 4, align: "center" },
  );
};

const arrow = ({ type, tone }: HudLook): UiNode => text("→", type.label, tone.muted);

const afterInk = (before: number, after: number, { tone }: HudLook) => {
  if (after === 0) return tone.bad;
  return after === before ? tone.ink : tone.gold;
};
