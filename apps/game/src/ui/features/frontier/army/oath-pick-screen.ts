import { courtIcon } from "@/ui/features/frontier/frame/court-icons";

import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { formatAmount, formatShort, frontierTroopName } from "@bibliothecadao/types";

import type { MatchPage } from "@/three/game-ui/frame-places";
import type { FigureRoll } from "@/three/ui/figure-roll";
import { drawnUrl } from "@/utils/svg";
import design from "@/three/constants/kit/look.json";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, withAlpha, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";

import { orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { DockArmy } from "../hud/dock-armies";
import type { PickEffectBase } from "../pick-effect-format";
import { heroText, oathName, oathRule, oathStatBadge } from "./oath-details";
import { type Asking, type CardReroll, REDRAW_COST, redrawPrice, type useOathPick } from "./use-oath-pick";

interface OathPickView {
  roll: FigureRoll;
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

const CARD_GAP = 16;
const EFFECT_ICON = 16;
const EFFECT_GAP = 4;
const REROLL_ICON = courtIcon("refresh");
const PRICE_ICON = 16;
const REROLL_HEIGHT = 44;
const FADED = 0.45;

const veil = drawnUrl(
  240,
  240,
  `<defs><radialGradient id="veil" r=".72"><stop stop-color="#122533" stop-opacity=".96"/><stop offset=".62" stop-color="#020810" stop-opacity=".89"/><stop offset=".86" stop-color="#020810" stop-opacity=".67"/><stop offset="1" stop-color="#020810" stop-opacity=".92"/></radialGradient></defs><path fill="url(#veil)" d="M0 0H240V240H0Z"/>`,
);

const rule = drawnUrl(
  120,
  16,
  `<path fill="${design.court.metal.light}" d="M0 8L47 7L53 5L60 0L67 5L73 7L120 8L73 9L67 11L60 16L53 11L47 9ZM55 8L60 13L65 8L60 3Z" fill-rule="evenodd"/>`,
);

export const oathPickScreen = (view: OathPickView, look: HudLook, page: MatchPage): UiBox => {
  const { progress, pick, roll, close } = view;
  const { replacing, asking } = pick;
  const width = Math.min(920, page.width - 32);
  const height = page.height - page.headInset - page.footInset - 20;
  const title = replacing ? words.oathPick.replaceTitle : words.oathPick.title;
  const opening = () => (roll.isStill() ? 1 : (roll.shown("opening-0") ?? 0));
  const backdrop = stack([image(veil, page.width, { height: page.height })], {
    element: { tag: "div", press: close, attributes: { "aria-hidden": "true" } },
    view: () => ({ x: 0, y: 0, scale: 1, strength: 0.7 + 0.3 * opening() }),
  });
  const header = column(
    [
      headline(title, width, look, close),
      row(
        [
          image(courtIcon(view.army.art, 128), 44),
          text(slotLine(view), look.type.labelStrong, look.tone.ink, { shrink: true, align: "center" }),
          pick.offersReroll && !replacing && view.rerollsHeld > 0 && rerollsLeft(view.rerollsHeld, look),
        ],
        { gap: 8, align: "center", justify: "center" },
      ),
      replacing && pick.chosen !== undefined && incoming(view, pick.chosen, width, look),
    ],
    { gap: 6, view: () => ({ x: 0, y: 0, scale: 1, strength: opening() }) },
  );
  const footer = asking
    ? column([oathQuestion(asking, view, look)], {
        width: Math.min(width, 480),
        pad: [12, 16, 12, 16],
        paint: { fill: look.tone.ground, border: look.tone.lineStrong, borderWidth: 1 },
      })
    : row(pickVerbs(pick, look), { justify: "center" });
  const stage = column([header, cardsOf(view, width, look), stack([footer], { justify: "center" })], {
    width,
    gap: width < 580 ? 16 : 32,
    pad: [6, 0, 6, 0],
    scroll: { maxHeight: height },
    element: {
      tag: "section",
      label: title,
      attributes: {
        role: "dialog",
        tabindex: "-1",
        "data-oath-pick": String(progress.oath_pick),
        "data-oath-held": String(progress.oaths),
        ...(replacing && { "data-replacing": "" }),
      },
    },
  });
  return stack(
    [
      backdrop,
      stack([stage], {
        width: page.width,
        height: page.height,
        pad: [page.headInset, 0, page.footInset, 0],
        align: "center",
        justify: "center",
      }),
    ],
    {
      width: page.width,
      height: page.height,
      element: { tag: "div", layer: { modal: true, close } },
    },
  );
};

const headline = (title: string, width: number, { type, tone }: HudLook, close: () => void) => {
  const small = width < 580;
  const size = small ? 24 : 40;
  const side = small ? 22 : 120;
  const line = image(rule, side, { height: small ? 8 : 16 });
  const letters = { ...type.heading, size, line: size + 8, spacing: small ? 1 : 2 };
  const heading = text(
    title,
    fitting(title, [letters, type.day, type.heading, type.strong], width - 2 * side - 100),
    tone.gold,
    { align: "center", shrink: true },
  );
  return stack(
    [
      row([line, heading, line], { gap: 8, width: width - 80, justify: "center", align: "center" }),
      row([image(courtIcon("close"), 24)], {
        width: 44,
        height: 44,
        align: "center",
        justify: "center",
        offset: [(width - 44) / 2, 0],
        element: { tag: "button", label: words.close, press: close },
      }),
    ],
    { width, justify: "center", align: "center" },
  );
};

const incoming = (view: OathPickView, id: number, width: number, look: HudLook) => {
  const { hero, unit } = oathStatBadge(id, view.baseFor(id));
  return row(
    [
      image(courtIcon(orderMeaning(id), 128), 56),
      column(
        [
          text(oathName(id), look.type.heading, look.tone.gold),
          text([heroText(hero), unit].join(" "), look.type.strong, look.tone.ink),
        ],
        { shrink: true },
      ),
    ],
    {
      width,
      gap: 10,
      align: "center",
      justify: "center",
      element: { tag: "div", attributes: { "data-incoming-oath": String(id) } },
    },
  );
};

const slotLine = ({ army, progress, pick }: OathPickView): string =>
  words.oathPick.slotOf(
    Math.min(pick.held.length + 1, progress.oath_slots),
    progress.oath_slots,
    formatAmount(army.troops),
    frontierTroopName(army.troopsFact.category)!,
  );

const rerollsLeft = (held: number, look: HudLook): UiBox =>
  marked("data-reroll-cost", "", kitOf(look).chip(words.oathPick.rerollsHeld(held), { iconUrl: REROLL_ICON }));

const cardsOf = (view: OathPickView, inner: number, look: HudLook): UiBox => {
  const { replacing, held, cards } = view.pick;
  const ids = replacing ? held : cards;
  const narrow = inner < 580;
  const width = narrow ? inner : Math.min(296, Math.floor((inner - CARD_GAP * (ids.length - 1)) / ids.length));
  const offers = ids.map((id, index) => {
    const card = replacing ? heldCard(view, id, width) : offeredCard(view, id, index, width, look);
    return oathCard(card, view, index, narrow, look);
  });
  return narrow ? column(offers, { gap: CARD_GAP }) : row(offers, { gap: CARD_GAP, justify: "center" });
};

const heldCard = ({ pick }: OathPickView, id: number, width: number): OathCard => {
  const { asking, chosen, busy, ask } = pick;
  const label = words.oathPick.replace(oathName(id));
  return {
    id,
    width,
    label,
    tip: oathRule(id),
    chosen: asking?.kind === "replace" && asking.lost === id,
    shut: busy,
    attributes: { "data-replace-oath": String(id) },
    press: () => chosen !== undefined && ask({ kind: "replace", lost: id, sworn: chosen }),
  };
};

const offeredCard = ({ pick }: OathPickView, id: number, index: number, width: number, look: HudLook): OathCard => {
  const { fresh, sworn, reroll } = pick.cardAt(id, index);
  const chosen = id === pick.chosen;
  const name = oathName(id);
  return {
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
  };
};

const cardBar = ({ id, fresh, reroll }: { id: number; fresh: boolean; reroll?: CardReroll }, look: HudLook): UiBox =>
  row(
    [
      fresh
        ? kitOf(look).badge({ word: words.oathPick.fresh, tint: "good" })
        : reroll && rerollButton(id, reroll, look),
    ],
    { height: REROLL_HEIGHT, align: "center", justify: "center" },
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

  const price = formatShort(byItem ? 1 : REDRAW_COST);
  const button = kitOf(look).panel({
    face: "bare",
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
          !byItem && image(courtIcon("fragment"), PRICE_ICON),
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

const banner = (w: number, h: number, narrow: boolean, lit: boolean) => {
  const { metal } = design.court;
  const x = narrow ? 48 : w / 2;
  const y = narrow ? h / 2 : 94;
  const r = narrow ? 35 : 65;
  const outline = narrow
    ? `M1 12L12 1H${w - 16}L${w - 1} ${h / 2}L${w - 16} ${h - 1}H12L1 ${h - 12}Z`
    : `M1 16L16 1H${w - 16}L${w - 1} 16V${h - 38}L${w / 2} ${h - 2}L1 ${h - 38}Z`;
  const rim = lit ? "url(#metal)" : metal.start;
  const spokes = Array.from(
    { length: 24 },
    (_, i) => `<path transform="rotate(${i * 15})" d="M-3 -${r}L0 -${r + (i % 2 ? 10 : 22)}L3 -${r}Z"/>`,
  ).join("");
  return image(
    drawnUrl(
      w,
      h,
      `<defs>
    <linearGradient id="metal" x2=".4" y2="1"><stop stop-color="${metal.light}"/><stop offset=".34" stop-color="${metal.end}"/><stop offset=".58" stop-color="#fff5bb"/><stop offset=".92" stop-color="${metal.start}"/><stop offset="1" stop-color="${metal.light}"/></linearGradient>
    <linearGradient id="cloth" x2="0" y2="1"><stop stop-color="${lit ? "#b72821" : "#0b202e"}"/><stop offset="1" stop-color="${lit ? "#46091d" : "#06131e"}"/></linearGradient>
    <radialGradient id="halo" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${r * 2.7}"><stop stop-color="${lit ? "#fff179" : "#286079"}"/><stop offset="1" stop-color="${lit ? "#ff8612" : "#1d3d54"}" stop-opacity="0"/></radialGradient>
    <clipPath id="cut"><path d="${outline}"/></clipPath></defs>
    <g clip-path="url(#cut)"><path d="${outline}" fill="url(#cloth)"/><path d="${outline}" fill="url(#halo)" stroke="${rim}" stroke-width="${lit ? 7 : 3}"/>
    <path d="${outline}" transform="translate(7 7) scale(${1 - 14 / w} ${1 - 14 / h})" stroke="${rim}" stroke-opacity=".65" fill="none"/>
    <g transform="translate(${x} ${y})" fill="${rim}">${lit ? spokes : ""}
    <circle r="${r}" fill="#030b13" stroke="${rim}" stroke-width="${lit ? 4 : 1}"/>
    <circle r="${r - 5}" fill="none" stroke="${rim}" stroke-opacity=".6"/></g>
    ${narrow ? "" : `<path fill="${rim}" d="M0 0h46L16 9L0 44ZM${w} 0h-46l30 9 16 35ZM${x} ${h - 34}l10 12-10 14-10-14Z"/>`}</g>`,
    ),
    w,
    { height: h },
  );
};

const oathCard = (card: OathCard, view: OathPickView, index: number, narrow: boolean, look: HudLook): UiBox => {
  const { id, width, chosen, shut, faded, cue, label, tip, attributes, press, bar, marks } = card;
  const { type, tone } = look;
  const height = narrow ? 136 : 392;
  const inside = narrow ? width - (bar ? 180 : 120) : width - 24;
  const crest = image(courtIcon(orderMeaning(id), 128), narrow ? 64 : 120, faded ? { opacity: FADED } : undefined);
  const title = oathName(id);
  const details = column(
    [
      text(
        title,
        fitting(title, [type.day, type.heading, type.strong, type.label], inside),
        faded ? tone.muted : tone.ink,
        {
          lines: 1,
          shrink: true,
        },
      ),
      oathEffect(id, view.baseFor(id), { width: inside, faded, chosen, narrow }, look),
      cue && text(cue, type.badge, tone.bad, { align: "center" }),
    ],
    { width: inside, gap: 4, align: "center" },
  );
  const pressable = kitOf(look).panel({
    face: "bare",
    grow: 1,
    align: "center",
    justify: narrow ? "center" : "start",
    gap: 10,
    label,
    tip,
    press: shut ? undefined : press,
    attributes: { ...attributes, ...(shut && { "aria-disabled": "true" }) },
    body: [
      column(narrow ? [row([crest, details], { gap: 10, align: "center" })] : [crest, details], {
        gap: 20,
        align: "center",
        lifts: true,
      }),
    ],
  });
  const content = (narrow ? row : column)([pressable, bar], {
    width,
    height,
    pad: narrow ? [0, 20, 0, 16] : [34, 6, 46, 6],
    align: narrow ? "center" : "stretch",
  });
  const { roll, pick } = view;
  const focus = `focus-${id}`;
  roll.aim(focus, chosen ? 1 : 0, { lastsMs: 320 });
  const light = () => roll.shown(focus) ?? 0;
  const silk = banner(width, height, narrow, true);
  const revealed = () => (pick.replacing || roll.isStill() ? 1 : (roll.shown(`reroll-${index}`) ?? 1));
  const pulse = () =>
    chosen && pick.tactic === "choose" && !roll.isStill() ? Math.sin(Math.PI * (roll.shown("selection") ?? 1)) : 0;
  const flash = stack([silk], { view: () => ({ x: 0, y: 0, scale: 1, strength: light() }) });
  const sheen = column([], { width, height, paint: { fill: withAlpha(tone.gold, 0.75) } });
  const glint = stack([sheen], {
    view: () => ({ x: 0, y: 0, scale: 1, strength: Math.sin(Math.PI * revealed()) + pulse() }),
  });
  return stack(
    [
      banner(width, height, narrow, false),
      flash,
      !shut && !chosen && stack([silk], { whenPointed: true }),
      content,
      glint,
    ],
    {
      key: `oath-${id}`,
      width,
      height,
      pointedInside: true,
      element: { tag: "div", attributes: marks },
      view: () => {
        const enter = kitOf(look).revealAt(roll, index, width, height);
        const change = 1 - revealed();
        const scale = enter.scale - 0.45 * change + 0.05 * pulse();
        return {
          strength: (enter.strength ?? 1) * (1 - change),
          scale,
          x: (width * (1 - scale)) / 2 + (narrow ? 6 * light() : 0),
          y: enter.y + (height * (enter.scale - scale)) / 2 - (narrow ? 0 : 12 * light()),
        };
      },
    },
  );
};

const oathEffect = (
  id: number,
  base: PickEffectBase,
  { width, faded, chosen, narrow }: { width: number; faded?: boolean; chosen?: boolean; narrow: boolean },
  look: HudLook,
): UiBox => {
  const { type, tone } = look;
  const { hero, unit, icon } = oathStatBadge(id, base);
  const figure = heroText(hero);
  const letters = [narrow ? type.value : type.hero, type.value, type.title, type.strong, type.label];
  const ink = faded ? tone.muted : tone.ink;
  return kitOf(look).panel({
    face: "bare",
    width,
    gap: 4,
    align: "center",
    justify: "center",
    attributes: { "data-oath-figure": "" },
    body: [
      row(
        [
          image(courtIcon(icon), EFFECT_ICON),
          text(figure, fitting(figure, letters, width - EFFECT_ICON - EFFECT_GAP * 3), chosen ? tone.gold : ink, {
            lines: 1,
          }),
        ],
        {
          gap: EFFECT_GAP,
          height: narrow ? type.value.line : type.hero.line,
          align: "center",
          element: { tag: "span", attributes: { "data-oath-hero": "" } },
        },
      ),
      column([text(unit, narrow ? type.badge : type.label, ink, { align: "center" })], {
        height: (narrow ? type.badge : type.label).line * 2,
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
    row(
      [
        marked(
          "data-oath-discard",
          "",
          button(words.oathPick.discard, () => void choose(null), {
            kind: "bare",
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
              size: "large",
              busy: pick.tactic === "choose" ? words.sending : undefined,
              disabled: busy,
            }),
          ),
      ],
      { justify: "between", gap: 48, align: "center" },
    ),
  ];
};

const marked = (name: string, value: string, part: UiBox): UiBox =>
  row([part], { element: { tag: "span", attributes: { [name]: value } } });
