import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { formatAmount, formatShort, frontierTroopName, orderAspect } from "@bibliothecadao/types";

import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, text, type UiBox, type UiChildren, type UiColor, withAlpha } from "@/three/ui/ui-node";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { DockArmy } from "../hud/dock-armies";
import type { PickEffectBase } from "../pick-effect-format";
import { heroText, oathName, oathRule, oathStatBadge } from "./oath-details";
import { type Asking, type CardReroll, REDRAW_COST, REDRAW_PRICE, type useOathPick } from "./use-oath-pick";

interface OathPickView {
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
  edge?: "good" | "bad";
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

const WIDTH = { phone: 440, desktop: 824 };
const CARD_GAP = { phone: 6, desktop: 14 };
const CREST = { phone: 40, desktop: 56 };
const EFFECT_ICON = { phone: 16, desktop: 28 };
const CARD_SIDE = { phone: 4, desktop: 12 };
const EFFECT_GAP = 4;
const BAR_HEIGHT = { phone: 40, desktop: 32 };
const FADED = 0.45;

const formOf = ({ phone }: HudLook) => (phone ? "phone" : "desktop");

export const oathPickScreen = (view: OathPickView, { look, width: across, height }: FrameSpace): UiBox => {
  const { army, progress, pick, rerollsHeld } = view;
  const { replacing, asking, offersReroll } = pick;
  const width = Math.min(WIDTH[formOf(look)], across - CARD_GAP.desktop * 2);
  const [, right, , left] = look.panel.bodyPad;
  return kitOf(look).frame({
    title: replacing ? words.oathPick.replaceTitle : words.oathPick.title,
    iconUrl: iconUrl(army.art),
    cue: [offersReroll && !replacing && rerollCost(rerollsHeld, look)],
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
          text(slotLine(view), look.type.label, look.tone.muted, { align: "center", element: { tag: "p" } }),
          row(cardsOf(view, width - left - right, look), { gap: CARD_GAP[formOf(look)], align: "stretch" }),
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

const rerollCost = (held: number, look: HudLook): UiBox =>
  marked(
    "data-reroll-cost",
    "",
    held > 0
      ? kitOf(look).chip(words.oathPick.rerollsHeld(held), { iconUrl: iconUrl(shopItemMeaning("OathReroll")) })
      : kitOf(look).chip(formatShort(REDRAW_COST), { iconUrl: iconUrl("fragment") }),
  );

const cardsOf = (view: OathPickView, inner: number, look: HudLook): UiBox[] => {
  const { replacing, held, cards } = view.pick;
  const shown = replacing ? held.length : cards.length;
  const width = Math.floor((inner - CARD_GAP[formOf(look)] * (shown - 1)) / shown);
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
      edge: asking?.kind === "replace" && asking.lost === id ? "bad" : undefined,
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
      edge: fresh ? "good" : undefined,
      shut: pick.busy || sworn,
      faded: sworn,
      cue: sworn ? words.oathPick.swornInRealm : undefined,
      label: chosen ? words.oathPick.chosen(name) : name,
      tip: oathRule(id),
      attributes: { "data-oath-id": String(id) },
      press: () => pick.choosing(index),
      bar: cardBar({ id, chosen, fresh, reroll }, width, look),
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

const cardBar = (
  { id, chosen, fresh, reroll }: { id: number; chosen: boolean; fresh: boolean; reroll?: CardReroll },
  width: number,
  look: HudLook,
): UiBox =>
  row(
    [
      row([chosen && text(words.oathPick.selected, look.type.badge, aspectOf(id, look), { lines: 1, shrink: true })], {
        grow: 1,
      }),
      fresh
        ? kitOf(look).badge({ word: words.oathPick.fresh, tint: "good" })
        : reroll && rerollButton(id, reroll, look),
    ],
    { width, height: BAR_HEIGHT[formOf(look)], align: "center", pad: [4, 4, 0, 8] },
  );

const rerollButton = (
  id: number,
  { index, disabled, asked, rerollsHeld, onReroll }: CardReroll,
  look: HudLook,
): UiBox => {
  const name = oathName(id);
  const byItem = rerollsHeld > 0;
  const label = byItem
    ? words.oathPick.rerollWithItem(name, rerollsHeld)
    : words.oathPick.rerollFor(name, REDRAW_PRICE);
  return row([kitOf(look).iconButton(label, iconUrl("refresh"), onReroll, { size: "small", lit: asked, disabled })], {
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

const aspectOf = (id: number, look: HudLook): UiColor => {
  const aspect = orderAspect(id);
  return aspect === null ? look.tone.gold : look.aspect[aspect];
};

const oathCard = (card: OathCard, base: PickEffectBase, look: HudLook): UiBox => {
  const { id, width, chosen, edge, shut, faded, cue, label, tip, attributes, press, bar, marks } = card;
  const { type, tone } = look;
  const form = formOf(look);
  const color = aspectOf(id, look);
  const inside = width - CARD_SIDE[form] * 2;
  const pressable = column(
    [
      image(iconUrl(orderMeaning(id), 128), CREST[form], faded ? { opacity: FADED } : undefined),
      text(
        oathName(id),
        fitting(oathName(id), [type.heading, type.strong, type.label], inside),
        faded ? tone.muted : color,
        {
          lines: 1,
          shrink: true,
        },
      ),
      oathEffect(id, base, { width: inside, faded }, look),
      cue !== undefined && text(cue, type.badge, tone.bad, { align: "center" }),
    ],
    {
      grow: 1,
      gap: 6,
      align: "center",
      pad: [bar ? 0 : BAR_HEIGHT[form], CARD_SIDE[form], 12, CARD_SIDE[form]],
      paint: { fill: withAlpha(look.hover, 0), radius: look.radius.control },
      hover: shut || chosen ? undefined : { fill: look.hover },
      element: {
        tag: "button",
        label,
        tip,
        press: shut ? undefined : press,
        attributes: { ...attributes, ...(shut && { "aria-disabled": "true" }) },
      },
    },
  );
  return kitOf(look).panel({
    face: "panel",
    key: `oath-${id}`,
    chosen,
    edge: edge ?? color,
    width,
    body: [bar, pressable],
    attributes: marks,
  });
};

const oathEffect = (
  id: number,
  base: PickEffectBase,
  { width, faded }: { width: number; faded?: boolean },
  look: HudLook,
): UiBox => {
  const { type, tone, phone } = look;
  const { hero, unit, icon } = oathStatBadge(id, base);
  const figure = heroText(hero);
  const iconSize = EFFECT_ICON[formOf(look)];
  const letters = [type.hero, type.value, type.title, type.strong, type.label];
  const ink = faded ? tone.muted : tone.ink;
  return kitOf(look).panel({
    face: "well",
    width,
    grow: 1,
    gap: 4,
    align: "center",
    justify: "center",
    pad: [8, 4, 8, 4],
    attributes: { "data-oath-figure": "" },
    body: [
      row(
        [
          image(iconUrl(icon), iconSize),
          text(figure, fitting(figure, phone ? letters.slice(1) : letters, width - iconSize - EFFECT_GAP * 3), ink, {
            lines: 1,
          }),
        ],
        { gap: EFFECT_GAP, align: "center", element: { tag: "span", attributes: { "data-oath-hero": "" } } },
      ),
      text(`${unit.charAt(0).toUpperCase()}${unit.slice(1)}`, phone ? type.badge : type.body, ink, { align: "center" }),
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
      lines: [rerollsHeld > 0 ? words.oathPick.rerollPaysItem : words.oathPick.rerollPays(REDRAW_PRICE)],
      verb: words.oathPick.reroll,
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
      button(words.oathPick.discard, () => void choose(null), { disabled: busy }),
    ),
    chosen !== undefined &&
      marked(
        "data-oath-swear",
        String(chosen),
        button(words.oathPick.swear(oathName(chosen)), swear, {
          kind: "primary",
          iconUrl: iconUrl(orderMeaning(chosen)),
          disabled: busy,
        }),
      ),
  ];
};

const marked = (name: string, value: string, part: UiBox): UiBox =>
  row([part], { element: { tag: "span", attributes: { [name]: value } } });
