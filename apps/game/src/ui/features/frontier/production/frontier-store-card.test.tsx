import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { readExpeditionRules, setBlockTimestampSource, setChainProvenTimestampSource } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { RESOURCE_PRECISION, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { bindChainTime } from "@/sync/chain-time-binding";
import { BlockTimestampPoller } from "@/ui/shared/components/block-timestamp-poller";
import { InGame } from "@/testing/in-game";
import { frontierDay } from "../deploy/deploy-fixture";
import { FrontierStoreCard } from "./frontier-store-card";
import { words } from "@/ui/design-system/kit/words";

const context = { store: null as NativeFactStore | null };
const inGame = (ui: ReactNode) => <InGame store={context.store!}>{ui}</InGame>;
vi.mock("../frontier-home", async (original) => ({
  ...(await original<typeof import("../frontier-home")>()),
  useGoToFrontierPlace: () => vi.fn(),
}));

afterEach(() => {
  setBlockTimestampSource(null);
  setChainProvenTimestampSource(null);
  vi.useRealTimers();
});

it("keeps an open barracks figure fixed while local time passes, and moves it at the chain's newest head", () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
  const { store, row } = frontierDay();
  context.store = store;
  const rules = readExpeditionRules(store, 1)!;
  store.applyFacts([
    {
      model: "ResourceProduction",
      key: "0x99",
      value: {
        remainder: 0,

        game_id: 1,
        entity_id: 7,
        resource_type: ResourcesIds.Knight,
        building_count: 1,
        production_rate: String(2 * RESOURCE_PRECISION),
        output_amount_left: String((1n << 128n) - 1n),
        last_settled_at: 350,
      },
    },
  ]);
  useChainTimeStore.getState().anchor({ timestamp: 350_000 });
  bindChainTime();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    act(() =>
      root.render(
        inGame(
          <>
            <BlockTimestampPoller />
            <FrontierStoreCard realm={row} rules={rules} store="troops" onDone={() => {}} />
          </>,
        ),
      ),
    );
    const troopRow = () => host.querySelector("[data-store-card='troops']")!.closest("section")!.textContent;
    expect(troopRow()).toContain("420");
    act(() => vi.advanceTimersByTime(1000));
    expect(troopRow()).toContain("420");
    act(() => vi.advanceTimersByTime(1000));
    expect(troopRow()).toContain("420");
    act(() => useChainTimeStore.getState().setHeartbeat({ timestamp: 352_000, source: "herald-clock" }));
    expect(troopRow()).toContain("424");
    expect(
      store.require("ResourceBalance", { game_id: 1, entity_id: 7, resource_type: ResourcesIds.Knight }).balance,
    ).toBe(420n * RESOURCE_PRECISION_BIGINT);
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

it("shows the Farm row's research tier as its rank gem, as the realm's knowledge holds it", () => {
  const { store, row } = frontierDay();
  context.store = store;
  const rules = readExpeditionRules(store, 1)!;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const gems = () =>
    [...host.querySelector("[data-store-card='wheat']")!.querySelectorAll(".ui-tier")].map((gem) =>
      gem.getAttribute("aria-label"),
    );
  const learn = (learned: bigint) =>
    store.applyFacts([
      {
        model: "RealmKnowledge",
        key: "0xd",
        value: { game_id: 1, structure_id: 7, learned: learned.toString() },
      },
    ]);
  try {
    act(() => root.render(inGame(<FrontierStoreCard realm={row} rules={rules} store="wheat" onDone={() => {}} />)));
    expect(gems()).toEqual([words.untrained]);
    act(() => learn(3n));
    expect(gems()).toEqual(["III"]);
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
