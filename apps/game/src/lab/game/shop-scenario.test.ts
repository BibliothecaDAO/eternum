import { expect, it } from "vitest";
import { encodeNativeCommand } from "@bibliothecadao/provider";
import { SHOP_ITEM_PRICE, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { nativeBindings } from "@/runtime/world/native-bindings";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { type AbiItem, readCommandSpan } from "@/testing/frontier/command-abi";
import { chainOf, keyedAsHeldOnChain, wire, type LabCommand, type LabScenario } from "@/testing/frontier/facts";
import { fragmentsHeldBy } from "@/testing/frontier/shop-scenario";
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

it("answers a realm's refills one a day for each army slot, as the contract counts them, and refuses the next", () => {
  const game = LAB_SCENARIOS.shop!();
  const chain = chainOf(game);
  const explorer_id = BigInt(SPIRE_ARMY);
  const home = chain.require("ExplorerTroops", { game_id: 1, explorer_id }).owner;
  const day = chain.require("ArmyDay", { game_id: 1, explorer_id }).day;
  const slots = chain.require("Structure", { game_id: 1, entity_id: home }).base.troop_max_explorer_count;
  chain.applyFacts(
    [{ model: "DailyRefills", key: "0xd7", value: wire({ game_id: 1, home, day, used: slots - 1 }) }].map(
      keyedAsHeldOnChain,
    ) as never,
  );
  const refill = sentAsTheClientSends({
    kind: "UseItem",
    value: { item_kind: { kind: "StaminaRefill", value: undefined }, explorer_id: SPIRE_ARMY },
  });

  chain.applyFacts(game.answer(refill, chain, game.startsAt).map(keyedAsHeldOnChain) as never);

  expect(chain.get("DailyRefills", { game_id: 1, home, day })?.used).toBe(slots);
  expect(() => game.answer(refill, chain, game.startsAt)).toThrow("no refill left today");
});
