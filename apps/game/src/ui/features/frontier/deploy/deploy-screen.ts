import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { windowsOf } from "@/three/ui/ui-window";
import { type IconMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";
import { shortfallLine, type Wait } from "@/ui/design-system/kit/reasons";
import { type TroopFigures, words } from "@/ui/design-system/kit/words";
import { heldOaths } from "@bibliothecadao/eternum";
import { formatExact, formatWait, sharedWords, type TroopType } from "@bibliothecadao/types";

import { staminaBar } from "../army/army-parts";
import { oathName, oathRule } from "../army/oath-details";
import { combatMarkOf } from "../sites/combat-mark";
import { pricesOf } from "../sites/site-card-screen";
import { unitDetailsCard } from "../troops/unit-details-screen";
import { openSlotsByStamina, type SlotStart, wheatStopLine, type wheatStopsAt } from "./deploy-plan";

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

const TROOP_PORTRAIT = 46;
const TROOP_GAP = 4;
const START_BAR_WIDTH = 96;
const SLOT_SIZE = 32;
const OATH_SIZE = 24;

export const deployScreen = (view: DeployScreen, { look, width, height }: FrameSpace): UiBox => {
  const { start, slots, onClose } = view;
  return windowsOf(look).frame({
    title: words.deployWord,
    cue: [start?.start && startBar(start.start, look)],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: onClose },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    note: offersDeploy(view) ? pricesOf([{ of: "wheat", amount: view.wheatCost }], look) : undefined,
    actions: offersDeploy(view) ? [deployButton(view, look)] : undefined,
    body: [
      column(
        [
          view.troopSelection && view.troopSelection.choices.length > 0 && troopChoices(view.troopSelection, look),
          view.amount.most > 0 && deploySize(view, look),
          slots.open && slots.open.length > 0 && openSlots(slots.open, start?.slot, slots.onPick, look),
          start !== undefined && start.oaths !== 0 && keptOaths(start.oaths, look),
          view.atCap && kitOf(look).notice({ tint: "bad", line: sharedWords.revert.armyLimit }),
          ...(view.troopsAtHome === 0
            ? noTroops(view, look)
            : [view.tile === "none" && kitOf(look).notice({ tint: "warn", line: words.noOpenTile })]),
          view.wheatLimit?.troops === 0 && wheatShort(view.wheatLimit, view.onGoToRealm, look),
        ],
        { gap: 12 },
      ),
    ],
  });
};

const offersDeploy = (view: DeployScreen): view is DeployScreen & { wheatCost: number } =>
  view.canDeploy && view.wheatCost !== undefined;

const deployButton = ({ count = 0, art, sending, onDeploy }: DeployScreen, look: HudLook): UiBox =>
  kitOf(look).button(words.deployWord, onDeploy, {
    kind: "primary",
    end: text(formatExact(count), look.type.control, look.tone.ink),
    endWords: words.deploy.deployCount(count),
    iconUrl: art && iconUrl(art),
    disabled: count === 0,
    busy: sending ? words.deploying : undefined,
  });

const startBar = (stamina: StaminaBar, look: HudLook): UiBox =>
  row([staminaBar(stamina, look)], {
    width: START_BAR_WIDTH,
    element: { tag: "span", attributes: { "data-deploy-start": "" } },
  });

const troopChoices = (
  { choices, selected, onPick, figures }: NonNullable<DeployScreen["troopSelection"]>,
  look: HudLook,
): UiBox =>
  row(
    choices.map((choice) => troopChoice(choice, choice.category === selected, onPick, figures, look)),
    { gap: TROOP_GAP, element: { tag: "div", label: words.deploy.troopType, attributes: { role: "group" } } },
  );

const troopChoice = (
  { category, name, art, atHome }: DeployTroopChoice,
  chosen: boolean,
  onPick: (category: TroopType) => void,
  figures: TroopFigures,
  look: HudLook,
): UiBox => {
  const kit = kitOf(look);
  const { type, tone } = look;
  const mark = combatMarkOf(category);
  return kit.plate(
    column(
      [
        kit.portrait(iconUrl(art, 128), false, TROOP_PORTRAIT, {
          marks: { bottomRight: { iconUrl: iconUrl(mark.icon), label: mark.label, size: 20 } },
        }),
        text(name, type.strong, tone.ink, { lines: 1, shrink: true }),
        text(formatExact(atHome), type.label, tone.muted),
      ],
      {
        key: String(category),
        grow: 1,
        gap: 2,
        pad: [8, 4, 8, 4],
        align: "center",
        element: {
          tag: "button",
          label: name,
          press: () => onPick(category),
          tip: unitDetailsCard({ role: "player", name, art, category, figures }, look),
          attributes: { "data-deploy-troop": "", "aria-pressed": String(chosen) },
        },
      },
    ),
    { face: "well", chosen },
  );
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
      wheatLimit !== undefined && wheatLimit.troops > 0 && wheatLine(wheatStopLine(wheatLimit), look),
    ],
    { gap: 6 },
  );
};

const wheatLine = (line: string, { type, tone }: HudLook): UiBox =>
  row([image(iconUrl("wheat"), 16), text(line, type.label, tone.muted, { shrink: true })], {
    gap: 6,
    align: "center",
    element: { tag: "p", attributes: { "data-deploy-wheat": "" } },
  });

const openSlots = (
  open: SlotStart[],
  picked: number | undefined,
  onPick: (slot: number) => void,
  look: HudLook,
): UiBox =>
  row(
    [
      text(words.deploy.slot, look.type.caps, look.tone.muted),
      row(
        openSlotsByStamina(open).map(({ slot, number }) =>
          slotNumber(number, slot === picked, () => onPick(slot), look),
        ),
        { gap: 6, element: { tag: "div", label: words.armySlots, attributes: { role: "group" } } },
      ),
    ],
    { gap: 8, align: "center" },
  );

const slotNumber = (number: number, chosen: boolean, press: () => void, look: HudLook): UiBox =>
  kitOf(look).plate(
    row([text(formatExact(number), look.type.labelStrong, chosen ? look.tone.gold : look.tone.muted)], {
      key: String(number),
      width: SLOT_SIZE,
      height: SLOT_SIZE,
      align: "center",
      justify: "center",
      element: {
        tag: "button",
        label: `${words.army} ${number}`,
        press,
        attributes: { "aria-pressed": String(chosen) },
      },
    }),
    { face: "round", chosen },
  );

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

const noTroops = ({ troopsWait, onGoToRealm }: DeployScreen, look: HudLook): UiNode[] => {
  const kit = kitOf(look);
  if (troopsWait !== undefined) return [kit.notice({ tint: "bad", line: words.noTroopsUntil(formatWait(troopsWait)) })];
  return [
    kit.notice({ tint: "bad", line: words.noTroopsAtHome }),
    kit.button(words.build, onGoToRealm, { kind: "primary", iconUrl: iconUrl("barracks") }),
  ];
};

const wheatShort = (
  { held, perTroop, wait }: NonNullable<DeployScreen["wheatLimit"]>,
  onGoToRealm: () => void,
  look: HudLook,
): UiBox =>
  kitOf(look).notice({
    tint: "bad",
    iconUrl: iconUrl("wheat"),
    line: shortfallLine({ kind: "short", of: "wheat", held, need: perTroop, wait }),
    action: kitOf(look).button(words.getWheat, onGoToRealm, { size: "small" }),
  });
