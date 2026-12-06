import { expect, it } from "vitest";
import { encodeNativeCommand } from "@bibliothecadao/provider";
import { SHOP_ITEM_PRICE, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { nativeBindings } from "@/runtime/world/native-bindings";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { type AbiItem, readCommandSpan } from "@/testing/frontier/command-abi";
import { chainOf, keyedAsHeldOnChain, wire, type LabCommand, type LabScenario } from "@/testing/frontier/facts";
import { fragmentsHeldBy } from "@/testing/frontier/shop-scenario";
import { armySpent } from "@/testing/frontier/spire-scenario";
import { LAB_SCENARIOS } from "./lab-games";

const sentAsTheClientSends = (command: Parameters<typeof encodeNativeCommand>[1]): LabCommand => {
  const span = encodeNativeCommand(nativeBindings.commandAbi, command);
  return { ...readCommandSpan(nativeBindings.commandAbi as unknown as AbiItem[], span), span };
};

const held = (chain: NativeFactStore, game: LabScenario, kind: keyof typeof SHOP_ITEM_PRICE) =>
  chain.get("AccountItem", { game_id: 1, account: BigInt(game.player), item_kind: kind })?.count ?? 0;

it("uses the stamina refill the client sends, one fewer held", () => {
  const game = LAB_SCENARIOS.shop!();
  const chain = chainOf(game);
  const before = held(chain, game, "StaminaRefill");
  const refill = sentAsTheClientSends({
    kind: "UseItem",
    value: { item_kind: { kind: "StaminaRefill", value: undefined }, explorer_id: SPIRE_ARMY },
  });

  chain.applyFacts(game.answer(refill, chain, game.startsAt).map(keyedAsHeldOnChain) as never);

  expect(held(chain, game, "StaminaRefill")).toBe(before - 1);
  expect(held(chain, game, "OathReroll")).toBe(0);
});

it("buys the item and quantity the client sends", () => {
  const game = LAB_SCENARIOS.shop!();
  const chain = chainOf(game);
  const fragmentsBefore = fragmentsHeldBy(chain, game.player);
  const purchase = sentAsTheClientSends({
    kind: "BuyItem",
    value: { item_kind: { kind: "OathReroll", value: undefined }, quantity: 2 },
  });

  chain.applyFacts(game.answer(purchase, chain, game.startsAt).map(keyedAsHeldOnChain) as never);

  expect(held(chain, game, "OathReroll")).toBe(2);
  expect(held(chain, game, "FillRelics")).toBe(0);
  expect(fragmentsBefore - fragmentsHeldBy(chain, game.player)).toBe(BigInt(SHOP_ITEM_PRICE.OathReroll * 2));
});

const slotOf = (chain: NativeFactStore, explorer_id: bigint) => {
  const army = chain.require("ExplorerTroops", { game_id: 1, explorer_id });
  if (!("Slot" in army.troops.stamina)) throw new Error("army has no slot");
  const { day } = chain.require("ArmyDay", { game_id: 1, explorer_id });
  return { game_id: 1, structure_id: army.owner, epoch: day, slot: army.troops.stamina.Slot };
};

it("answers an army's refills with all, then half, then a quarter of its bar, as the contract does, and refuses the fourth", () => {
  const game = LAB_SCENARIOS.shop!();
  const chain = chainOf(game);
  const explorer_id = BigInt(SPIRE_ARMY);
  const slot = slotOf(chain, explorer_id);
  const max = BigInt(chain.require("SliceRules", { game_id: 1 }).troop_stamina_config.stamina_knight_max);
  const refills = { game_id: 1, account: BigInt(game.player), item_kind: "StaminaRefill", count: 4 };
  chain.applyFacts([{ model: "AccountItem", key: "0x17e0", value: wire(refills) }].map(keyedAsHeldOnChain) as never);
  const refill = sentAsTheClientSends({
    kind: "UseItem",
    value: { item_kind: { kind: "StaminaRefill", value: undefined }, explorer_id: SPIRE_ARMY },
  });
  const drain = () => {
    const amount = chain.require("ArmySlot", slot).stamina.amount;
    chain.applyFacts([armySpent(chain, explorer_id, amount, game.startsAt)].map(keyedAsHeldOnChain) as never);
  };

  const restored = [100n, 50n, 25n].map((percent) => {
    drain();
    chain.applyFacts(game.answer(refill, chain, game.startsAt).map(keyedAsHeldOnChain) as never);
    return [chain.require("ArmySlot", slot).stamina.amount, (max * percent) / 100n];
  });

  expect(restored.map(([amount]) => amount)).toEqual(restored.map(([, share]) => share));
  expect(() => game.answer(refill, chain, game.startsAt)).toThrow("no refill left today");
  expect(chain.require("AccountItem", { ...refills, item_kind: "StaminaRefill" as const }).count).toBe(1);
});
