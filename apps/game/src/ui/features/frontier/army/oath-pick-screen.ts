import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { compactMarkUrl } from "../frame/silhouettes";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { formatAmount, formatShort, frontierTroopName } from "@bibliothecadao/types";

import type { MatchPage } from "@/three/game-ui/frame-places";
import type { FigureRoll } from "@/three/ui/figure-roll";
import { drawnUrl } from "@/utils/svg";
import design from "@/three/constants/kit/look.json";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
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

const CARD_GAP = 12;
const EFFECT_ICON = 16;
const EFFECT_GAP = 4;
const REROLL_ICON = courtIcon("refresh");
const PRICE_ICON = 16;
const REROLL_HEIGHT = 34;
const FADED = 0.45;

export const oathPickScreen = (view: OathPickView, look: HudLook, page: MatchPage): UiBox => {
  const { progress, pick, rerollsHeld } = view;
  const { replacing, asking, offersReroll } = pick;
  return kitOf(look).eventStage(
    page,
    (size, inner) =>
      kitOf(look).frame({
        ...size,
        title: replacing ? words.oathPick.replaceTitle : words.oathPick.title,
        closing: { label: words.close, close: view.close },
        attributes: {
          "data-oath-pick": String(progress.oath_pick),
          "data-oath-held": String(progress.oaths),
          ...(replacing && { "data-replacing": "" }),
        },
        body: [
          column(
            [
              row(
                [
                  image(iconUrl(view.army.art), 32),
                  text(slotLine(view), look.type.labelStrong, look.tone.ink, { shrink: true }),
                  offersReroll && !replacing && rerollsHeld > 0 && rerollsLeft(rerollsHeld, look),
                ],
                { gap: 8, justify: "center", align: "center", wrap: true },
              ),
              cardsOf(view, inner, look),
            ],
            { gap: 16, pad: [8, 0, 8, 0] },
          ),
        ],
        note: asking ? oathQuestion(asking, view, look) : undefined,
        actions: asking ? undefined : pickVerbs(pick, look),
      }),
    { close: view.close },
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
  marked(
    "data-reroll-cost",
    "",
    kitOf(look).chip(words.oathPick.rerollsHeld(held), { iconUrl: iconUrl(shopItemMeaning("OathReroll")) }),
  );

const cardsOf = (view: OathPickView, inner: number, look: HudLook): UiBox => {
  const { replacing, held, cards } = view.pick;
  const ids = replacing ? held : cards;
  const narrow = inner < 580;
  const width = narrow ? inner : Math.min(248, Math.floor((inner - CARD_GAP * (ids.length - 1)) / ids.length));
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
          image(compactMarkUrl(currency), PRICE_ICON),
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

const pennant = (width: number, height: number, narrow: boolean, chosen: boolean) => {
  const { metal, silk, glow } = design.court;
  const point = narrow ? 12 : 28;
  const rim = chosen ? 3 : 1;
  const path = narrow
    ? `M0 0H${width - point}L${width} ${height / 2}L${width - point} ${height}H0Z`
    : `M0 0H${width}V${height - point}L${width / 2} ${height}L0 ${height - point}Z`;
  return drawnUrl(
    width,
    height,
    `<defs>
    <linearGradient id="gold" x2="1" y2=".6"><stop stop-color="${metal.start}"/><stop offset=".5" stop-color="${metal.light}"/><stop offset="1" stop-color="${metal.end}"/></linearGradient>
    <linearGradient id="silk" x2="0" y2="1"><stop stop-color="${silk.top}"/><stop offset=".6" stop-color="${silk.foot}"/><stop offset="1" stop-color="${design.court.glass.top}"/></linearGradient>
    <radialGradient id="light" cx="${narrow ? 0.12 : 0.5}" cy="${narrow ? 0.5 : 0.22}" r=".58"><stop stop-color="${glow.color}" stop-opacity="${chosen ? glow.alpha : 0.18}"/><stop offset="1" stop-color="${glow.color}" stop-opacity="0"/></radialGradient>
    </defs><path d="${path}" fill="url(#silk)"/><path d="${path}" fill="url(#light)" stroke="url(#gold)" stroke-width="${rim * 2}"/>`,
  );
};

const oathCard = (card: OathCard, view: OathPickView, index: number, narrow: boolean, look: HudLook): UiBox => {
  const { id, width, chosen, shut, faded, cue, label, tip, attributes, press, bar, marks } = card;
  const { type, tone } = look;
  const height = narrow ? 124 : 288;
  const inside = narrow ? width - (bar ? 156 : 84) : width - 24;
  const crest = image(iconUrl(orderMeaning(id), 128), narrow ? 48 : 88, faded ? { opacity: FADED } : undefined);
  const title = oathName(id);
  const details = column(
    [
      text(title, fitting(title, [type.heading, type.strong, type.label], inside), faded ? tone.muted : tone.ink, {
        lines: 1,
        shrink: true,
      }),
      oathEffect(id, view.baseFor(id), { width: inside, faded }, look),
      cue && text(cue, type.badge, tone.bad, { align: "center" }),
    ],
    { width: inside, gap: 4, align: "center" },
  );
  const pressable = kitOf(look).panel({
    face: "bare",
    grow: 1,
    align: "center",
    justify: "center",
    gap: 10,
    label,
    tip,
    press: shut ? undefined : press,
    attributes: { ...attributes, ...(shut && { "aria-disabled": "true" }) },
    body: [
      column(narrow ? [row([crest, details], { gap: 6, align: "center" })] : [crest, details], {
        gap: 12,
        align: "center",
        lifts: true,
      }),
    ],
  });
  const content = (narrow ? row : column)([pressable, bar], {
    width,
    height,
    pad: narrow ? [0, 20, 0, 6] : [8, 6, 24, 6],
    align: narrow ? "center" : "stretch",
  });
  const { roll, pick } = view;
  const { revealAt } = kitOf(look);
  return stack(
    [stack([image(pennant(width, height, narrow, !!chosen), width, { height }), content], { width, height })],
    {
      key: `oath-${id}`,
      width,
      height,
      element: { tag: "div", attributes: marks },
      view: () => {
        const enter = revealAt(roll, index, width, height);
        const selected = chosen ? (roll.shown("selection") ?? 1) : 0;
        const revealed = pick.replacing || roll.isStill() ? 1 : (roll.shown(`reroll-${index}`) ?? 1);
        const pulse = Math.sin(Math.PI * selected) * (pick.tactic === "choose" ? 0.08 : 0.025) - (1 - revealed) * 0.55;
        return {
          strength: (enter.strength ?? 1) * revealed,
          scale: enter.scale + pulse,
          x: enter.x - (width * pulse) / 2,
          y: enter.y - (height * pulse) / 2 - 6 * selected,
        };
      },
    },
  );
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
    gap: 4,
    align: "center",
    justify: "center",
    attributes: { "data-oath-figure": "" },
    body: [
      row(
        [
          image(compactMarkUrl(icon), EFFECT_ICON),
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
    row(
      [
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
              busy: pick.tactic === "choose" ? words.sending : undefined,
              disabled: busy,
            }),
          ),
      ],
      { justify: "between", gap: 12, align: "center" },
    ),
  ];
};

const marked = (name: string, value: string, part: UiBox): UiBox =>
  row([part], { element: { tag: "span", attributes: { [name]: value } } });
