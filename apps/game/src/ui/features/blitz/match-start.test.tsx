import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configManager, getBlockTimestamp, setBlockTimestampSource } from "@bibliothecadao/eternum";
import type { GameClientSetup, NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { words } from "@/ui/design-system/kit/words";
import { frontierDay } from "@/ui/features/frontier/deploy/deploy-fixture";
import { gameRegistryRow } from "../../../../../../packages/core/src/test-support/game-registry";
import { GAME_FAMILIES } from "../../../../../../config/source/common/native-preset-modes";
import { MatchStartLine } from "./match-start";

const signer = { address: "0x111" };
const entry = { model: "PlayerEntry", key: "0xe1", value: { game_id: 1, owner: "0x111", player: "0x111" } };
const registry = (startsAt: number) => ({
  model: "GameRegistry",
  key: "0x3",
  value: gameRegistryRow({
    family: GAME_FAMILIES.blitz,
    start_settling_at: String(startsAt),
    start_main_at: String(startsAt),
    end_at: String(startsAt + 3600),
    scheduled_end_at: String(startsAt + 3600),
  }),
});

let host: HTMLDivElement;
let root: Root;
const enter_match = vi.fn(async () => ({}));

const matchStore = (facts: unknown[]) => {
  const store = frontierDay().store;
  store.applyFacts(facts as never);
  configManager.setStore(store);
  return store;
};

const render = (store: NativeFactStore) =>
  act(() =>
    root.render(
      <GameProvider
        value={{ store, systemCalls: { enter_match } } as unknown as GameClientSetup}
        account={signer as never}
      >
        <MatchStartLine />
      </GameProvider>,
    ),
  );

beforeEach(() => {
  configManager.setActiveGame(1);
  useAccountStore.getState().setGameplayAccount(signer as never, signer.address);
  host = document.createElement("div");
  root = createRoot(host);
  enter_match.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  useAccountStore.getState().setGameplayAccount(null, null);
  setBlockTimestampSource(null);
});

it("enters a seated player's match once and says it starts when everyone is in, until the game's start comes", async () => {
  const store = matchStore([entry]);
  const now = getBlockTimestamp().currentBlockTimestamp;
  store.applyFacts([registry(now + 60)] as never);
  await render(store);
  await render(store);
  expect(host.textContent).toContain(words.blitzQueue.startsWhenAllIn);
  expect(enter_match).toHaveBeenCalledOnce();
  expect(enter_match).toHaveBeenCalledWith({ signer });

  act(() => store.applyFacts([registry(now - 1)] as never));
  expect(host.textContent).not.toContain(words.blitzQueue.startsWhenAllIn);
  expect(enter_match).toHaveBeenCalledOnce();
});

it("sends nothing and says nothing to an account with no seat in the match", async () => {
  const store = matchStore([]);
  store.applyFacts([registry(getBlockTimestamp().currentBlockTimestamp + 60)] as never);
  await render(store);
  expect(host.textContent).toBe("");
  expect(enter_match).not.toHaveBeenCalled();
});
