import {
  nativeFragmentConstants,
  SHOP_ITEM_PRICE,
  type NativeFactStore,
  type NativeRows,
  type ShopItemKind,
} from "@bibliothecadao/eternum/game-client";
import { BiomeType, FRAGMENT_SPEND_COMMANDS, getHexesWithinRadius } from "@bibliothecadao/types";
import { armyRealmSpire, type FragmentSpendCommand, isAtExpeditionSpire } from "@bibliothecadao/eternum";
import { nativeCommandBits } from "../../../../../contracts/l3/world-native/schema/commands.gen";
import { nativeBindings } from "@/runtime/world/native-bindings";
import { armyBar } from "@/ui/features/frontier/hud/dock-armies";
import { SPIRE_ARMY, SPIRE_DAY_NOW } from "@/ui/features/frontier/spire-fixture";

import { fragmentGiftEventId, type GiftedSealCode } from "@realms-world/identity";
import { freshPlace, LAB_GAME, wire, type LabCommand, type LabFact, type LabScenario } from "@/testing/frontier/facts";
import { type AbiItem, decodeCommandValue } from "@/testing/frontier/command-abi";
import { labQuestRulesFact } from "./quest-scenario";
import { seedArmyRelics } from "./relics-scenario";
import { revealedTile, spireScenario } from "./spire-scenario";
import { realmSlotKey } from "@bibliothecadao/eternum/troop-stamina";

const FRAGMENTS_HELD = 1_500n;
const STAMINA_LEFT = 20n;
const INITIAL_REFILLS = 2;
const FRAGMENTS_KEY = "0xf7a1";
const SEAL_KEY = "0x5ea1";
const WELCOME_KEY = "0x9ac1";
const ITEM_KEY_BASE = 0x17e0;

const ITEM_INDEX: Record<ShopItemKind, number> = {
  StaminaRefill: 0,
  OathReroll: 1,
  FillRelics: 2,
  Sword: 3,
  Shield: 4,
};

export const shopScenario = (): LabScenario => {
  const spire = spireScenario();
  const { store } = spire;
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  holdFragments(store, spire.player, FRAGMENTS_HELD);
  store.applyFacts([
    labQuestRulesFact(),
    accountItemHeld(spire.player, "StaminaRefill", INITIAL_REFILLS),
    ...seedArmyRelics(spire.startsAt),
    ...musteredInFirstSlot(store, army, spire.startsAt),
  ] as never);
  return {
    ...spire,
    answer: (command, chain, now) => {
      if (command.kind === "UseItem") return itemUsed(command, chain, spire.player, now);
      if (command.kind === "BuyItem") return itemBought(command, chain, spire.player);
      if (command.kind === "BuySeal") return sealBought(chain, spire.player, now);
      if (command.kind === "BuyGiftSeal")
        return [fragmentsSpent(chain, spire.player, BigInt(nativeFragmentConstants.SEAL_FRAGMENTS))];
      return spire.answer(command, chain, now);
    },
  };
};

const REPEATED_REFILLS = 5;

export const refillsScenario = (): LabScenario => {
  const shop = shopScenario();
  shop.store.applyFacts([accountItemHeld(shop.player, "StaminaRefill", REPEATED_REFILLS)] as never);
  return { ...shop, later: stepTiredFromTheSpire };
};

const TOO_LITTLE_TO_EXPLORE = 5n;

const stepTiredFromTheSpire = (chain: NativeFactStore, now: number): LabFact[] => {
  const army = chain.entityOccupancy(1, SPIRE_ARMY)!;
  const spire = armyRealmSpire(chain, 1, SPIRE_ARMY, SPIRE_DAY_NOW)!;
  const taken = new Set([...chain.rows("TileOccupancy")].map(({ col, row }) => `${col},${row}`));
  const isClear = ({ col, row }: { col: number; row: number }) =>
    !taken.has(`${col},${row}`) && !isAtExpeditionSpire(spire, { x: col, y: row });
  const isSeen = ({ col, row }: { col: number; row: number }) =>
    Boolean(chain.get("TileOpt", { game_id: 1, alt: false, col, row }));
  const open = getHexesWithinRadius(army.col, army.row, 3).filter(isClear);
  const clear = open.find(isSeen) ?? open[0];
  if (!clear) throw new Error("No tile lies clear of the spire");
  const { owner } = chain.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const slot = chain.require("RealmSlot", realmSlotKey({ game_id: 1, owner }, 0));
  return [
    ...(isSeen(clear) ? [] : [revealedTile("0x1ac2", clear, BiomeType.Underground)]),
    {
      model: "RealmSlot",
      key: chain.wireKeyOf("RealmSlot", slot)!,
      value: wire({ ...slot, stamina: { amount: TOO_LITTLE_TO_EXPLORE, settled_at: now, remainder: 0 } }),
    },
    { model: "TileOccupancy", key: chain.wireKeyOf("TileOccupancy", army)!, value: null },
    { model: "TileOccupancy", key: "0x1ac1", value: wire({ ...army, col: clear.col, row: clear.row }) },
  ];
};

const musteredInFirstSlot = (store: NativeFactStore, army: NativeRows["ExplorerTroops"], now: number): LabFact[] => {
  const slot = realmSlotKey(army, 0);
  return [
    {
      model: "ExplorerTroops",
      key: store.wireKeyOf("ExplorerTroops", army)!,
      value: wire({ ...army, troops: { ...army.troops, stamina: { Slot: slot.slot } } }),
    },
    {
      model: "RealmSlot",
      key: store.wireKeyOf("RealmSlot", slot) ?? "0x5a01",
      value: wire({
        ...slot,
        ...freshPlace(store.require("ArmyDay", { game_id: 1, explorer_id: army.explorer_id }).day),
        explorer_id: army.explorer_id,
        stamina: { amount: STAMINA_LEFT, settled_at: now, remainder: 0 },
      }),
    },
  ];
};

export const bagScenario = (): LabScenario => {
  const shop = shopScenario();
  const player = BigInt(shop.player);
  shop.store.applyFacts([
    accountItemHeld(shop.player, "StaminaRefill", 2),
    accountItemHeld(shop.player, "OathReroll", 3),
    accountItemHeld(shop.player, "FillRelics", 1),
    { model: "Seal", key: SEAL_KEY, value: wire({ game_id: 1, account: player, granted_at: BigInt(shop.startsAt) }) },
    {
      model: "PackClaimed",
      key: WELCOME_KEY,
      value: wire({ game_id: 1, account: player, pack_id: "Welcome", claimed: true }),
    },
  ] as never);
  return { ...shop, gifted: BAG_GIFTS };
};

const giftCode = (purchaseId: string, code: string, redeemedAt: number | null): GiftedSealCode => ({
  eventId: fragmentGiftEventId(LAB_GAME.chainId, LAB_GAME.gameId, purchaseId),
  chainId: LAB_GAME.chainId,
  gameId: LAB_GAME.gameId,
  purchaseId,
  kind: "seal",
  redeemed: redeemedAt !== null,
  redeemedAt,
  code,
});

const BAG_GIFTS: readonly GiftedSealCode[] = [
  giftCode("0x91f1", "K7QM2XWP", null),
  giftCode("0x91f2", "R4TN8BZD", 1_765_000_000),
];

const itemKindSent = (command: LabCommand): ShopItemKind =>
  (
    decodeCommandValue(nativeBindings.commandAbi as unknown as AbiItem[], command.span) as unknown as {
      value: { item_kind: { kind: ShopItemKind } };
    }
  ).value.item_kind.kind;

const itemUsed = (command: LabCommand, chain: NativeFactStore, player: string, now: number): LabFact[] => {
  const kind = itemKindSent(command);
  const current = chain.get("AccountItem", { game_id: 1, account: BigInt(player), item_kind: kind })?.count ?? 0;
  if (current < 1) throw new Error("item not held");
  const consumed = accountItemHeld(player, kind, current - 1);
  if (kind === "StaminaRefill") {
    const explorerId = BigInt(command.fields.explorer_id);
    return [consumed, refillTaken(chain, explorerId, now)];
  }
  return [consumed];
};

const refillTaken = (chain: NativeFactStore, explorerId: bigint, now: number): LabFact => {
  const army = chain.require("ExplorerTroops", { game_id: 1, explorer_id: explorerId });
  if (!("Slot" in army.troops.stamina)) throw new Error("army has no slot");
  const slotKey = realmSlotKey(army, army.troops.stamina.Slot);
  const slot = chain.require("RealmSlot", slotKey);
  const { stamina, nextRefill } = armyBar(chain, army, now);
  if (!stamina || nextRefill === undefined) throw new Error("army bar unknown");
  if (stamina.current >= stamina.max) throw new Error("stamina is already full");
  if (nextRefill === 0) throw new Error("no refill left today");
  return {
    model: "RealmSlot",
    key: chain.wireKeyOf("RealmSlot", slotKey)!,
    value: wire({
      ...slot,
      refills: slot.refills + 1,
      stamina: { amount: BigInt(stamina.current + nextRefill), settled_at: now, remainder: 0 },
    }),
  };
};

const itemBought = (command: LabCommand, chain: NativeFactStore, player: string): LabFact[] => {
  const kind = itemKindSent(command);
  const quantity = Number(command.fields.quantity ?? 1);
  const cost = BigInt(SHOP_ITEM_PRICE[kind] * quantity);
  const current = chain.get("AccountItem", { game_id: 1, account: BigInt(player), item_kind: kind })?.count ?? 0;
  return [fragmentsSpent(chain, player, cost), accountItemHeld(player, kind, current + quantity)];
};

export const accountItemHeld = (player: string, kind: ShopItemKind, count: number): LabFact => ({
  model: "AccountItem",
  key: `0x${(ITEM_KEY_BASE + ITEM_INDEX[kind]).toString(16)}`,
  value: wire({ game_id: 1, account: BigInt(player), item_kind: kind, count }),
});

const sealBought = (chain: NativeFactStore, player: string, now: number): LabFact[] => {
  const seal = { game_id: 1, account: BigInt(player), granted_at: BigInt(now) };
  return [
    { model: "Seal", key: SEAL_KEY, value: wire(seal) },
    fragmentsSpent(chain, player, BigInt(nativeFragmentConstants.SEAL_FRAGMENTS)),
  ];
};

export const holdFragments = (store: NativeFactStore, player: string, balance: bigint) => {
  store.applyFacts([fragmentSpendsOpen(store), fragmentsHeld(player, balance)] as never);
};

const ALL_FRAGMENT_SPEND_BITS = FRAGMENT_SPEND_COMMANDS.reduce(
  (mask, command) => mask | BigInt(nativeCommandBits[command]),
  0n,
);

export const fragmentSpendsOpen = (
  store: NativeFactStore,
  commands: readonly FragmentSpendCommand[] = FRAGMENT_SPEND_COMMANDS,
): LabFact => {
  const rules = store.require("SliceRules", { game_id: 1 });
  const spends = commands.reduce((mask, command) => mask | BigInt(nativeCommandBits[command]), 0n);
  return {
    model: "SliceRules",
    key: store.wireKeyOf("SliceRules", rules)!,
    value: wire({ ...rules, command_mask: (BigInt(rules.command_mask) & ~ALL_FRAGMENT_SPEND_BITS) | spends }),
  };
};

export const fragmentSpendsClosed = (store: NativeFactStore): LabFact => fragmentSpendsOpen(store, []);

export const fragmentsHeldBy = (chain: NativeFactStore, player: string): bigint =>
  chain.get("Fragments", { game_id: 1, account: BigInt(player) })?.balance ?? 0n;

export const fragmentsSpent = (chain: NativeFactStore, player: string, fragments: bigint): LabFact => {
  const held = fragmentsHeldBy(chain, player);
  if (held < fragments) throw new Error("not enough fragments");
  return fragmentsHeld(player, held - fragments);
};

const fragmentsHeld = (player: string, balance: bigint): LabFact => {
  const row = { game_id: 1, account: BigInt(player), balance };
  return { model: "Fragments", key: FRAGMENTS_KEY, value: wire(row) };
};
