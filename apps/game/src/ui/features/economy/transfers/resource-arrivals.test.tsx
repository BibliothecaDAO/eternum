import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { economyScenario } from "@/lab/game/economy-scenario";
import { onChainClock } from "@/testing/chain-clock";
import { chainOf } from "@/testing/frontier/facts";
import { RESOURCE_ARRIVAL_READY_BUFFER_SECONDS } from "@/ui/constants";
import { configManager, readResourceArrivals, setBlockTimestampSource } from "@bibliothecadao/eternum";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { formatWait, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { MemoryRouter } from "react-router-dom";
import { AllResourceArrivals } from "./resource-arrivals";

afterEach(() => setBlockTimestampSource(null));

it("counts an arrival down with the clock, no fact changing", () => {
  const scenario = economyScenario();
  const { player, startsAt, answer } = scenario;
  const store = chainOf(scenario);
  configManager.setActiveGame(1);
  configManager.setStore(store);
  onChainClock(startsAt);
  const wheat = 50n * RESOURCE_PRECISION_BIGINT;
  const span = [1n, 7n, 8n, 1n, BigInt(ResourcesIds.Wheat), wheat].map(String);
  store.applyFacts(answer({ kind: "SendResources", fields: {}, span } as never, store, startsAt) as never);
  store.setSnapshot({ gameId: 1, complete: true, actor: player, timestamp: startsAt });
  useAccountStore.setState({ account: { address: player } as never });
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <MemoryRouter>
        <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: player } as never}>
          <AllResourceArrivals hasArrivals />
        </GameProvider>
      </MemoryRouter>,
    ),
  );
  const wait = Number(readResourceArrivals(store, 8)[0]!.arrivesAt) + RESOURCE_ARRIVAL_READY_BUFFER_SECONDS - startsAt;
  expect(wait).toBeGreaterThan(7);
  expect(host.textContent).toContain(formatWait(wait));

  act(() => {
    onChainClock(startsAt + 7);
    store.setSnapshot({ gameId: 1, complete: true, actor: player, timestamp: startsAt + 7 });
  });

  expect(host.textContent).toContain(formatWait(wait - 7));
  act(() => root.unmount());
});
