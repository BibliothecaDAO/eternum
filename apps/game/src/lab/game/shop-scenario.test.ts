import { expect, it } from "vitest";
import { encodeNativeCommand } from "@bibliothecadao/provider";
import { SHOP_ITEM_PRICE, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { nextStaminaRefill, realmSlotKey } from "@bibliothecadao/eternum/troop-stamina";
import { nativeBindings } from "@/runtime/world/native-bindings";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { type AbiItem, readCommandSpan } from "@/testing/frontier/command-abi";
import { chainOf, keyedAsHeldOnChain, wire, type LabCommand, type LabScenario } from "@/testing/frontier/facts";
import { fragmentsHeldBy } from "@/lab/game/shop-scenario";
import { armySpent } from "@/lab/game/spire-scenario";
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
  return realmSlotKey(army, army.troops.stamina.Slot);
};

it("answers each refill of a day with less than the one before, as the contract does, and refuses one that adds nothing", () => {
  const game = LAB_SCENARIOS.shop!();
  const chain = chainOf(game);
  const explorer_id = BigInt(SPIRE_ARMY);
  const slot = slotOf(chain, explorer_id);
  const max = Number(chain.require("SliceRules", { game_id: 1 }).troop_stamina_config.stamina_knight_max);
  const refills = { game_id: 1, account: BigInt(game.player), item_kind: "StaminaRefill", count: 6 };
  const applied = (facts: Parameters<typeof keyedAsHeldOnChain>[0][]) =>
    chain.applyFacts(facts.map(keyedAsHeldOnChain) as never);
  applied([{ model: "AccountItem", key: "0x17e0", value: wire(refills) }]);
  const refill = sentAsTheClientSends({
    kind: "UseItem",
    value: { item_kind: { kind: "StaminaRefill", value: undefined }, explorer_id: SPIRE_ARMY },
  });
  const drain = () =>
    applied([armySpent(chain, explorer_id, chain.require("RealmSlot", slot).stamina.amount, game.startsAt)]);

  const gains = [0, 1, 2, 3, 4].map(() => {
    drain();
    applied(game.answer(refill, chain, game.startsAt));
    return Number(chain.require("RealmSlot", slot).stamina.amount);
  });

  expect(gains).toEqual([0, 1, 2, 3, 4].map((used) => nextStaminaRefill({ current: 0, max }, used)));
  drain();
  const worn = { ...chain.require("RealmSlot", slot), refills: 200 };
  applied([{ model: "RealmSlot", key: chain.wireKeyOf("RealmSlot", slot)!, value: wire(worn) }]);
  expect(() => game.answer(refill, chain, game.startsAt)).toThrow("no refill left today");
  expect(chain.require("AccountItem", { ...refills, item_kind: "StaminaRefill" as const }).count).toBe(1);
});
