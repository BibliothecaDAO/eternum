import { nativeFragmentConstants, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { FRAGMENT_SPEND_COMMANDS } from "@bibliothecadao/types";
import type { FragmentSpendCommand } from "@bibliothecadao/eternum";
import { nativeCommandBits } from "../../../../../contracts/l3/world-native/schema/commands.gen";
import type { ShopItemKind, ShopPackId } from "@/ui/design-system/domain-icon-meaning";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { SHOP_ITEM_PRICE, SHOP_PACK_CONTENTS, SHOP_PACK_PRICE } from "@/ui/features/frontier/value/shop-items";

import { wire, type LabCommand, type LabFact, type LabScenario } from "./lab-chain";
import { armySpent, spireScenario } from "./spire-scenario";

const FRAGMENTS_HELD = 1_500n;
const STAMINA_LEFT = 20n;
const INITIAL_REFILLS = 2;
const FRAGMENTS_KEY = "0xf7a1";
const SEAL_KEY = "0x5ea1";
const ITEM_KEY_BASE = 0x17e0;
const PACK_KEY_BASE = 0x9ac0;

const ITEM_INDEX: Record<ShopItemKind, number> = {
  StaminaRefill: 0,
  OathReroll: 1,
  FillRelics: 2,
};

const PACK_INDEX: Record<ShopPackId, number> = {
  Welcome: 0,
  Expedition: 1,
  Refills10: 2,
  Rerolls10: 3,
};

export const shopScenario = (): LabScenario => {
  const spire = spireScenario();
  const { store } = spire;
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  holdFragments(store, spire.player, FRAGMENTS_HELD);
  store.applyFacts([
    accountItemHeld(spire.player, "StaminaRefill", INITIAL_REFILLS),
    {
      model: "ExplorerTroops",
      key: store.wireKeyOf("ExplorerTroops", army)!,
      value: wire({
        ...army,
        troops: {
          ...army.troops,
          stamina: { Inline: { amount: STAMINA_LEFT, settled_at: spire.startsAt, remainder: 0 } },
        },
      }),
    },
  ] as never);
  return {
    ...spire,
    answer: (command, chain, now) => {
      if (command.kind === "UseItem") return itemUsed(command, chain, spire.player, now);
      if (command.kind === "BuyItem") return itemBought(command, chain, spire.player);
      if (command.kind === "BuyPack") return packBought(command, chain, spire.player, now);
      if (command.kind === "BuySeal") return sealBought(chain, spire.player, now);
      if (command.kind === "BuyGiftSeal")
        return [fragmentsSpent(chain, spire.player, BigInt(nativeFragmentConstants.SEAL_FRAGMENTS))];
      return spire.answer(command, chain, now);
    },
  };
};

const itemUsed = (command: LabCommand, chain: NativeFactStore, player: string, now: number): LabFact[] => {
  const kind = command.fields.item_kind as ShopItemKind;
  const current = chain.get("AccountItem", { game_id: 1, account: BigInt(player), item_kind: kind })?.count ?? 0;
  if (current < 1) throw new Error("item not held");
  const consumed = accountItemHeld(player, kind, current - 1);
  if (kind === "StaminaRefill") {
    const rules = chain.require("SliceRules", { game_id: 1 });
    const max = BigInt(rules.troop_stamina_config.stamina_knight_max);
    return [consumed, armySpent(chain, BigInt(command.fields.explorer_id), -max, now)];
  }
  return [consumed];
};

const itemBought = (command: LabCommand, chain: NativeFactStore, player: string): LabFact[] => {
  const kind = command.fields.item_kind as ShopItemKind;
  const quantity = Number(command.fields.quantity ?? 1);
  const cost = BigInt(SHOP_ITEM_PRICE[kind] * quantity);
  const current = chain.get("AccountItem", { game_id: 1, account: BigInt(player), item_kind: kind })?.count ?? 0;
  return [fragmentsSpent(chain, player, cost), accountItemHeld(player, kind, current + quantity)];
};

const packBought = (command: LabCommand, chain: NativeFactStore, player: string, now: number): LabFact[] => {
  const packId = command.fields.pack_id as ShopPackId;
  const cost = BigInt(SHOP_PACK_PRICE[packId]);
  const contents = SHOP_PACK_CONTENTS[packId];
  const facts: LabFact[] = [];
  const held = chain.require("Fragments", { game_id: 1, account: BigInt(player) }).balance;
  if (held < cost) throw new Error("not enough fragments");
  facts.push(fragmentsHeld(player, held - cost + BigInt(contents.fragments)));
  for (const { kind, count } of contents.items) {
    const current = chain.get("AccountItem", { game_id: 1, account: BigInt(player), item_kind: kind })?.count ?? 0;
    facts.push(accountItemHeld(player, kind, current + count));
  }
  if (contents.onceOnly) {
    facts.push({
      model: "PackClaimed",
      key: `0x${(PACK_KEY_BASE + PACK_INDEX[packId]).toString(16)}`,
      value: wire({ game_id: 1, account: BigInt(player), pack_id: packId, claimed: true }),
    });
  }
  if (contents.boostDays > 0) {
    facts.push({
      model: "QuestBoost",
      key: "0xb005",
      value: wire({
        game_id: 1,
        account: BigInt(player),
        expires_at: BigInt(now + nativeFragmentConstants.WELCOME_PACK_BOOST_SECONDS),
      }),
    });
  }
  return facts;
};

const accountItemHeld = (player: string, kind: ShopItemKind, count: number): LabFact => ({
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

export const fragmentsSpent = (chain: NativeFactStore, player: string, fragments: bigint): LabFact => {
  const held = chain.require("Fragments", { game_id: 1, account: BigInt(player) }).balance;
  if (held < fragments) throw new Error("not enough fragments");
  return fragmentsHeld(player, held - fragments);
};

const fragmentsHeld = (player: string, balance: bigint): LabFact => {
  const row = { game_id: 1, account: BigInt(player), balance };
  return { model: "Fragments", key: FRAGMENTS_KEY, value: wire(row) };
};
