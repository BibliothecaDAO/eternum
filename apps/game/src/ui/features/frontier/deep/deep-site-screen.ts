import { ratePeriod } from "./rate-period";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import type { TroopSide } from "@/three/ui/parts/map-label";
import type { UiParagraphPart } from "@/three/ui/parts/paragraph";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { beastMeaning, troopMeaning } from "@/ui/design-system/domain-icon-meaning";
import { aspectMeaning, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import { aspectName, beastModel, DEEP_BEASTS, deepSites, formatExact, frontierTroopName } from "@bibliothecadao/types";

import { transferLoadout } from "../army/transfer-loadout";
import type { PickEffectBase } from "../pick-effect-format";
import { attackStamina, fightArena, fightPortrait } from "../sites/fight-screen";
import { guardedBy, pricesOf, slotRestartLine } from "../sites/site-card-screen";
import type { TakeGuard } from "../troop-transfer-review";
import type { UnitDetailsSubject } from "../troops/unit-details";
import { unitDetailsTip } from "../troops/unit-details-screen";
import { DEEP_SITE_FACES } from "./deep-site-faces";
import type { DeepBlock, DeepGarrisonSlot, DeepGuard, DeepOrder, DeepRates, DeepSiteProps } from "./deep-site-props";
import type { DeepTransferView, DeepWant } from "./use-deep-transfer";

interface DeepSiteView extends DeepSiteProps {
  picked: DeepTransferView | undefined;
  pick: (want: DeepWant) => void;
  oathBase: PickEffectBase | undefined;
  guarding: { on: boolean; change: (on: boolean) => void };
}

type OpenTransfer = Extract<DeepTransferView, { kind: "open" }>;
type TakenSite = Extract<DeepGuard, { kind: "taken" }>;

const SLOTS = nativeRuleConstants.DEEP_GUARD_SLOTS;
const FIGHT_SLOTS = Array.from({ length: SLOTS }, (_, index) => SLOTS - 1 - index);
const TILE_GAP = 6;
const TILE_PORTRAIT = 40;
const DRAIN_ICON = 12;

const SIDE_TONES = { own: "own", ally: "ally", rival: "bad", held: "selected" } as const satisfies Record<
  TakenSite["side"],
  keyof HudLook["tone"]
>;
const ROLES = { own: "ownGuard", ally: "allyGuard", rival: "enemyGuard", held: "enemyGuard" } as const;

const siteKind = (key: DeepSiteProps["site"]) => deepSites.find((each) => each.key === key)!;
export const deepSiteName = (key: DeepSiteProps["site"]): string => siteKind(key).name;
const faceOf = (key: DeepSiteProps["site"]) => DEEP_SITE_FACES[siteKind(key).family];
const beastOf = (key: DeepSiteProps["site"]) => DEEP_BEASTS[siteKind(key).family];
const beastArt = (key: DeepSiteProps["site"]): IconMeaning => beastMeaning(beastModel(beastOf(key)));
const inFightOrder = (slots: readonly DeepGarrisonSlot[]) => slots.toSorted((left, right) => right.slot - left.slot);

export const deepSiteScreen = (view: DeepSiteView, { look, width, height }: FrameSpace): UiBox => {
  const { site, guard, picked } = view;
  const [, right, , left] = look.window.bodyPad;
  const inner = width - left - right;
  return kitOf(look).frame({
    title: deepSiteName(site),
    iconUrl: iconUrl(faceOf(site).icon),
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.onClose },
    width,
    maxHeight: height,
    body: [
      column(picked ? orderFacts(view, picked, look) : siteFacts(view, inner, look), {
        gap: 8,
        element: {
          tag: "div",
          attributes: {
            "data-deep-site": site,
            "data-deep-guard": guard.kind,
            "data-deep-guards-on": String(guardsOn(guard)),
            "data-deep-side": guard.kind === "taken" ? guard.side : "site",
          },
        },
      }),
    ],
    ...(picked ? transferFoot(picked, look) : orderFoot(view, look)),
  });
};

const orderFacts = (view: DeepSiteView, picked: DeepTransferView, look: HudLook): UiChildren => {
  const { guard, rates } = view;
  const takenFrom =
    picked.kind === "open" && guard.kind === "taken"
      ? guard.slots.find(({ slot }) => slot === picked.takenFrom)
      : undefined;
  return [
    takenFrom && takenFromLine(view, takenFrom, look),
    transferPart(picked, look),
    guard.kind === "taken" && rates && dayEndLine(look),
  ];
};

const siteFacts = (view: DeepSiteView, inner: number, look: HudLook): UiChildren => {
  const { site, rates, guard, order, guarding } = view;
  const takes = typeof order === "object" && order.kind === "attack" ? order.guard : undefined;
  const attacks = isAttacked(view);
  return [
    guard.kind === "taken" && holderLine(guard, look),
    rates && ratesOf(rates).length > 0 && rateStrip(rates, look),
    !attacks && kitOf(look).paragraph({ role: "label", parts: [placeWord(view), ` · ${faceOf(site).purpose}`] }),
    !attacks && text(words.opening.actions.deep, look.type.label, look.tone.muted),
    !attacks && kitOf(look).rule(),
    fightPreview(view, look),
    losesArmy(view) && slotRestartLine(look),
    guard.kind === "beast" && !attacks && beastHead(view, guard, look),
    showsGuards(view) && guardTiles(view, inner, look),
    takes && takeGuardRow(takes, guarding, look),
    guard.kind === "taken" && (attacks ? takes && guarding.on : rates) && dayEndLine(look),
  ];
};

const isOrderedToAttack = ({ order }: DeepSiteView): boolean => typeof order === "object" && order.kind === "attack";

const showsGuards = (view: DeepSiteView): boolean =>
  isOrderedToAttack(view) ? guardsOn(view.guard) > 1 : view.guard.kind !== "beast" || isAttacked(view);

const isAttacked = (view: DeepSiteView): boolean => view.fight !== undefined || isOrderedToAttack(view);

const placeWord = ({ ring }: DeepSiteView): UiParagraphPart =>
  ring === 0 ? { bold: words.deep.tag.heart, tint: "gold" } : { bold: words.deep.tag.ring(ring) };

const holderLine = ({ side, aspectId, ownerName }: TakenSite, look: HudLook): UiBox =>
  row(
    [
      image(iconUrl(aspectMeaning(aspectId)), 16),
      text(words.deep.side[side], look.type.labelStrong, look.tone[SIDE_TONES[side]]),
      text(ownerName, look.type.labelStrong, look.aspect[aspectId], { shrink: true, lines: 1 }),
      text(`· ${aspectName(aspectId)}`, look.type.label, look.tone.muted),
    ],
    { gap: 4, align: "center", element: { tag: "div", attributes: { "data-deep-holder": "", "data-side": side } } },
  );

type RateKind = "height" | "essence" | "labor" | "bar";
const RATE_ICONS = {
  height: "hyperstructure",
  essence: "essence",
  labor: "labor",
  bar: "flame",
} as const satisfies Record<RateKind, IconMeaning>;

const periodOf = ({ tickSeconds }: DeepRates): string => ratePeriod(tickSeconds);

const ratesOf = ({ essence, labor, height, bar }: DeepRates): { kind: RateKind; amount: number }[] => {
  const paid: { kind: RateKind; amount: number }[] = [
    { kind: "essence", amount: essence },
    { kind: "labor", amount: labor },
    { kind: "height", amount: height },
    { kind: "bar", amount: bar?.perTick ?? 0 },
  ];
  return paid.filter(({ amount }) => amount > 0);
};

const rateStrip = (rates: DeepRates, look: HudLook): UiBox =>
  row(
    ratesOf(rates).map(({ kind, amount }) => {
      const filled = kind === "bar" && rates.bar ? ` · ${words.deep.bar(rates.bar.charge, rates.bar.threshold)}` : "";
      return row(
        [
          image(iconUrl(RATE_ICONS[kind]), 16),
          text(`+${formatExact(amount)}`, look.type.strong, look.tone.good),
          text(`${words.deep.perTick(periodOf(rates))}${filled}`, look.type.label, look.tone.muted),
        ],
        {
          gap: 4,
          align: "center",
          element: { tag: "span", tip: words.deep.kinds[kind], attributes: { "data-rate": kind } },
        },
      );
    }),
    { gap: 12, wrap: true, align: "center", element: { tag: "div", attributes: { "data-deep-pay": "" } } },
  );

const losesArmy = ({ fight }: DeepSiteView): boolean =>
  fight?.result !== undefined && !("refused" in fight.result) && fight.result.troopsLost >= fight.army;

const fightPreview = (
  { site, fight, guard, figures, attackerStamina }: DeepSiteView,
  look: HudLook,
): UiBox | undefined => {
  if (!fight) return undefined;
  const result = fight.result && !("refused" in fight.result) ? fight.result : undefined;
  const { attackerTroops, attackerArt, defenderTroops } = fight;
  const isBeast = guard.kind === "beast";
  const front = guard.kind === "taken" ? inFightOrder(guard.slots)[0] : undefined;
  const defender = isBeast ? beastOf(site).name : (front?.ownerName ?? deepSiteName(site));
  const defenderArt = isBeast ? beastArt(site) : (front?.art ?? troopMeaning(defenderTroops));
  const defenderCategory = isBeast ? guard.category : defenderTroops.category;
  return fightArena(
    {
      label: words.army,
      art: attackerArt,
      before: fight.army,
      kept: result && fight.army - result.troopsLost,
      category: attackerTroops.category,
      details: {
        role: "player",
        name: frontierTroopName(attackerTroops.category) ?? words.army,
        art: attackerArt,
        category: attackerTroops.category,
        strength: fight.army,
        figures,
        staminaCosts: attackerStamina,
      },
    },
    {
      label: defender,
      art: defenderArt,
      before: fight.defender,
      kept: result?.guardLeft,
      category: defenderCategory,
      beast: isBeast,
      aspect: guard.kind === "taken" ? guard.aspectId : undefined,
      details: {
        role: isBeast ? "deepBeast" : "enemyGuard",
        name: defender,
        art: defenderArt,
        category: defenderCategory,
        strength: fight.defender,
        figures,
        vsCategory: attackerTroops.category,
      },
    },
    look,
  );
};

const guardCue = (guard: DeepGuard): string | undefined => {
  if (guard.kind !== "taken") return undefined;
  if (guard.slots.length === 0) return words.undefended;
  if (guard.side === "rival") return words.deep.slotOrder.seize;
  return guard.slots.length > 1 ? words.deep.slotOrder.cue : undefined;
};

const guardCueText = (guard: DeepGuard, { type, tone }: HudLook, align: "start" | "end"): UiNode | undefined => {
  const cue = guardCue(guard);
  return cue === undefined
    ? undefined
    : text(cue, type.label, tone.muted, align === "end" ? { align, grow: 1 } : { shrink: true });
};

const guardsOn = (guard: DeepGuard): number =>
  guard.kind === "taken" ? guard.slots.length : guard.kind === "beast" ? 1 : 0;

const guardCount = (guard: DeepGuard, { type, tone }: HudLook): UiNode =>
  text(words.deep.guardCount(guardsOn(guard), SLOTS), type.label, tone.muted);

const guardNote = ({ guard }: DeepSiteView, look: HudLook): UiBox =>
  column([guardCount(guard, look), guardCueText(guard, look, "start")], {
    gap: 2,
    element: { tag: "div", attributes: { "data-deep-guards-head": "" } },
  });

const wantsGuards = (guard: DeepGuard): boolean =>
  guard.kind === "taken" &&
  guard.slots.length === 0 &&
  (guard.side === "own" || (guard.side === "ally" && guard.mayAdd));

const tileWidth = (inner: number): number => Math.floor((inner - TILE_GAP * (SLOTS - 1)) / SLOTS);

const guardTiles = (view: DeepSiteView, inner: number, look: HudLook): UiBox => {
  const { guard } = view;
  const { type, tone } = look;
  return column(
    [
      !isOrderedToAttack(view) &&
        row([guardCount(guard, look), guardCueText(guard, look, "end")], {
          gap: 8,
          align: "center",
          element: { tag: "div", attributes: { "data-deep-guards-head": "" } },
        }),
      (!isAttacked(view) || guardsOn(guard) > 1) && row(tilesOf(view, tileWidth(inner), look), { gap: TILE_GAP }),
      wantsGuards(guard) &&
        text(words.deep.undefendedLine, type.labelStrong, tone.warn, {
          align: "center",
          element: { tag: "p", attributes: { "data-deep-undefended": "" } },
        }),
    ],
    { gap: 6, element: { tag: "div", attributes: { "data-deep-guards": "" } } },
  );
};

const tilesOf = (view: DeepSiteView, width: number, look: HudLook): UiBox[] => {
  const { guard, order, pick } = view;
  if (guard.kind !== "taken")
    return FIGHT_SLOTS.map((slot) => emptyTile({ slot, width, face: "empty", tip: words.slotEmpty }, look));
  const held = inFightOrder(guard.slots);
  const holdsOne = held.some(({ side }) => side === "own");
  const offered = typeof order === "object" && order.kind === "guard" ? order.guard?.slot : undefined;
  const isOneOfMore = held.length > 1;
  const free = FIGHT_SLOTS.filter((slot) => !held.some((each) => each.slot === slot));
  return [
    ...held.map((garrison) => guardTile(view, garrison, isOneOfMore && garrison === held[0], width, look)),
    ...free.map((slot) => {
      if (holdsOne) return emptyTile({ slot, width, face: "disabled", tip: words.deep.oneSlotPerPlayer }, look);
      if (slot === offered)
        return emptyTile({ slot, width, face: "add", tip: openTip(guard), press: () => pick("guard") }, look);
      return emptyTile({ slot, width, face: "empty", tip: openTip(guard) }, look);
    }),
  ];
};

const openTip = ({ mayAdd, alliesMayGuard, aspectId }: TakenSite): string => {
  if (!mayAdd) return words.deep.ownerOnly;
  return alliesMayGuard ? words.deep.openSlotTip(aspectName(aspectId)) : words.deep.openOwnerSlotTip;
};

const SLOT_DISCS = { own: "own", ally: "ally", rival: "foe", held: "none" } as const satisfies Record<
  TakenSite["side"],
  TroopSide
>;
const FLUSH = [0, 0, 0, 0] as const;
const TILE = { gap: 2, pad: [4, 4, 4, 4], align: "center" } as const;

const firstWord = (isFirst: boolean, { type, tone }: HudLook): UiNode | false =>
  isFirst && text(words.deep.slotOrder.first, type.badge, tone.gold);

const beastHead = (
  { site, figures, watching }: DeepSiteView,
  guard: Extract<DeepGuard, { kind: "beast" }>,
  look: HudLook,
): UiBox => {
  const { type, tone } = look;
  const { troops, category } = guard;
  const { name } = beastOf(site);
  const art = beastArt(site);
  const details: UnitDetailsSubject = { role: "deepBeast", name, art, category, strength: troops, figures };
  return guardedBy({
    label: `${name} ${formatExact(troops)}`,
    portrait: { art, category, beast: true, details },
    watching,
    strength: text(formatExact(troops), type.strong, tone.ink, countMark),
    beside: [text(name, type.label, tone.muted, ownerMark), guardCount(guard, look)],
    attributes: { "data-deep-beast": "" },
    look,
  });
};

const countMark = { element: { tag: "span", attributes: { "data-slot-count": "" } } } as const;
const ownerMark = { element: { tag: "span", attributes: { "data-slot-owner": "" } } } as const;

const guardOwner = ({ side, ownerName }: DeepGarrisonSlot): string => (side === "own" ? words.you : ownerName);

const guardDrain = ({ rates }: DeepSiteView, { drain }: DeepGarrisonSlot): string | undefined =>
  rates ? words.deep.slotDrain(drain, periodOf(rates)) : undefined;

const guardDetails = (view: DeepSiteView, slot: DeepGarrisonSlot): UnitDetailsSubject => {
  const { rates, figures, oathBase } = view;
  const isOwn = slot.side === "own";
  const ownerName = guardOwner(slot);
  const drain = guardDrain(view, slot);
  const { art } = slot;
  const { category } = slot.troops;
  return {
    role: ROLES[slot.side],
    name: isOwn ? (frontierTroopName(category) ?? ownerName) : ownerName,
    art,
    category,
    strength: slot.count,
    cap: slot.cap,
    figures,
    oaths: slot.oaths,
    oathBase,
    relics: slot.relics,
    occupiedOwnSlot: isOwn,
    deepPoison: rates && drain ? { base: rates.baseDrain, rate: drain } : undefined,
    share: words.deep.slotShare(slot.share),
    timeLeft: slot.timeLeft,
  };
};

const guardPanel = (view: DeepSiteView, slot: DeepGarrisonSlot, look: HudLook) =>
  ({
    face: "bare",
    key: `slot-${slot.slot}`,
    ...unitDetailsTip(guardDetails(view, slot), look),
    attributes: {
      role: "group",
      "data-deep-tile": "",
      "data-guard-slot": String(slot.slot),
      "data-share": String(slot.share),
      "data-side": slot.side,
    },
  }) as const;

const guardFace = ({ art, troops, side }: DeepGarrisonSlot, look: HudLook): UiNode =>
  fightPortrait({ art, category: troops.category }, TILE_PORTRAIT, look, SLOT_DISCS[side]);

const guardDrainLine = (view: DeepSiteView, slot: DeepGarrisonSlot, { type, tone }: HudLook): UiBox | undefined => {
  const drain = guardDrain(view, slot);
  if (drain === undefined) return undefined;
  return row(
    [
      image(iconUrl("poison"), DRAIN_ICON),
      text(drain, type.badge, tone.poison, { element: { tag: "span", attributes: { "data-slot-drain": "" } } }),
    ],
    { gap: 2, align: "center" },
  );
};

const guardTile = (
  view: DeepSiteView,
  slot: DeepGarrisonSlot,
  isFirst: boolean,
  width: number,
  look: HudLook,
): UiBox => {
  const { type, tone } = look;
  const panel = guardPanel(view, slot, look);
  return kitOf(look).panel({
    ...TILE,
    ...panel,
    width,
    attributes: { ...panel.attributes, ...(isFirst && { "data-first": "" }) },
    body: [
      firstWord(isFirst, look),
      guardFace(slot, look),
      text(formatExact(slot.count), type.labelStrong, tone.ink, countMark),
      text(guardOwner(slot), type.badge, look.aspect[slot.aspectId], { lines: 1, shrink: true, ...ownerMark }),
      guardDrainLine(view, slot, look),
    ],
  });
};

const takenFromLine = (view: DeepSiteView, slot: DeepGarrisonSlot, look: HudLook): UiBox =>
  column(
    [
      kitOf(look).panel({
        ...guardPanel(view, slot, look),
        pad: FLUSH,
        body: [
          row(
            [
              guardFace(slot, look),
              column([
                text(formatExact(slot.count), look.type.strong, look.tone.ink, countMark),
                guardDrainLine(view, slot, look),
              ]),
            ],
            { gap: 12, align: "center" },
          ),
        ],
      }),
    ],
    { element: { tag: "div", attributes: { "data-deep-guards": "" } } },
  );

const emptyTile = (
  tile: { slot: number; width: number; face: "add" | "empty" | "disabled"; tip: string; press?: () => void },
  look: HudLook,
): UiBox => {
  const { slot, width, face, tip, press } = tile;
  const adds = face === "add";
  const word = adds ? words.slotAdd : words.slotEmpty;
  return kitOf(look).panel({
    ...TILE,
    face: adds ? "quiet" : "bare",
    key: `slot-${slot}`,
    width,
    label: `${word} · ${tip}`,
    tip,
    press,
    attributes: { "data-deep-tile": "", "data-empty": face, ...(!press && { role: "img" }) },
    body: [
      kitOf(look).mark({
        iconUrl: iconUrl(adds ? "plus" : "defend"),
        label: word,
        size: TILE_PORTRAIT,
        state: adds ? "open" : "faint",
      }),
      text(word, look.type.badge, adds ? look.tone.gold : look.tone.muted),
    ],
  });
};

const takeGuardRow = (
  { count, enters, ends, notice }: TakeGuard,
  { on, change }: DeepSiteView["guarding"],
  look: HudLook,
): UiBox => {
  const { type, tone } = look;
  const { guardSurvivors } = words.quickAttack;
  const { panel, switch: check } = kitOf(look);
  return column(
    [
      panel({
        face: "well",
        pad: [2, 12, 2, 12],
        attributes: { "data-guard-survivors": "" },
        body: [
          row(
            [
              check({ label: guardSurvivors, on, change, face: "check" }),
              text(guardSurvivors, type.body, tone.ink, { grow: 1 }),
              text(formatExact(count), type.strong, tone.ink),
            ],
            { gap: 8, align: "center" },
          ),
        ],
      }),
      on &&
        column(
          [
            transferLoadout(enters, "enters", look),
            transferLoadout(ends, "ends", look),
            notice !== undefined && kitOf(look).notice({ tint: "warn", line: notice }),
          ],
          { gap: 6, element: { tag: "div", attributes: { "data-take-guard-loadout": "" } } },
        ),
    ],
    { gap: 6 },
  );
};

const dayEndLine = ({ type, tone }: HudLook): UiNode =>
  text(words.deep.dayEndLost, type.label, tone.warn, {
    element: { tag: "p", attributes: { "data-deep-day-end": "" } },
  });

const toldLine = ({ line, warns, fix }: OpenTransfer["told"][number], look: HudLook): UiBox =>
  kitOf(look).notice({
    tint: warns ? "warn" : "line",
    line,
    action: fix && kitOf(look).button(fix.label, fix.press),
  });

const transferPart = (picked: DeepTransferView, look: HudLook): UiBox => {
  if (picked.kind === "unavailable") return kitOf(look).notice({ tint: "warn", line: picked.line });
  const { want, notices, oathFirst } = picked;
  if (picked.asking) return transferQuestion(picked, picked.asking, look);
  return column(
    [
      ...notices.map((line) => kitOf(look).notice({ tint: "warn", line })),
      ...(oathFirst ? [kitOf(look).notice({ tint: "warn", line: oathFirst.line })] : amountPart(picked, look)),
    ],
    { gap: 6, element: { tag: "div", attributes: { "data-deep-transfer": want } } },
  );
};

const amountPart = ({ amount, sending, lead, enters, ends, told }: OpenTransfer, look: HudLook): UiChildren => [
  kitOf(look).sizeRow({
    label: amount.label,
    words: words.sizeRow,
    value: amount.sent,
    most: amount.most,
    disabled: amount.most === 0 || sending,
    touch: look.phone,
    onSize: amount.choose,
  }),
  lead !== undefined && text(lead, look.type.body, look.tone.ink),
  transferLoadout(enters, "enters", look),
  transferLoadout(ends, "ends", look),
  ...told.map((each) => toldLine(each, look)),
];

const transferQuestion = (
  { ends, told, verb, send, sending }: OpenTransfer,
  { question, lines, keep }: NonNullable<OpenTransfer["asking"]>,
  look: HudLook,
): UiBox =>
  kitOf(look).confirm({
    title: question,
    lines,
    loss: column([transferLoadout(ends, "ends", look), ...told.map((each) => toldLine(each, look))], { gap: 8 }),
    verb,
    keepWord: words.cancel,
    kind: "danger",
    keep,
    act: send,
    busy: sending ? words.transferTroops.sending : undefined,
  });

interface Foot {
  note?: UiNode;
  actions?: UiChildren;
}

const transferFoot = (picked: DeepTransferView, look: HudLook): Foot => {
  const { button } = kitOf(look);
  if (picked.kind === "unavailable") return { actions: [button(picked.leaveWord, picked.leave, { kind: "quiet" })] };
  const { asking, want, leave, verb, send, valid, sending, hasAsked, oathFirst } = picked;
  if (asking) return {};
  const cancel = button(words.cancel, leave, { kind: "quiet" });
  if (oathFirst) return { actions: [cancel, button(words.oathPick.title, oathFirst.swear, { kind: "primary" })] };
  return {
    actions: [
      cancel,
      button(verb, send, {
        kind: "primary",
        iconUrl: iconUrl(want === "withdraw" ? "exit" : "defend"),
        disabled: !valid,
        focusWhen: hasAsked ? "asked" : undefined,
        busy: sending ? words.transferTroops.sending : undefined,
      }),
    ],
  };
};

const blockLine = (block: DeepBlock): string =>
  block === "slotsFull" ? words.deep.slotsFull(SLOTS) : words.deep[block];

const orderFoot = (view: DeepSiteView, look: HudLook): Foot => {
  const { order } = view;
  const { button, notice } = kitOf(look);
  if (!order) return {};
  if (typeof order === "string")
    return { note: text(blockLine(order), look.type.label, look.tone.muted, { shrink: true }) };
  if (order.kind === "move")
    return {
      note: pricesOf(order.prices, look),
      actions: [button(words.move, order.onMove, { kind: "primary", iconUrl: iconUrl("move") })],
    };
  if (order.kind === "short")
    return {
      note: notice({ face: "plain", tint: "bad", urgent: true, line: order.line }),
      actions: [button(attackWord(view), () => {}, { kind: "danger", iconUrl: iconUrl("attack"), disabled: true })],
    };
  if (order.kind === "guard") return { actions: guardVerbs(view, order, look) };
  return { note: guardNote(view, look), actions: [attackVerb(view, order, look)] };
};

const attackWord = ({ order }: DeepSiteView): string =>
  typeof order === "object" && order.kind === "attack" && order.verb === "take" ? words.deep.take : words.deep.attack;

const attackVerb = (view: DeepSiteView, order: Extract<DeepOrder, { kind: "attack" }>, look: HudLook): UiBox => {
  const { stamina, busy, onAct, verb } = order;
  const costs = stamina !== undefined && stamina > 0;
  return kitOf(look).button(attackWord(view), () => onAct(view.guarding.on), {
    kind: verb === "take" ? "primary" : "danger",
    iconUrl: iconUrl("attack"),
    busy,
    end: costs ? attackStamina(stamina, look) : undefined,
    endWords: costs ? words.unitDetails.staminaCost(stamina) : undefined,
  });
};

const guardVerbs = (
  { guard, pick }: DeepSiteView,
  order: Extract<DeepOrder, { kind: "guard" }>,
  look: HudLook,
): UiChildren => {
  const { button } = kitOf(look);
  return [
    order.withdraw && button(words.deep.withdraw, () => pick("withdraw"), { iconUrl: iconUrl("exit") }),
    order.guard &&
      button(guardWord(order, guard, look.phone), () => pick("guard"), {
        kind: "primary",
        iconUrl: iconUrl("defend"),
        busy: order.busy,
      }),
  ];
};

const guardWord = (
  { troops, reinforce }: Extract<DeepOrder, { kind: "guard" }>,
  guard: DeepGuard,
  phone: boolean,
): string => {
  const troop = frontierTroopName(troops.category);
  if (reinforce) return phone ? words.deep.reinforceShort : words.deep.reinforceWith(troop);
  if (guard.kind === "taken" && guard.slots.length === 0) return words.deep.addGuard;
  return phone ? words.deep.guardShort : words.deep.guardWith(troop);
};
