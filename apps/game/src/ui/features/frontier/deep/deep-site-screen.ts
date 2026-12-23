import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { beastMeaning, troopMeaning } from "@/ui/design-system/domain-icon-meaning";
import { aspectMeaning, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import {
  aspectName,
  beastModel,
  DEEP_BEASTS,
  deepSites,
  formatExact,
  formatShortDuration,
  frontierTroopName,
} from "@bibliothecadao/types";

import { transferLoadout } from "../army/transfer-loadout";
import type { PickEffectBase } from "../pick-effect-format";
import { attackStamina, fightArena, fightPortrait } from "../sites/fight-screen";
import { pricesOf, slotRestartLine } from "../sites/site-card-screen";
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
const TILE_HEIGHT = 116;
const TILE_PORTRAIT = 32;
const PLUS = 14;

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
const inFightOrder = (slots: readonly DeepGarrisonSlot[]) => [...slots].sort((left, right) => right.slot - left.slot);

export const deepSiteScreen = (view: DeepSiteView, { look, width, height }: FrameSpace): UiBox => {
  const { site, guard, picked } = view;
  const [, right, , left] = look.window.bodyPad;
  return kitOf(look).frame({
    title: deepSiteName(site),
    iconUrl: iconUrl(faceOf(site).icon),
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.onClose },
    width,
    maxHeight: height,
    body: [
      column(siteFacts(view, width - left - right, look), {
        gap: 8,
        element: {
          tag: "div",
          attributes: {
            "data-deep-site": site,
            "data-deep-guard": guard.kind,
            "data-deep-side": guard.kind === "taken" ? guard.side : "site",
          },
        },
      }),
    ],
    ...(picked ? transferFoot(picked, look) : orderFoot(view, look)),
  });
};

const siteFacts = (view: DeepSiteView, inner: number, look: HudLook): UiChildren => {
  const { site, rates, guard, order, guarding, picked } = view;
  const takes = typeof order === "object" && order.kind === "attack" ? order.guard : undefined;
  return [
    guard.kind === "taken" && holderLine(guard, look),
    rates && rateStrip(rates, look),
    kitOf(look).paragraph({ role: "label", parts: [placeWord(view), ` · ${faceOf(site).purpose}`] }),
    kitOf(look).rule(),
    fightPreview(view, look),
    losesArmy(view) && slotRestartLine(look),
    guardTiles(view, inner, look),
    takes && takeGuardRow(takes, guarding, look),
    picked && transferPart(picked, look),
    rates && guard.kind === "taken" && dayEndLine(look),
  ];
};

const placeWord = ({ ring }: DeepSiteView): { bold: string; tint?: "gold" } =>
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

const cadenceOf = ({ tickSeconds }: DeepRates): string => formatShortDuration(tickSeconds);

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
          text(`${words.deep.perTick(cadenceOf(rates))}${filled}`, look.type.label, look.tone.muted),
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

const guardCue = (guard: DeepGuard): string => {
  if (guard.kind === "taken" && guard.slots.length === 0) return words.undefended;
  return guard.kind === "taken" && guard.side === "rival" ? words.deep.slotOrder.seize : words.deep.slotOrder.cue;
};

const wantsGuards = (guard: DeepGuard): boolean =>
  guard.kind === "taken" &&
  guard.slots.length === 0 &&
  (guard.side === "own" || (guard.side === "ally" && guard.mayAdd));

const guardTiles = (view: DeepSiteView, inner: number, look: HudLook): UiBox => {
  const { guard } = view;
  const { type, tone } = look;
  const filled = guard.kind === "taken" ? guard.slots.length : guard.kind === "beast" ? 1 : 0;
  const width = Math.floor((inner - TILE_GAP * (SLOTS - 1)) / SLOTS);
  return column(
    [
      row(
        [
          text(words.deep.guardCount(filled, SLOTS), type.badge, tone.muted),
          text(guardCue(guard), type.label, tone.muted, { align: "end", grow: 1 }),
        ],
        { gap: 8, align: "center", element: { tag: "div", attributes: { "data-deep-guards-head": "" } } },
      ),
      row(tilesOf(view, width, look), { gap: TILE_GAP }),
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
    return [
      ...(guard.kind === "beast" ? [beastTile(view, guard, width, look)] : []),
      ...Array.from({ length: guard.kind === "beast" ? SLOTS - 1 : SLOTS }, (_, slot) =>
        emptyTile({ slot, width, face: "empty", tip: words.slotEmpty }, look),
      ),
    ];
  const held = inFightOrder(guard.slots);
  const holdsOne = held.some(({ side }) => side === "own");
  const offered = typeof order === "object" && order.kind === "guard" ? order.guard?.slot : undefined;
  return FIGHT_SLOTS.map((slot) => {
    const garrison = held.find((each) => each.slot === slot);
    if (garrison) return guardTile(view, garrison, garrison === held[0], width, look);
    if (holdsOne) return emptyTile({ slot, width, face: "disabled", tip: words.deep.oneSlotPerPlayer }, look);
    if (slot === offered)
      return emptyTile({ slot, width, face: "add", tip: openTip(guard), press: () => pick("guard") }, look);
    return emptyTile({ slot, width, face: "empty", tip: openTip(guard) }, look);
  });
};

const openTip = ({ mayAdd, alliesMayGuard, aspectId }: TakenSite): string => {
  if (!mayAdd) return words.deep.ownerOnly;
  return alliesMayGuard ? words.deep.openSlotTip(aspectName(aspectId)) : words.deep.openOwnerSlotTip;
};

const TILE = { height: TILE_HEIGHT, gap: 2, pad: [6, 4, 6, 4], align: "center", justify: "center" } as const;

const firstWord = (isFirst: boolean, { type, tone }: HudLook): UiNode | false =>
  isFirst && text(words.deep.slotOrder.first, type.badge, tone.gold);

const beastTile = (
  { site, figures }: DeepSiteView,
  { troops, category }: Extract<DeepGuard, { kind: "beast" }>,
  width: number,
  look: HudLook,
): UiBox => {
  const { name } = beastOf(site);
  const art = beastArt(site);
  const details: UnitDetailsSubject = { role: "deepBeast", name, art, category, strength: troops, figures };
  return kitOf(look).panel({
    ...TILE,
    face: "well",
    edge: "bad",
    width,
    ...unitDetailsTip(details, look),
    attributes: { role: "group", "data-deep-tile": "", "data-deep-beast": "", "data-first": "" },
    body: [
      firstWord(true, look),
      fightPortrait({ art, category, beast: true }, TILE_PORTRAIT, look),
      text(formatExact(troops), look.type.labelStrong, look.tone.ink, countMark),
      text(name, look.type.badge, look.tone.bad, { lines: 1, shrink: true, ...ownerMark }),
    ],
  });
};

const countMark = { element: { tag: "span", attributes: { "data-slot-count": "" } } } as const;
const ownerMark = { element: { tag: "span", attributes: { "data-slot-owner": "" } } } as const;

const guardTile = (
  { rates, figures, oathBase }: DeepSiteView,
  slot: DeepGarrisonSlot,
  isFirst: boolean,
  width: number,
  look: HudLook,
): UiBox => {
  const { type, tone } = look;
  const isOwn = slot.side === "own";
  const ownerName = isOwn ? words.you : slot.ownerName;
  const drain = rates ? words.deep.slotDrain(slot.drain, cadenceOf(rates)) : undefined;
  const { art } = slot;
  const { category } = slot.troops;
  const details: UnitDetailsSubject = {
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
  return kitOf(look).panel({
    ...TILE,
    face: "well",
    edge: slot.side === "held" ? undefined : tone[SIDE_TONES[slot.side]],
    key: `slot-${slot.slot}`,
    width,
    ...unitDetailsTip(details, look),
    attributes: {
      role: "group",
      "data-deep-tile": "",
      "data-guard-slot": String(slot.slot),
      "data-share": String(slot.share),
      "data-side": slot.side,
      ...(isFirst && { "data-first": "" }),
    },
    body: [
      firstWord(isFirst, look),
      fightPortrait({ art, category }, TILE_PORTRAIT, look),
      text(formatExact(slot.count), type.labelStrong, tone.ink, countMark),
      text(ownerName, type.badge, look.aspect[slot.aspectId], { lines: 1, shrink: true, ...ownerMark }),
      drain !== undefined &&
        text(drain, type.badge, tone.poison, { element: { tag: "span", attributes: { "data-slot-drain": "" } } }),
    ],
  });
};

const emptyTile = (
  tile: { slot: number; width: number; face: "add" | "empty" | "disabled"; tip: string; press?: () => void },
  look: HudLook,
): UiBox => {
  const { slot, width, face, tip, press } = tile;
  const adds = face !== "empty";
  return kitOf(look).panel({
    ...TILE,
    face: "quiet",
    edge: face === "add" ? "gold" : undefined,
    key: `slot-${slot}`,
    width,
    label: `${adds ? words.slotAdd : words.slotEmpty} · ${tip}`,
    tip,
    press,
    attributes: { "data-deep-tile": "", "data-empty": face, ...(!press && { role: "img" }) },
    body: [
      adds && image(iconUrl("plus"), PLUS, { opacity: face === "add" ? 1 : 0.45 }),
      text(adds ? words.slotAdd : words.slotEmpty, look.type.badge, face === "add" ? look.tone.gold : look.tone.muted),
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

const dayEndLine = (look: HudLook): UiBox =>
  column(
    [
      kitOf(look).paragraph({
        role: "label",
        tint: "muted",
        parts: [`${words.deep.dayEndPoison} · `, { bold: words.deep.dayEndLost, tint: "warn" }],
      }),
    ],
    { element: { tag: "div", attributes: { "data-deep-day-end": "" } } },
  );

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
      ...(oathFirst ? [toldLine(oathFirst, look)] : amountPart(picked, look)),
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
  const { asking, want, leave, verb, send, valid, sending, hasAsked } = picked;
  if (asking) return {};
  return {
    actions: [
      button(words.cancel, leave, { kind: "quiet" }),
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
      actions: [
        button(attackWord(view, look), () => {}, { kind: "primary", iconUrl: iconUrl("attack"), disabled: true }),
      ],
    };
  return { actions: order.kind === "guard" ? guardVerbs(view, order, look) : [attackVerb(view, order, look)] };
};

const attackWord = ({ site, guard, order }: DeepSiteView, { phone }: HudLook): string => {
  if (typeof order === "object" && order.kind === "attack" && order.verb === "take") return words.deep.take;
  if (phone || guard.kind === "open") return words.deep.attack;
  const front = guard.kind === "beast" ? beastOf(site).name : inFightOrder(guard.slots)[0]?.ownerName;
  return front ? words.deep.attackOf(front) : words.deep.attack;
};

const attackVerb = (view: DeepSiteView, order: Extract<DeepOrder, { kind: "attack" }>, look: HudLook): UiBox => {
  const { stamina, busy, onAct } = order;
  const costs = stamina !== undefined && stamina > 0;
  return kitOf(look).button(attackWord(view, look), () => onAct(view.guarding.on), {
    kind: "primary",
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
