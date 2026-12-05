import { ActionNotAppliedError } from "@/sync/action-outcome";
import { frontierSeasonOnePreset } from "../../../../../../../config/source/frontier/season-one";
import { deepLossForArmy, emptyTransferLoadout, oathBit } from "@bibliothecadao/eternum";
import { nativeOathConstants as oaths } from "@bibliothecadao/eternum/game-client";
import {
  formatDuration,
  RESOURCE_PRECISION,
  type AspectId,
  type Troops,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";

import type { UnitRelicBoost } from "../troops/unit-details-popover";
import type { DeepGarrisonSlot, DeepSide, DeepSiteProps, DeepTransfer } from "./deep-site-view";

const TICK_SECONDS = 120;
const deep = frontierSeasonOnePreset.deep;
const LOSS_PER_TICK = deep.lossPerTick;

const slot = (
  slot: number,
  ownerName: string,
  aspectId: AspectId,
  side: DeepSide,
  category: Troops["category"],
  count: number,
  share: number,
  cap = 9_000,
  oathMask = 0,
  relics: readonly UnitRelicBoost[] = [],
): DeepGarrisonSlot => {
  const drain =
    Number(deepLossForArmy(oathMask, BigInt(LOSS_PER_TICK) * RESOURCE_PRECISION_BIGINT, 0)) / RESOURCE_PRECISION;
  return {
    slot,
    ownerName,
    aspectId,
    side,
    troops: { category, tier: "T1" },
    oaths: oathMask,
    relics,
    count,
    drain,
    cap,
    share,
    timeLeft: formatDuration(Math.ceil(count / drain) * TICK_SECONDS, { days: false }),
  };
};

const noop = () => {};
const knights = { category: "Knight", tier: "T1" } as const;
const base = { onClose: noop, ring: 0 };
const rates = {
  tickSeconds: TICK_SECONDS,
  glory: deep.buildingPay.center,
  height: 0,
  essence: 0,
  labor: 0,
  bar: null,
  baseDrain: LOSS_PER_TICK,
};
const altarRates = {
  ...rates,
  bar: { perTick: deep.buildingPay.ring, charge: 48, threshold: deep.altarThreshold },
  glory: deep.buildingPay.ring,
};

const ownAndAlly = [
  slot(0, "Kael", 2, "own", "Knight", 1_498, 65, 9_000, oathBit(oaths.VITRIOL) | oathBit(oaths.PROTECTION), [
    { kind: "Ward", percentBps: 1_500, secondsLeft: 1_200 },
  ]),
  slot(1, "Mira", 2, "ally", "Archer", 800, 35, 9_000, oathBit(oaths.POWER)),
];
const rivals = [
  slot(1, "Vex", 1, "rival", "Paladin", 1_200, 60, 9_000, oathBit(oaths.POWER) | oathBit(oaths.GIANTS), [
    { kind: "Blade", percentBps: 2_000, secondsLeft: 900 },
  ]),
  slot(0, "Taro", 1, "rival", "Knight", 800, 40),
];

const army = {
  kind: "army",
  count: 1_200,
  loadout: {
    ...emptyTransferLoadout,
    oaths: oathBit(oaths.POWER),
    active: [{ kind: "Blade", rank: 4, secondsLeft: 4800, expiresAt: 5100 }],
    unused: [{ kind: "Ward", rank: 3 }],
  },
} as const;

const openSlot = { kind: "deep-slot", count: 0, loadout: emptyTransferLoadout } as const;
const heldSlot = {
  kind: "deep-slot",
  count: 1_498,
  loadout: {
    ...emptyTransferLoadout,
    oaths: ownAndAlly[0]!.oaths,
    active: [{ kind: "Ward", rank: 3, secondsLeft: 1200, expiresAt: 1500 }],
  },
} as const;

const LAST_GUARD_COUNT = 500;

export function deepTransferFixture(
  mode: "guard" | "reinforce" | "withdraw",
  lastGuard?: "bare" | "loaded",
): DeepTransfer {
  const withdrawing = mode === "withdraw";
  const held = lastGuard
    ? { ...heldSlot, count: LAST_GUARD_COUNT, loadout: lastGuard === "bare" ? emptyTransferLoadout : heldSlot.loadout }
    : heldSlot;
  const source = withdrawing ? held : army;
  const target = withdrawing ? army : mode === "guard" ? openSlot : held;
  return {
    slot: mode === "guard" ? 3 : 0,
    most: source.count,
    read: () => ({
      source,
      target,
      most: source.count,
      known: true,
      taken: false,
      waiting: false,
      lastGuard: lastGuard !== undefined,
      armyLabel: "1,200 Knights",
    }),
    onRelics: noop,
    onSend: async () => {
      if (lastGuard === "bare") throw new ActionNotAppliedError("transfer loadout changed");
      return "0x1";
    },
  };
}

/** The card's states on fixtures of its props: what the lab draws and the test asserts. */
export const DEEP_SITE_CASES = {
  "Hyperstructure archive, open, its beast, army in reach": {
    ...base,
    site: "foundation",
    rates: { ...rates, height: deep.buildingPay.center },
    guard: { kind: "beast", category: "Knight", troops: 15_000 },
    order: { kind: "attack", verb: "attack", stamina: 30, onAct: noop },
  },
  "Hyperstructure archive held by the player and an ally, army beside": {
    ...base,
    site: "foundation",
    rates: { ...rates, height: deep.buildingPay.center },
    guard: {
      kind: "taken",
      ownerName: "Kael",
      aspectId: 2,
      side: "own",
      slots: ownAndAlly,
      mayAdd: true,
      alliesMayGuard: true,
      gloryWon: 148,
    },
    order: {
      kind: "guard",
      reinforce: true,
      troops: knights,
      guard: deepTransferFixture("reinforce"),
      withdraw: deepTransferFixture("withdraw"),
    },
  },
  "Altar of banes held by a rival Aspect, attack ready": {
    ...base,
    ring: 1,
    site: "altar",
    rates: altarRates,
    guard: {
      kind: "taken",
      ownerName: "Vex",
      aspectId: 1,
      side: "rival",
      slots: rivals,
      mayAdd: true,
      alliesMayGuard: true,
      gloryWon: undefined,
    },
    order: { kind: "attack", verb: "attack", stamina: 30, onAct: noop },
  },
  "Hyperstructure archive held and undefended": {
    ...base,
    site: "foundation",
    rates: { ...rates, height: deep.buildingPay.center },
    guard: {
      kind: "taken",
      ownerName: "Kael",
      aspectId: 2,
      side: "own",
      slots: [],
      mayAdd: true,
      alliesMayGuard: true,
      gloryWon: 148,
    },
    order: {
      kind: "guard",
      reinforce: false,
      troops: knights,
      guard: deepTransferFixture("guard"),
    },
  },
  "Ethereal mine held by an ally, where only its owner guards": {
    ...base,
    ring: 1,
    site: "mine",
    rates: { ...rates, glory: 0, labor: deep.minePerTick },
    guard: {
      kind: "taken",
      ownerName: "Mira",
      aspectId: 2,
      side: "ally",
      slots: [slot(0, "Mira", 2, "ally", "Archer", 4_000, 100)],
      mayAdd: false,
      alliesMayGuard: false,
      gloryWon: undefined,
    },
    order: "ownerOnly",
  },
  "Bane altar held by the player's Aspect, no army beside": {
    ...base,
    ring: 1,
    site: "altar",
    rates: altarRates,
    guard: {
      kind: "taken",
      ownerName: "Mira",
      aspectId: 2,
      side: "ally",
      slots: [slot(0, "Mira", 2, "ally", "Archer", 4_000, 100)],
      mayAdd: true,
      alliesMayGuard: true,
      gloryWon: undefined,
    },
    order: "noAdjacent",
  },
  "Hyperstructure archive, every guard slot full": {
    ...base,
    site: "foundation",
    rates: { ...rates, height: deep.buildingPay.center },
    guard: {
      kind: "taken",
      ownerName: "Kael",
      aspectId: 2,
      side: "ally",
      slots: [
        slot(3, "Arn", 2, "ally", "Knight", 2_000, 25),
        slot(2, "Bel", 2, "ally", "Archer", 2_000, 25),
        slot(1, "Mira", 2, "ally", "Paladin", 2_000, 25),
        slot(0, "Kael", 2, "ally", "Knight", 2_000, 25),
      ],
      mayAdd: true,
      alliesMayGuard: true,
      gloryWon: undefined,
    },
    order: "slotsFull",
  },
  "Essence core held, seen by a spectator": {
    ...base,
    ring: 1,
    site: "core",
    rates: { ...rates, glory: 0, essence: deep.corePerTick },
    guard: {
      kind: "taken",
      ownerName: "Vex",
      aspectId: 1,
      side: "held",
      slots: rivals,
      mayAdd: false,
      alliesMayGuard: false,
      gloryWon: undefined,
    },
    order: "pickArmy",
  },
  "Hyperstructure archive, the beast's fight forecast": {
    ...base,
    site: "foundation",
    rates: { ...rates, height: deep.buildingPay.center },
    guard: { kind: "beast", category: "Knight", troops: 15_000 },
    fight: {
      army: 12_400,
      defender: 15_000,
      attackerTroops: { category: "Knight", tier: "T1" },
      defenderTroops: { category: "Knight", tier: "T1" },
      result: { troopsLost: 4_580, guardLeft: 0 },
    },
    order: { kind: "attack", verb: "attack", stamina: 30, onAct: noop },
  },
  "Altar of banes, the rival guard's fight forecast": {
    ...base,
    ring: 1,
    site: "altar",
    rates: altarRates,
    guard: {
      kind: "taken",
      ownerName: "Vex",
      aspectId: 1,
      side: "rival",
      slots: rivals,
      mayAdd: true,
      alliesMayGuard: true,
      gloryWon: undefined,
    },
    fight: {
      army: 12_400,
      defender: 1_200,
      attackerTroops: { category: "Archer", tier: "T1" },
      defenderTroops: { category: "Paladin", tier: "T1" },
      result: { troopsLost: 550, guardLeft: 0 },
    },
    order: { kind: "attack", verb: "attack", stamina: 30, onAct: noop },
  },
  "Ethereal mine, its beast, army short of stamina": {
    ...base,
    ring: 1,
    site: "mine",
    rates: { ...rates, glory: 0, labor: deep.minePerTick },
    guard: { kind: "beast", category: "Knight", troops: 10_000 },
    order: { kind: "short", line: "Needs 30 stamina, holds 12" },
  },
  "Bane altar, its beast, army away": {
    ...base,
    ring: 1,
    site: "altar",
    rates: altarRates,
    guard: { kind: "beast", category: "Archer", troops: 15_000 },
    order: {
      kind: "move",
      prices: [
        { of: "stamina", amount: 30 },
        { of: "wheat", amount: 20 },
      ],
      onMove: noop,
    },
  },
  "Hyperstructure archive, one bare guard, Reinforce can be refused": {
    ...base,
    site: "foundation",
    rates: { ...rates, height: deep.buildingPay.center },
    guard: {
      kind: "taken",
      ownerName: "Kael",
      aspectId: 2,
      side: "own",
      slots: [slot(0, "Kael", 2, "own", "Knight", LAST_GUARD_COUNT, 100)],
      mayAdd: true,
      alliesMayGuard: true,
      gloryWon: 148,
    },
    order: {
      kind: "guard",
      reinforce: true,
      troops: knights,
      guard: deepTransferFixture("reinforce", "bare"),
      withdraw: deepTransferFixture("withdraw", "bare"),
    },
  },
  "Hyperstructure archive, last guard with Oaths, Withdraw": {
    ...base,
    site: "foundation",
    rates: { ...rates, height: deep.buildingPay.center },
    guard: {
      kind: "taken",
      ownerName: "Kael",
      aspectId: 2,
      side: "own",
      slots: [
        slot(
          0,
          "Kael",
          2,
          "own",
          "Knight",
          LAST_GUARD_COUNT,
          100,
          9_000,
          heldSlot.loadout.oaths,
          ownAndAlly[0]!.relics,
        ),
      ],
      mayAdd: true,
      alliesMayGuard: true,
      gloryWon: 148,
    },
    order: {
      kind: "guard",
      reinforce: true,
      troops: knights,
      guard: deepTransferFixture("reinforce", "loaded"),
      withdraw: deepTransferFixture("withdraw", "loaded"),
    },
  },
} as const satisfies Record<string, DeepSiteProps>;
