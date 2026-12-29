import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";
import { shortfallLine, type Wait } from "@/ui/design-system/kit/reasons";
import { type TroopFigures, words } from "@/ui/design-system/kit/words";
import { heldOaths } from "@bibliothecadao/eternum";
import { formatExact, formatWait, sharedWords, type TroopType } from "@bibliothecadao/types";

import { amountChange, iconLine, staminaBar } from "../army/army-parts";
import { oathName, oathRule } from "../army/oath-details";
import { combatMarkOf } from "../sites/combat-mark";
import { pricesOf } from "../sites/site-card-screen";
import { unitDetailsCard } from "../troops/unit-details-screen";
import { type SlotStart, type WheatChange, wheatStopLine, type wheatStopsAt } from "./deploy-plan";

export interface DeployTroopChoice {
  category: TroopType;
  name: string;
  art: IconMeaning;
  atHome: number;
}

export interface DeployScreen {
  troopSelection?: {
    choices: readonly DeployTroopChoice[];
    selected: TroopType | undefined;
    onPick: (category: TroopType) => void;
    figures: TroopFigures;
  };
  art: IconMeaning | undefined;
  troopsAtHome: number | undefined;
  count: number | undefined;
  amount: { most: number; max: number };
  onCount: (count: number) => void;
  start: SlotStart | undefined;
  slots: { open: SlotStart[] | undefined; onPick: (slot: number) => void };
  atCap: boolean;
  troopsWait: number | undefined;
  wheatCost: number | undefined;
  wheat: WheatChange | undefined;
  tile: "open" | "none" | undefined;
  canDeploy: boolean;
  sending: boolean;
  onDeploy: () => void;
  wheatLimit:
    | (NonNullable<ReturnType<typeof wheatStopsAt>> & { held: number; perTroop: number; wait: Wait | undefined })
    | undefined;
  onGoToRealm: () => void;
  onClose: () => void;
}

const TROOP_PORTRAIT = 28;
const MOST_IN_HEAD = 2;
const TROOP_GAP = 4;
const SLOT = { widest: 72, gap: 6, label: 40, side: 10 } as const;
const OATH_SIZE = 24;
const WHEAT_SIGN = 20;

export const deployScreen = (view: DeployScreen, { look, width, height }: FrameSpace): UiBox => {
  const { start, slots, onClose } = view;
  const [, right, , left] = look.window.bodyPad;
  const troops = view.troopSelection && view.troopSelection.choices.length > 0 ? view.troopSelection : undefined;
  const inHead = troops && troops.choices.length <= MOST_IN_HEAD ? troops : undefined;
  return kitOf(look).frame({
    title: inHead ? { spoken: words.deployWord } : words.deployWord,
    cue: inHead && [troopsInHead(inHead, look)],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: onClose },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    over: [view.wheatLimit?.troops === 0 && wheatShort(view.wheatLimit, view.onGoToRealm, look)],
    actions: deployActions(view, look),
    body: [
      column(
        [
          troops && !inHead && troopChoices(troops, look),
          view.amount.most > 0 && deploySize(view, look),
          slots.open &&
            slots.open.length > 0 &&
            openSlots(slots.open, start?.slot, slots.onPick, width - left - right, look),
          start !== undefined && start.oaths !== 0 && keptOaths(start.oaths, look),
          view.atCap && kitOf(look).notice({ tint: "bad", line: sharedWords.revert.armyLimit }),
          view.troopsAtHome === 0
            ? kitOf(look).notice({
                tint: "bad",
                line:
                  view.troopsWait === undefined
                    ? words.noTroopsAtHome
                    : words.noTroopsUntil(formatWait(view.troopsWait)),
              })
            : view.tile === "none" && kitOf(look).notice({ tint: "warn", line: words.noOpenTile }),
          offersDeploy(view) && view.wheat && view.count ? wheatSpent(view.wheat, look) : null,
        ],
        { gap: 8 },
      ),
    ],
  });
};

const offersDeploy = (view: DeployScreen): view is DeployScreen & { wheatCost: number } =>
  view.canDeploy && view.wheatCost !== undefined;

const deployButton = (
  { count = 0, art, sending, onDeploy, wheatCost }: DeployScreen & { wheatCost: number },
  look: HudLook,
): UiBox =>
  kitOf(look).button(words.deployWord, onDeploy, {
    kind: "primary",
    end: pricesOf([{ of: "wheat", amount: wheatCost }], look),
    endWords: words.deploy.deployCount(count),
    iconUrl: art && iconUrl(art),
    disabled: count === 0,
    busy: sending ? words.deploying : undefined,
  });

const wheatSpent = ({ now, after, paysNextTile }: WheatChange, look: HudLook): UiBox =>
  row(
    [
      image(iconUrl("wheat"), WHEAT_SIGN),
      amountChange(
        {
          now,
          after,
          tint: paysNextTile ? look.tone.ink : look.tone.bad,
          attributes: { "data-wheat-change": paysNextTile ? "pays" : "short" },
        },
        look,
      ),
    ],
    { gap: 6, align: "center" },
  );

const startBar = (stamina: StaminaBar, chosen: boolean, width: number, look: HudLook): UiBox =>
  row([{ ...staminaBar(stamina, look), grow: 1 }], {
    width,
    element: { tag: "span", attributes: chosen ? { "data-deploy-start": "" } : {} },
  });

const troopsInHead = (troops: NonNullable<DeployScreen["troopSelection"]>, look: HudLook): UiBox => {
  const [only, ...others] = troops.choices;
  return only && others.length === 0 ? onlyTroop(only, troops.figures, look) : troopChoices(troops, look);
};

const troopChoices = (
  { choices, selected, onPick, figures }: NonNullable<DeployScreen["troopSelection"]>,
  look: HudLook,
): UiBox =>
  row(
    choices.map((choice) => troopChoice(choice, choice.category === selected, onPick, figures, look)),
    { gap: TROOP_GAP, grow: 1, element: { tag: "div", label: words.deploy.troopType, attributes: { role: "group" } } },
  );

const troopPortrait = ({ category, art }: DeployTroopChoice, look: HudLook): UiBox => {
  const mark = combatMarkOf(category);
  return kitOf(look).portrait(iconUrl(art, 128), false, TROOP_PORTRAIT, {
    side: "none",
    marks: { bottomRight: { iconUrl: iconUrl(mark.icon), label: mark.label, size: 20 } },
  });
};

const onlyTroop = (choice: DeployTroopChoice, figures: TroopFigures, look: HudLook): UiBox => {
  const { type, tone } = look;
  const { category, name, art, atHome } = choice;
  return row(
    [
      troopPortrait(choice, look),
      text(name, type.label, tone.muted, { lines: 1 }),
      text(formatExact(atHome), type.strong, tone.ink),
    ],
    {
      gap: 6,
      align: "center",
      element: {
        tag: "div",
        label: name,
        tip: unitDetailsCard({ role: "player", name, art, category, figures }, look),
        attributes: { "data-deploy-troop": "" },
      },
    },
  );
};

const troopChoice = (
  choice: DeployTroopChoice,
  chosen: boolean,
  onPick: (category: TroopType) => void,
  figures: TroopFigures,
  look: HudLook,
): UiBox => {
  const { category, name, art, atHome } = choice;
  const { type, tone } = look;
  return kitOf(look).panel({
    face: "quiet",
    chosen,
    key: String(category),
    grow: 1,
    pad: [4, 8, 6, 8],
    label: name,
    press: () => onPick(category),
    tip: unitDetailsCard({ role: "player", name, art, category, figures }, look),
    attributes: { "data-deploy-troop": "", "aria-pressed": String(chosen) },
    body: [
      row(
        [
          troopPortrait(choice, look),
          column([
            text(name, look.phone ? type.labelStrong : type.strong, tone.ink, { lines: 1, shrink: true }),
            text(formatExact(atHome), type.label, tone.muted),
          ]),
        ],
        { gap: 6, align: "center" },
      ),
    ],
  });
};

const deploySize = ({ troopSelection, count = 0, amount, onCount, wheatLimit }: DeployScreen, look: HudLook): UiBox => {
  const chosen = troopSelection?.choices.find(({ category }) => category === troopSelection.selected);
  return column(
    [
      kitOf(look).sizeRow({
        label: words.deploy.howMany(chosen?.name ?? words.troops),
        words: words.sizeRow,
        value: count,
        most: amount.most,
        max: amount.max,
        touch: look.phone,
        onSize: onCount,
      }),
      wheatLimit !== undefined &&
        wheatLimit.troops > 0 &&
        iconLine("wheat", wheatStopLine(wheatLimit), look, { "data-deploy-wheat": "" }),
    ],
    { gap: 6 },
  );
};

const openSlots = (
  open: SlotStart[],
  picked: number | undefined,
  onPick: (slot: number) => void,
  inner: number,
  look: HudLook,
): UiBox => {
  const room = (inner - SLOT.label - SLOT.gap * open.length) / open.length;
  const wide = Math.min(SLOT.widest, Math.floor(room));
  return row(
    [
      row([text(words.deploy.slot, look.type.caps, look.tone.muted, { lines: 1 })], { width: SLOT.label }),
      row(
        open
          .toSorted((one, other) => one.number - other.number)
          .map((each) => slotPlate(each, wide, each.slot === picked, () => onPick(each.slot), look)),
        { gap: SLOT.gap, element: { tag: "div", label: words.armySlots, attributes: { role: "group" } } },
      ),
    ],
    { gap: SLOT.gap, align: "center" },
  );
};

const slotPlate = (
  { number, start }: SlotStart,
  width: number,
  chosen: boolean,
  press: () => void,
  look: HudLook,
): UiBox =>
  kitOf(look).panel({
    face: "quiet",
    chosen,
    width,
    height: look.control,
    gap: 2,
    align: "center",
    justify: "center",
    label: `${words.army} ${number}`,
    press,
    attributes: { "aria-pressed": String(chosen) },
    body: [
      text(formatExact(number), look.type.strong, chosen ? look.tone.gold : look.tone.ink),
      start && startBar(start, chosen, width - SLOT.side * 2, look),
    ],
  });

const keptOaths = (oaths: number, look: HudLook): UiBox => {
  const held = heldOaths(oaths);
  return row(
    [
      row(
        held.map((oath) =>
          image(iconUrl(orderMeaning(oath)), OATH_SIZE, {
            element: {
              tag: "span",
              label: oathName(oath),
              tip: `${oathName(oath)}: ${oathRule(oath)}`,
              attributes: { role: "img" },
            },
          }),
        ),
        { gap: 4, element: { tag: "span", attributes: { "data-kept-oaths": String(oaths) } } },
      ),
      text(words.deploy.keptOaths(held.length), look.type.label, look.tone.ink, { shrink: true }),
    ],
    { gap: 6, align: "center", element: { tag: "p", attributes: { "data-deploy-kept-oaths": "" } } },
  );
};

const deployActions = (view: DeployScreen, look: HudLook): UiBox[] | undefined => {
  if (offersDeploy(view)) return [deployButton(view, look)];
  if (view.troopsAtHome === 0 && view.troopsWait === undefined)
    return [kitOf(look).button(words.build, view.onGoToRealm, { kind: "primary", iconUrl: iconUrl("barracks") })];
  return undefined;
};

const wheatShort = (
  { held, perTroop, wait }: NonNullable<DeployScreen["wheatLimit"]>,
  onGoToRealm: () => void,
  look: HudLook,
): UiBox =>
  kitOf(look).notice({
    tint: "bad",
    face: "plain",
    iconUrl: iconUrl("wheat"),
    line: shortfallLine({ kind: "short", of: "wheat", held, need: perTroop, wait }),
    action: kitOf(look).button(words.getWheat, onGoToRealm, { size: "small" }),
  });
