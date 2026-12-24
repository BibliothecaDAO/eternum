import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import type { FrontierBeast } from "@/three/structures/frontier-beast";
import type { OrderInFlight } from "@/hooks/store/use-actions-in-flight";
import { beastMeaning, troopTypeMeaning } from "@/ui/design-system/domain-icon-meaning";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { type Price, PRICE_FACES } from "@/ui/design-system/kit/price-faces";
import { type Reason, reasonLine } from "@/ui/design-system/kit/reasons";
import { type TroopFigures, words } from "@/ui/design-system/kit/words";
import type { SiteKind, StragglerWorth } from "@bibliothecadao/eternum";
import {
  formatAmount,
  formatCharge,
  formatShort,
  sharedWords,
  type Troops,
  type TroopType,
} from "@bibliothecadao/types";

import { type BaneCut, cutFigure, cutLine } from "../frame/bane-cut";
import type { ArmyStaminaCosts } from "../deploy/troop-figures";
import type { Cost } from "../hud/army-order";
import type { UnitDetailsSubject } from "../troops/unit-details";
import { fightFigures } from "./fight-figures";
import { attackStamina, fightArena, fightPortrait, spoilsRow } from "./fight-screen";
import type { SiteFight } from "./site-card-plan";
import { isLowFight, lowFightCard } from "./low-fight-card";
import { attackTargetName, TARGET_MARKS } from "./site-marks";
import { bossPowerLine, bossToday, bossWins, bossWorths, type VeilBossWorths } from "./veil-boss-card";

export type SiteVerb = SiteOrder | { kind: "pickArmy" };

type SiteOrder =
  | {
      kind: "attack";
      stamina: number;
      inFlight?: OrderInFlight;
      refused?: string;
      onAttack: () => void;
    }
  | { kind: "move"; prices: readonly Price[]; onMove: () => void }
  | { kind: "short"; stamina: Cost }
  | { kind: "far" }
  | { kind: "blocked"; reason: string };

export interface AttackingArmy {
  art: IconMeaning;
  troops: number;
  category?: TroopType;
  staminaCosts?: ArmyStaminaCosts;
}

type SiteBeast = Pick<FrontierBeast, "beast" | "name"> & { combatClass: Troops["category"] };

export interface SiteCard {
  site: SiteKind;
  name?: string;
  beast: SiteBeast | undefined;
  army: AttackingArmy | null;
  besideArmy?: AttackingArmy;
  guard: number | null | undefined;
  defenderCategory?: TroopType;
  figures?: TroopFigures;
  fight: SiteFight | undefined;
  pay: { icon: IconMeaning; amount: number; fits?: number } | null;
  holdsOath?: boolean;
  opensPost?: boolean;
  straggler?: StragglerWorth;
  boss?: VeilBossWorths;
  verb: SiteVerb | null;
  watching?: boolean;
  receipt?: (look: HudLook) => UiNode;
  onRealm?: () => void;
  onClose: () => void;
}

export interface FightForecast {
  army: AttackingArmy;
  guard: number | null | undefined;
  facing: Facing | undefined;
  beast: SiteBeast | undefined;
  enemyCategory: TroopType | undefined;
  figures: TroopFigures | undefined;
  guardIcon: IconMeaning;
  siteGuard: boolean;
  bane?: BaneCut;
}

type KnownFight = Exclude<SiteFight, { refused: true }>;
type Facing = { army: { art: IconMeaning; troops: number }; guard: number; fight: KnownFight };

const GUARD_PORTRAIT = 44;
const SITE_MARK = 64;

export const facingOf = (
  army: Facing["army"] | null,
  guard: number | null | undefined,
  fight: SiteFight | undefined,
): Facing | undefined =>
  army && typeof guard === "number" && fight && !("refused" in fight) ? { army, guard, fight } : undefined;

export const fightOfCard = (card: SiteCard): Facing | undefined =>
  facingOf(card.army ?? card.besideArmy ?? null, card.guard, card.fight);

const armyLeft = ({ army, fight }: Facing) => Math.max(0, army.troops - fight.troopsLost);
export const isArmyLost = (facing: Facing | undefined): boolean => facing !== undefined && armyLeft(facing) === 0;
const clears = (facing: Facing) => !isArmyLost(facing) && facing.fight.guardLeft === 0;

const siteWord = ({ site, beast }: SiteCard): string => attackTargetName(site, beast);

export const siteTitle = (card: SiteCard): string =>
  card.name ? words.siteTitle(card.name, siteWord(card), card.beast?.name) : siteWord(card);

export const siteCard = (card: SiteCard, bane: BaneCut | null, openHelp: () => void, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  if (isLowFight(look, card.verb)) return lowSiteFight(card, openHelp, space);
  const facing = fightOfCard(card);
  const guarded = bane !== null && typeof card.guard === "number" ? bane : undefined;
  const foot = siteVerbFoot(card.verb, {
    site: siteWord(card),
    onRealm: card.pay && isCutShort(card.pay) ? card.onRealm : undefined,
    look,
  });
  const result =
    facing || card.army ? fightResult(facing, true, rewardOf(card, isShortOfClearing(facing), look), look) : null;
  const besideAttack = card.verb?.kind === "attack";
  const wins = card.boss && bossWins(card.boss, look);
  const winsBesideAttack = besideAttack && !card.army ? wins : undefined;
  const mark = TARGET_MARKS[card.site];
  const title = siteTitle(card);
  return kitOf(look).frame({
    title,
    cue: [!title.includes(mark.word) && kitOf(look).chip(mark.word, { iconUrl: iconUrl(mark.icon) })],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: card.onClose },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body: [
      column(
        [
          card.boss && card.army && bossPowerLine(card.boss, openHelp, look),
          card.army
            ? forecastOf(card, card.army, facing, guarded, look, besideAttack ? null : result)
            : standingHead(card, guarded, openHelp, look),
          !card.army && isShortOfClearing(facing) && result,
          winsBesideAttack ? undefined : wins,
          card.straggler && ruleLine(stragglerLine(card.straggler), look),
          guarded && cutLine(look, guarded),
          card.receipt?.(look),
          foot.line,
        ],
        { gap: 12 },
      ),
    ],
    note: winsBesideAttack ?? ((besideAttack && result) || foot.note),
    actions: foot.actions,
  });
};

const lowSiteFight = (card: SiteCard, openHelp: () => void, space: FrameSpace): UiBox => {
  const { look } = space;
  const facing = fightOfCard(card);
  const { line, actions } = siteVerbFoot(card.verb, {
    site: siteWord(card),
    onRealm: card.pay && isCutShort(card.pay) ? card.onRealm : undefined,
    look,
  });
  const lines = [
    card.straggler && ruleLine(stragglerLine(card.straggler), look),
    card.receipt?.(look),
    isArmyLost(facing) && slotRestartLine(look),
    line,
  ].filter(Boolean);
  const category = enemyOf(card);
  const art = guardIconOf(card);
  return lowFightCard(
    {
      label: siteTitle(card),
      name: card.name ?? siteWord(card),
      portrait: {
        art,
        category,
        beast: card.beast !== undefined,
        details: enemyDetails({ ...card, enemyCategory: category, guardIcon: art, figures: card.figures }),
      },
      under: card.boss ? bossToday(card.boss, look) : [rewardOf(card, isShortOfClearing(facing), look)],
      more: card.boss && { label: TARGET_MARKS.VeilBoss.word, open: openHelp },
      lines: lines.length > 0 ? [column(lines, { gap: 8 })] : [],
      result: lowResult(facing, true, look),
      actions,
      close: card.onClose,
    },
    space,
  );
};

export const lowResult = (facing: Facing | undefined, siteGuard: boolean, look: HudLook): UiBox | null => {
  if (!facing) return null;
  const { taken, lost } = fightFigures(facing.army.troops, armyLeft(facing));
  return spoilsRow([
    outcomeLine(facing, siteGuard, look),
    taken !== undefined && kitOf(look).chip(taken, { iconUrl: iconUrl(facing.army.art), label: lost, tint: "bad" }),
    facing.fight.assumesRefill && text(words.fight.withRefill, look.type.label, look.tone.muted),
  ]);
};

const pickArmyLine = ({ type, tone }: HudLook): UiNode =>
  text(words.fight.pickArmy, type.label, tone.muted, { shrink: true });

const stragglerLine = ({ shadowCut, sitesPerRelic }: StragglerWorth): string => {
  const relic = words.straggler.relicOdds(sitesPerRelic);
  return shadowCut === undefined ? relic : `${words.straggler.shadowCut(formatAmount(shadowCut))} ${relic}`;
};

const ruleLine = (line: string, { type, tone }: HudLook): UiNode =>
  text(line, type.label, tone.ink, { element: { tag: "p" } });

export const slotRestartLine = (look: HudLook): UiNode => ruleLine(words.fight.slotRestarts, look);

const guardIconOf = ({ beast, defenderCategory }: SiteCard): IconMeaning => {
  if (beast) return beastMeaning(beast.beast);
  return defenderCategory ? troopTypeMeaning(defenderCategory) : "troops";
};

const enemyOf = (card: SiteCard): TroopType | undefined => card.beast?.combatClass ?? card.defenderCategory;

const forecastOf = (
  card: SiteCard,
  army: AttackingArmy,
  facing: Facing | undefined,
  bane: BaneCut | undefined,
  look: HudLook,
  result: UiNode | null,
): UiBox =>
  fightForecast(
    {
      army,
      guard: card.guard,
      facing,
      beast: card.beast,
      enemyCategory: enemyOf(card),
      figures: card.figures,
      guardIcon: guardIconOf(card),
      siteGuard: true,
      bane,
    },
    look,
    result,
  );

const isShortOfClearing = (facing: Facing | undefined): boolean => facing !== undefined && !clears(facing);

export const fightResult = (
  facing: Facing | undefined,
  siteGuard: boolean,
  reward: UiNode | null,
  look: HudLook,
): UiBox | null =>
  facing || reward
    ? spoilsRow([
        facing && outcomeLine(facing, siteGuard, look),
        facing?.fight.assumesRefill && text(words.fight.withRefill, look.type.label, look.tone.muted),
        reward,
      ])
    : null;

export const fightForecast = (forecast: FightForecast, look: HudLook, result: UiNode | null): UiBox => {
  const { army, guard, facing, siteGuard, bane } = forecast;
  return column(
    [
      fightArena(
        {
          label: words.army,
          art: army.art,
          before: army.troops,
          kept: facing && armyLeft(facing),
          category: army.category,
          details: attackerDetails(forecast),
        },
        guard === null
          ? undefined
          : {
              label: forecast.beast?.name ?? words.troops,
              art: forecast.guardIcon,
              before: guard,
              kept: facing?.fight.guardLeft,
              bane: siteGuard ? bane : undefined,
              category: forecast.enemyCategory,
              beast: forecast.beast !== undefined,
              details: enemyDetails(forecast, army.category),
            },
        look,
      ),
      result,
      isArmyLost(facing) && slotRestartLine(look),
    ],
    { gap: 12 },
  );
};

const attackerDetails = ({ army, figures }: FightForecast): UnitDetailsSubject | undefined =>
  army.category && {
    role: "player",
    name: sharedWords.frontierTroopNames[army.category].other,
    art: army.art,
    category: army.category,
    strength: army.troops,
    figures,
    staminaCosts: army.staminaCosts,
  };

const enemyDetails = (
  {
    beast,
    enemyCategory,
    guard,
    guardIcon,
    figures,
  }: Pick<FightForecast, "beast" | "enemyCategory" | "guard" | "guardIcon" | "figures">,
  vsCategory?: TroopType,
): UnitDetailsSubject | undefined =>
  enemyCategory && {
    role: beast ? "beast" : "enemyArmy",
    name: beast?.name ?? sharedWords.frontierTroopNames[enemyCategory].other,
    art: guardIcon,
    category: enemyCategory,
    strength: guard ?? undefined,
    figures,
    vsCategory,
  };

const outcomeLine = (facing: Facing, siteGuard: boolean, { type, tone }: HudLook): UiNode =>
  text(outcomeWord(facing, siteGuard), type.strong, outcomeTone(facing, tone), {
    element: { tag: "span", attributes: { "data-fight-outcome": "" } },
  });

const winsLater = ({ fight }: Facing): number | undefined =>
  fight.attacks !== undefined && fight.attacks > 1 ? fight.attacks : undefined;

const outcomeTone = (facing: Facing, tone: HudLook["tone"]) => {
  if (isArmyLost(facing)) return tone.bad;
  if (clears(facing)) return tone.good;
  return winsLater(facing) === undefined ? tone.muted : tone.ink;
};

const outcomeWord = (facing: Facing, siteGuard: boolean): string => {
  if (isArmyLost(facing)) return words.fight.armyLost;
  const attacks = winsLater(facing);
  if (!clears(facing) && attacks !== undefined) return words.opening.winsIn(attacks);
  if (!clears(facing)) return siteGuard ? words.fight.holds : words.fight.armyHolds;
  return words.fightResult.victory;
};

export const siteCardSays = (card: SiteCard): string | undefined => {
  const facing = fightOfCard(card);
  return facing && outcomeWord(facing, true);
};

const isCutShort = ({ amount, fits }: NonNullable<SiteCard["pay"]>): boolean => fits !== undefined && fits < amount;

const rewardOf = ({ pay, holdsOath, opensPost }: SiteCard, dimmed: boolean, look: HudLook): UiBox | null => {
  if (!pay && !holdsOath && !opensPost) return null;
  const { chip } = kitOf(look);
  const tint = dimmed ? "muted" : undefined;
  return row(
    [
      pay &&
        chip(formatShort(isCutShort(pay) ? pay.fits : pay.amount, { signed: true }), {
          iconUrl: iconUrl(pay.icon),
          tint: tint ?? "good",
        }),
      pay && isCutShort(pay) && chip(words.restDidNotFit, { label: words.storage, tint: "bad" }),
      holdsOath && chip(words.siteOath.label, { iconUrl: iconUrl("shrine"), tip: words.siteOath.rule, tint }),
      opensPost && chip(words.supplyPost.chip, { iconUrl: iconUrl("flag"), tip: words.supplyPost.rule, tint }),
    ],
    {
      gap: 8,
      align: "center",
      wrap: true,
      element: {
        tag: "span",
        attributes: { "data-fight-reward": "", ...(dimmed && { "data-dimmed": "" }) },
      },
    },
  );
};

const standingHead = (card: SiteCard, bane: BaneCut | undefined, openHelp: () => void, look: HudLook): UiBox =>
  card.boss
    ? bossWorths(card.boss, { art: guardIconOf(card), troops: card.guard ?? card.boss.now.troops }, openHelp, look)
    : guardHead(card, bane, look);

export const bossMovedToHelp = (card: SiteCard, look: HudLook): UiChildren =>
  card.boss && isLowFight(look, card.verb)
    ? [
        bossWorths(card.boss, { art: guardIconOf(card), troops: card.guard ?? card.boss.now.troops }, undefined, look),
        bossWins(card.boss, look),
      ]
    : [];

const guardHead = (card: SiteCard, bane: BaneCut | undefined, look: HudLook): UiBox => {
  const { type, tone } = look;
  const species = card.beast?.name === siteTitle(card) ? undefined : card.beast?.name;
  const beside = [species !== undefined && text(species, type.label, tone.muted), rewardOf(card, false, look)];
  if (typeof card.guard !== "number") return besideHead(siteMark(card, look), beside);
  const strength = formatAmount(card.guard);
  const category = enemyOf(card);
  const art = guardIconOf(card);
  return guardedBy({
    label: `${card.beast?.name ?? words.troops} ${strength}`,
    portrait: {
      art,
      category,
      beast: card.beast !== undefined,
      details: enemyDetails({ ...card, enemyCategory: category, guardIcon: art, figures: card.figures }),
    },
    watching: card.watching,
    strength: bane ? cutFigure(look, strength, type.strong, bane) : text(strength, type.strong, tone.ink),
    beside,
    look,
  });
};

const besideHead = (mark: UiBox, beside: UiChildren): UiBox =>
  row([mark, column(beside, { gap: 6, grow: 1 })], {
    gap: 12,
    align: "center",
    element: { tag: "div", attributes: { "data-site-head": "" } },
  });

export const guardedBy = ({
  label,
  portrait,
  watching = false,
  strength,
  beside,
  attributes,
  look,
}: {
  label: string;
  portrait: Parameters<typeof fightPortrait>[0];
  watching?: boolean;
  strength: UiNode;
  beside: UiChildren;
  attributes?: Record<string, string>;
  look: HudLook;
}): UiBox => {
  const side = watching ? "none" : "foe";
  return besideHead(
    kitOf(look).panel({
      face: "bare",
      gap: 4,
      align: "center",
      pad: [0, 8, 0, 0],
      label,
      attributes: { role: "group", "data-guard-token": "", "data-side": side, ...attributes },
      body: [fightPortrait(portrait, GUARD_PORTRAIT, look, side), strength],
    }),
    beside,
  );
};

const siteMark = (card: SiteCard, look: HudLook): UiBox =>
  kitOf(look).panel({
    face: "bare",
    width: SITE_MARK,
    height: SITE_MARK,
    align: "center",
    justify: "center",
    body: [image(iconUrl(card.beast ? guardIconOf(card) : TARGET_MARKS[card.site].icon), 36)],
  });

interface VerbFoot {
  line?: UiNode;
  note?: UiNode;
  actions?: UiChildren;
}

export const confirmedByEnter = (verb: SiteVerb | null, armyLost: boolean): (() => void) | undefined =>
  verb?.kind === "attack" && !verb.inFlight && !armyLost ? verb.onAttack : undefined;

export const siteVerbFoot = (
  verb: SiteVerb | null,
  { site, onRealm, look }: { site: string; onRealm?: () => void; look: HudLook },
): VerbFoot => {
  if (!verb) return {};
  if (verb.kind === "pickArmy") return { note: pickArmyLine(look) };
  return {
    line: verbLine(verb, site, look),
    note: footNote(verb, site, look),
    actions: [
      onRealm && kitOf(look).button(words.realm, onRealm, { iconUrl: iconUrl("realm") }),
      verb.kind === "move"
        ? kitOf(look).button(words.move, verb.onMove, { kind: "primary", iconUrl: iconUrl("move") })
        : attackButton(verb, look),
    ],
  };
};

const attackButton = (verb: Exclude<SiteOrder, { kind: "move" }>, look: HudLook): UiBox => {
  const attacks = verb.kind === "attack";
  return kitOf(look).button(words.attack, attacks ? verb.onAttack : () => {}, {
    kind: "danger",
    iconUrl: iconUrl("attack"),
    busy: attacks ? inFlightWord(verb.inFlight, "attack", words.attacking) : undefined,
    disabled: !attacks,
    end: attacks ? attackStamina(verb.stamina, look) : undefined,
    endWords: attacks ? words.unitDetails.staminaCost(verb.stamina) : undefined,
  });
};

export const inFlightWord = (
  inFlight: OrderInFlight | undefined,
  own: OrderInFlight,
  word: string,
): string | undefined => inFlight && (inFlight === own ? word : words.onItsWay);

const verbLine = (verb: SiteOrder, site: string, { type, tone }: HudLook): UiNode | undefined => {
  const refusal = verb.kind === "blocked" ? verb.reason : verb.kind === "attack" && !verb.inFlight && verb.refused;
  const line = refusal || (verb.kind === "move" ? words.tooFarFrom(site) : undefined);
  return line === undefined
    ? undefined
    : text(line, type.body, refusal ? tone.bad : tone.ink, {
        element: { tag: "p", attributes: { role: "status" } },
      });
};

const footNote = (verb: SiteOrder, site: string, look: HudLook): UiNode | undefined => {
  if (verb.kind === "attack" || verb.kind === "blocked") return undefined;
  if (verb.kind === "move") return pricesOf(verb.prices, look);
  const short = verb.kind === "short";
  return kitOf(look).notice({
    face: "plain",
    tint: short ? "bad" : "warn",
    urgent: short,
    line: reasonLine(heldBack(verb, site)),
  });
};

export const pricesOf = (
  prices: readonly (Price & { short?: boolean })[],
  look: HudLook,
  options?: { wraps: boolean },
): UiBox => {
  if (prices.length === 0) return row([text(words.free, look.type.strong, look.tone.ink)]);
  return kitOf(look).price({
    ...options,
    amounts: prices.map(({ of, amount, short }) => {
      const { word, icon } = PRICE_FACES[of];
      if (!icon) throw new Error(`A price in ${of} has no icon`);
      return {
        iconUrl: iconUrl(icon),
        value: formatCharge(amount),
        label: word,
        short: short ? words.researchTree.states.short : undefined,
      };
    }),
  });
};

const heldBack = (verb: Extract<SiteOrder, { kind: "short" | "far" }>, site: string): Reason => {
  if (verb.kind === "far") return { kind: "failed", line: words.tooFarFrom(site) };
  const { cost, held, wait } = verb.stamina;
  return { kind: "short", of: "stamina", held, need: cost, wait };
};
