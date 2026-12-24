import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { campFightScenario } from "@/lab/game/camp-fight-scenario";
import { wire } from "@/testing/frontier/facts";
import { nonEmpty } from "@/testing/non-empty";
import { pinChainTicks } from "@/testing/frontier/frontier-hud-page";
import { words } from "@/ui/design-system/kit/words";
import { configManager, setBlockTimestampSource, setBuildingCount } from "@bibliothecadao/eternum";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { RealmLevelNames, RealmLevels, RESOURCE_PRECISION_BIGINT, ResourcesIds } from "@bibliothecadao/types";

import { FIRST_BUILD } from "./first-build";
import { RealmCalls } from "./realm-calls";
import { FARM } from "./wheat-need";

const root = createRoot(document.createElement("div"));
afterEach(() => {
  act(() => root.render(null));
  setBlockTimestampSource(null);
  useAccountStore.setState({ account: null });
});

it("calls the player home for a Farm once it can be paid, then for City, and for nothing once the match is left", () => {
  const { store, startsAt } = campFightScenario();
  configManager.setActiveGame(1);
  configManager.setStore(store);
  setBlockTimestampSource(() => startsAt);
  pinChainTicks(startsAt);
  useAccountStore.setState({ account: { address: "0x111" } as never });
  const hold = (resource: ResourcesIds, amount: number) => {
    const key = { game_id: 1, entity_id: 7n, resource_type: resource };
    store.applyFacts([
      {
        model: "ResourceBalance",
        key: store.wireKeyOf("ResourceBalance", key) ?? `0xba1${resource.toString(16)}`,
        value: wire({ ...key, balance: BigInt(amount) * RESOURCE_PRECISION_BIGINT }),
      },
    ] as never);
  };
  const calls = () => {
    const { wantedBuild, castleUpgrade } = useUIStore.getState();
    return { wantedBuild, castleUpgrade };
  };
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  expect(realm.base.level).toBe(RealmLevels.Settlement);
  const counts = store.require("StructureBuildings", { game_id: 1, entity_id: 7 });
  const [packed_counts_1, packed_counts_2, packed_counts_3] = setBuildingCount(
    FIRST_BUILD,
    [counts.packed_counts_1, counts.packed_counts_2, counts.packed_counts_3],
    1,
  );
  store.applyFacts([
    {
      model: "StructureBuildings",
      key: store.wireKeyOf("StructureBuildings", counts)!,
      value: wire({ ...counts, packed_counts_1, packed_counts_2, packed_counts_3 }),
    },
  ] as never);
  hold(ResourcesIds.Wheat, 0);
  hold(ResourcesIds.Labor, 0);
  act(() =>
    root.render(
      <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
        <RealmCalls realm={realm} />
      </GameProvider>,
    ),
  );
  expect(calls()).toEqual({ wantedBuild: null, castleUpgrade: null });
  act(() => hold(ResourcesIds.Labor, 1_500));
  expect(calls()).toEqual({ wantedBuild: FARM, castleUpgrade: null });
  act(() => {
    for (const { resource, amount } of nonEmpty(configManager.getRealmUpgradeCosts(RealmLevels.City)!))
      hold(resource, amount);
  });
  expect(calls().castleUpgrade).toBe(words.castleUpgrade.upgradeTo(RealmLevelNames.City));
  act(() => root.render(null));
  expect(calls()).toEqual({ wantedBuild: null, castleUpgrade: null });
});
