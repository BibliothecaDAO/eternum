import { act, type ReactNode, useLayoutEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readExpeditionRules, setBlockTimestampSource, setChainProvenTimestampSource } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { RESOURCE_PRECISION, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { bindChainTime } from "@/sync/chain-time-binding";
import { BlockTimestampPoller } from "@/ui/shared/components/block-timestamp-poller";
import { InGame } from "@/testing/in-game";
import { researchedFact } from "@/ui/features/frontier/research/research-fixture";
import { frontierDay } from "../deploy/deploy-fixture";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { UiView } from "@/three/ui/ui-view";
import { storeCard } from "../frame/store-card";
import { useStoreCard } from "./frontier-store-card";
import { words } from "@/ui/design-system/kit/words";

const context = { store: null as NativeFactStore | null };
const inGame = (ui: ReactNode) => <InGame store={context.store!}>{ui}</InGame>;
vi.mock("../frontier-home", async (original) => ({
  ...(await original<typeof import("../frontier-home")>()),
  useGoToFrontierPlace: () => vi.fn(),
}));

const LOOK = hudLook("frontier", false);

const DrawnStoreCard = ({ facts }: { facts: Parameters<typeof useStoreCard> }) => {
  const card = useStoreCard(...facts)!;
  const surface = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const view = new UiView(surface.current!, kitOf(LOOK).viewStyle);
    view.show((width) => storeCard(LOOK, card, width));
    return () => view.dispose();
  }, [card]);
  return <div ref={surface} />;
};

beforeEach(giveTestPageAnInterfaceSurface);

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
            <DrawnStoreCard facts={[rules, row, "troops", () => {}]} />
          </>,
        ),
      ),
    );
    const troopRow = () => host.querySelector("[data-store-card='troops']")!.textContent;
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

it("shows the level of Fields on the wheat store once the realm has researched it", () => {
  const { store, row } = frontierDay();
  context.store = store;
  const rules = readExpeditionRules(store, 1)!;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const levelShown = () => host.querySelector("[data-store-card='wheat']")!.textContent!;
  try {
    act(() => root.render(inGame(<DrawnStoreCard facts={[rules, row, "wheat", () => {}]} />)));
    expect(levelShown()).not.toContain(words.researchTree.level(3));
    act(() => store.applyFacts([researchedFact(research.FIELDS_RESEARCH, 3)] as never));
    expect(levelShown()).toContain(words.researchTree.level(3));
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
