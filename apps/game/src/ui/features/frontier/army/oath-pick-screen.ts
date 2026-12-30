import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { formatAmount, formatShort, frontierTroopName } from "@bibliothecadao/types";

import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { DockArmy } from "../hud/dock-armies";
import type { PickEffectBase } from "../pick-effect-format";
import { heroText, oathName, oathRule, oathStatBadge } from "./oath-details";
import { type Asking, type CardReroll, REDRAW_COST, redrawPrice, type useOathPick } from "./use-oath-pick";

interface OathPickView {
  close: () => void;
  army: Pick<DockArmy, "art" | "label" | "troops"> & { troopsFact: Pick<DockArmy["troopsFact"], "category"> };
  progress: Pick<NativeRows["ArmyProgress"], "oath_pick" | "oaths" | "oath_slots">;
  pick: ReturnType<typeof useOathPick>;
  baseFor: (id: number) => PickEffectBase;
  rerollsHeld: number;
}

interface OathCard {
  id: number;
  width: number;
  chosen?: boolean;
  shut?: boolean;
  faded?: boolean;
  cue?: string;
  label: string;
  tip?: string;
  attributes: Readonly<Record<string, string>>;
  press: () => void;
  bar?: UiBox;
  marks?: Readonly<Record<string, string>>;
}

const PHONE_WIDTH = 440;
const PHONE_MARGIN = 14;
const CARD_GAP = 6;
const CREST = 40;
const EFFECT_ICON = 16;
const CARD_SIDE = 4;
const EFFECT_GAP = 4;
const CARD_TOP = 14;
const REROLL_ICON = iconUrl("refresh");
const PRICE_ICON = 16;
const REROLL_HEIGHT = 34;
const FADED = 0.45;

export const oathPickScreen = (view: OathPickView, { look, width: across, height }: FrameSpace): UiBox => {
  const { progress, pick, rerollsHeld } = view;
  const { replacing, asking, offersReroll } = pick;
  const width = look.phone ? Math.min(PHONE_WIDTH, across - PHONE_MARGIN * 2) : across;
  const [, right, , left] = look.window.bodyPad;
  return kitOf(look).frame({
    title: replacing ? words.oathPick.replaceTitle : words.oathPick.title,
    context: row(
      [
        text(slotLine(view), look.type.strong, look.tone.gold, { shrink: true }),
        kitOf(look).iconButton(words.close, iconUrl("close"), view.close, { kind: "close" }),
      ],
      { align: "center", justify: "between", gap: 6 },
    ),
    width,
    maxHeight: height,
    attributes: {
      "data-oath-pick": String(progress.oath_pick),
      "data-oath-held": String(progress.oaths),
      ...(replacing && { "data-replacing": "" }),
    },
    body: [
      column(
        [
          offersReroll && !replacing && rerollsHeld > 0 && rerollsLeft(rerollsHeld, look),
          row(cardsOf(view, width - left - right, look), { gap: CARD_GAP, align: "stretch" }),
          asking && oathQuestion(asking, view, look),
        ],
        { gap: 12 },
      ),
    ],
    actions: asking ? undefined : pickVerbs(pick, look),
  });
};

const slotLine = ({ army, progress, pick }: OathPickView): string =>
  words.oathPick.slotOf(
    Math.min(pick.held.length + 1, progress.oath_slots),
    progress.oath_slots,
    formatAmount(army.troops),
    frontierTroopName(army.troopsFact.category)!,
  );

const rerollsLeft = (held: number, look: HudLook): UiBox =>
  marked(
    "data-reroll-cost",
    "",
    kitOf(look).chip(words.oathPick.rerollsHeld(held), { iconUrl: iconUrl(shopItemMeaning("OathReroll")) }),
  );

const cardsOf = (view: OathPickView, inner: number, look: HudLook): UiBox[] => {
  const { replacing, held, cards } = view.pick;
  const shown = replacing ? held.length : cards.length;
  const width = Math.floor((inner - CARD_GAP * (shown - 1)) / shown);
  return replacing
    ? held.map((id) => heldCard(view, id, width, look))
    : cards.map((id, index) => offeredCard(view, id, index, width, look));
};

const heldCard = ({ pick, baseFor }: OathPickView, id: number, width: number, look: HudLook): UiBox => {
  const { asking, chosen, busy, ask } = pick;
  const label = words.oathPick.replace(oathName(id));
  return oathCard(
    {
      id,
      width,
      label,
      cue: label,
      chosen: asking?.kind === "replace" && asking.lost === id,
      shut: busy,
      attributes: { "data-replace-oath": String(id) },
      press: () => chosen !== undefined && ask({ kind: "replace", lost: id, sworn: chosen }),
    },
    baseFor(id),
    look,
  );
};

const offeredCard = (
  { pick, baseFor }: OathPickView,
  id: number,
  index: number,
  width: number,
  look: HudLook,
): UiBox => {
  const { fresh, sworn, reroll } = pick.cardAt(id, index);
  const chosen = id === pick.chosen;
  const name = oathName(id);
  return oathCard(
    {
      id,
      width,
      chosen,
      shut: pick.busy || sworn,
      faded: sworn,
      cue: sworn ? words.oathPick.swornInRealm : undefined,
      label: chosen ? words.oathPick.chosen(name) : name,
      tip: oathRule(id),
      attributes: { "data-oath-id": String(id), "aria-pressed": String(chosen) },
      press: () => pick.choosing(index),
      bar: cardBar({ id, fresh, reroll }, look),
      marks: {
        "data-oath-card": "",
        ...(chosen && { "data-selected": "" }),
        ...(fresh && { "data-fresh": "" }),
        ...(sworn && { "data-sworn": "" }),
      },
    },
    baseFor(id),
    look,
  );
};

const cardBar = ({ id, fresh, reroll }: { id: number; fresh: boolean; reroll?: CardReroll }, look: HudLook): UiBox =>
  row(
    [
      fresh
        ? kitOf(look).badge({ word: words.oathPick.fresh, tint: "good" })
        : reroll && rerollButton(id, reroll, look),
    ],
    { height: REROLL_HEIGHT + 12, align: "start", justify: "center" },
  );

const rerollButton = (
  id: number,
  { index, disabled, missing, asked, rerollsHeld, onReroll }: CardReroll,
  look: HudLook,
): UiBox => {
  const name = oathName(id);
  const byItem = rerollsHeld > 0;
  const label = byItem
    ? words.oathPick.rerollWithItem(name, rerollsHeld)
    : words.oathPick.rerollFor(name, redrawPrice());
  const { type, tone } = look;
  const currency = byItem ? shopItemMeaning("OathReroll") : "fragment";
  const price = formatShort(byItem ? 1 : REDRAW_COST);
  const button = kitOf(look).panel({
    face: "quiet",
    height: REROLL_HEIGHT,
    pad: [0, 8, 0, 8],
    align: "center",
    justify: "center",
    label,
    tip: missing ? words.armySkins.sealShort(missing) : undefined,
    press: onReroll,
    disabled,
    body: [
      row(
        [
          image(REROLL_ICON, 22),
          image(iconUrl(currency), PRICE_ICON),
          text(price, type.labelStrong, missing ? tone.bad : tone.ink),
        ],
        {
          gap: 4,
          align: "center",
        },
      ),
    ],
  });
  return row([button], {
    element: {
      tag: "span",
      attributes: {
        "data-reroll-oath": String(index),
        ...(byItem && { "data-use-oath-reroll": "" }),
        ...(asked && { "data-asked": "" }),
      },
    },
  });
};

const oathCard = (card: OathCard, base: PickEffectBase, look: HudLook): UiBox => {
  const { id, width, chosen, shut, faded, cue, label, tip, attributes, press, bar, marks } = card;
  const { type, tone } = look;
  const inside = width - CARD_SIDE * 2;
  const pressable = kitOf(look).panel({
    face: "bare",
    grow: 1,
    gap: 6,
    align: "center",
    pad: [CARD_TOP, CARD_SIDE, 12, CARD_SIDE],
    label,
    tip,
    press: shut ? undefined : press,
    attributes: { ...attributes, ...(shut && { "aria-disabled": "true" }) },
    body: [
      image(iconUrl(orderMeaning(id), 128), CREST, faded ? { opacity: FADED } : undefined),
      text(
        oathName(id),
        fitting(oathName(id), [type.heading, type.strong, type.label], inside),
        faded ? tone.muted : tone.ink,
        {
          lines: 1,
          shrink: true,
        },
      ),
      oathEffect(id, base, { width: inside, faded }, look),
      cue !== undefined && text(cue, type.badge, tone.bad, { align: "center" }),
    ],
  });
  return kitOf(look).panel({
    face: "block",
    key: `oath-${id}`,
    chosen,
    width,
    body: [pressable, bar],
    attributes: marks,
  });
};

const oathEffect = (
  id: number,
  base: PickEffectBase,
  { width, faded }: { width: number; faded?: boolean },
  look: HudLook,
): UiBox => {
  const { type, tone } = look;
  const { hero, unit, icon } = oathStatBadge(id, base);
  const figure = heroText(hero);
  const letters = [type.value, type.title, type.strong, type.label];
  const ink = faded ? tone.muted : tone.ink;
  return kitOf(look).panel({
    face: "bare",
    width,
    grow: 1,
    gap: 4,
    align: "center",
    justify: "center",
    attributes: { "data-oath-figure": "" },
    body: [
      row(
        [
          image(iconUrl(icon), EFFECT_ICON),
          text(figure, fitting(figure, letters, width - EFFECT_ICON - EFFECT_GAP * 3), ink, {
            lines: 1,
          }),
        ],
        {
          gap: EFFECT_GAP,
          height: type.value.line,
          align: "center",
          element: { tag: "span", attributes: { "data-oath-hero": "" } },
        },
      ),
      column([text(unit, type.badge, ink, { align: "center" })], {
        height: type.badge.line * 2,
      }),
    ],
  });
};

const fitting = <Letters extends HudLook["type"]["label"]>(
  word: string,
  letters: readonly Letters[],
  width: number,
): Letters =>
  letters.find((style) => sizeWithin(text(word, style, [0, 0, 0, 1]), Infinity).width <= width) ?? letters.at(-1)!;

const oathQuestion = (asking: Asking, { pick, rerollsHeld }: OathPickView, look: HudLook): UiBox => {
  const { answerAsked, stopAsking, sending } = pick;
  const answer = {
    keepWord: words.cancel,
    keep: stopAsking,
    act: () => void answerAsked(asking).finally(stopAsking),
  };
  if (asking.kind === "reroll")
    return kitOf(look).confirm({
      ...answer,
      title: words.oathPick.rerollQuestion(oathName(asking.id)),
      lines: [rerollsHeld > 0 ? words.oathPick.rerollPaysItem : words.oathPick.rerollPays(redrawPrice())],
      verb: words.oathPick.reroll,
      verbIcon: REROLL_ICON,
      kind: "primary",
      busy: sending ? words.oathPick.reroll : undefined,
    });
  const verb = words.oathPick.replace(oathName(asking.lost));
  return kitOf(look).confirm({
    ...answer,
    title: words.oathPick.replaceQuestion(oathName(asking.lost), oathName(asking.sworn)),
    lines: [words.oathPick.replaceLoses(oathName(asking.lost))],
    verb,
    kind: "danger",
    busy: sending ? verb : undefined,
  });
};

const pickVerbs = (pick: OathPickView["pick"], look: HudLook): UiChildren => {
  const { button } = kitOf(look);
  const { replacing, chosen, full, busy, sending, choose, setReplacing } = pick;
  if (replacing) return [button(words.oathPick.another, () => setReplacing(false), { disabled: sending })];
  const swear = () => (full ? setReplacing(true) : void choose(chosen!));
  return [
    marked(
      "data-oath-discard",
      "",
      button(words.oathPick.discard, () => void choose(null), {
        disabled: busy,
        busy: pick.tactic === "discard" ? words.sending : undefined,
      }),
    ),
    chosen !== undefined &&
      marked(
        "data-oath-swear",
        String(chosen),
        button(words.oathPick.swear, swear, {
          kind: "primary",
          iconUrl: iconUrl(orderMeaning(chosen)),
          busy: pick.tactic === "choose" ? words.sending : undefined,
          disabled: busy,
        }),
      ),
  ];
};

const marked = (name: string, value: string, part: UiBox): UiBox =>
  row([part], { element: { tag: "span", attributes: { [name]: value } } });
