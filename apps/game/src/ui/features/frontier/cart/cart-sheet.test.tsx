import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { GameProvider } from "@/hooks/context/game-context";
import { questScenario } from "@/lab/game/quest-scenario";
import { cartScenario } from "@/lab/game/cart-scenario";
import { onChainClock } from "@/testing/chain-clock";
import { chainOf } from "@/testing/frontier/facts";
import { DrawnSheet } from "@/testing/frontier/drawn-sheet";
import { picturesInFramePlace, picturesOf } from "@/testing/game-interface";
import { hudLook } from "@/three/ui/hud-look";
import { iconUrl, resourceMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { dayOf, readExpeditionRules, setBlockTimestampSource } from "@bibliothecadao/eternum";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { formatExact, ResourcesIds, resourceName } from "@bibliothecadao/types";

import { cartChip } from "./cart-screen";
import { CartSheet } from "./cart-sheet";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  setBlockTimestampSource(null);
});

const openAt = (timeOf: (dayEnd: number) => number, { store, startsAt } = cartScenario()) => {
  const { end } = dayOf(readExpeditionRules(store, 1)!, startsAt)!;
  onChainClock(timeOf(end));
  const onClose = vi.fn();
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  act(() =>
    root.render(
      <GameProvider value={{ store } as GameClientSetup} account={{ address: "0x111" } as never}>
        <DrawnSheet />
        <CartSheet realm={realm} onClose={onClose} />
      </GameProvider>,
    ),
  );
  return onClose;
};

const sheet = () => document.querySelector(`section[aria-label="${words.cart.title}"]`);

it("lists what waits at the gate and says it is lost when the day ends", () => {
  openAt((end) => end - 3_600);
  const donkey = resourceMeaning(ResourcesIds.Donkey);
  const chip = cartChip(3600, false, vi.fn(), hudLook("frontier", true));
  expect(picturesOf(chip)).toContain(iconUrl(donkey));
  expect(picturesInFramePlace("sheet", { phone: true })).toContain(iconUrl(resourceMeaning(ResourcesIds.Wheat)));
  const said = sheet()!.textContent!;
  expect(said.startsWith(words.cart.title)).toBe(true);
  for (const [resource, amount] of [
    [ResourcesIds.Wheat, 1_200],
    [ResourcesIds.Labor, 300],
  ] as const) {
    expect(said).toContain(resourceName(resource, true));
    expect(said).toContain(formatExact(amount));
  }
  expect(said).toContain(words.cart.lost(words.dayLeftCompact(3_600)));
});

it("shows only the excess Labor from a quest and its expiry", () => {
  const game = questScenario();
  const store = chainOf(game);
  const claim = { kind: "ClaimDailyQuest", fields: { home: "7", day: "0" }, span: [] };
  store.applyFacts(game.answer(claim, store, game.startsAt) as never);
  expect(() => game.answer(claim, store, game.startsAt)).toThrow("Quest is not complete");
  openAt((end) => end - 600, { ...game, store });
  const said = sheet()!.textContent!;
  expect(said).toContain(resourceName(ResourcesIds.Labor, true));
  expect(said).toContain(formatExact(900));
  expect(said).not.toContain(resourceName(ResourcesIds.Wheat, true));
  expect(said).toContain(words.cart.lost(words.dayLeftCompact(600)));
});

it("closes once the day has ended and the cart is gone", () => {
  const onClose = openAt((end) => end + 60);
  expect(sheet()).toBeNull();
  expect(onClose).toHaveBeenCalled();
});
