// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";

import { GameProvider } from "@/hooks/context/game-context";
import { setBlockTimestampSource } from "@bibliothecadao/eternum";
import { type GameClientSetup, nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";
import { BUILDINGS_CENTER, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { buttonSeen, DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";
import { researchedFact, researchRulesFact } from "@/ui/features/frontier/research/research-fixture";
import { realmBoard } from "../build/build-fixture";
import { FrontierResearch } from "./frontier-research";
import { useResearchTree } from "./research-facts";
import { words } from "@/ui/design-system/kit/words";

let host: HTMLDivElement;
let root: Root;
let tree: ReturnType<typeof useResearchTree>;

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

const Probe = ({ realm }: { realm: Parameters<typeof useResearchTree>[0] }) => {
  tree = useResearchTree(realm);
  return null;
};

it("keeps the tree unknown while the game's research rules are missing, then reads the exact price once they arrive", () => {
  const { store, realm } = realmBoard();
  act(() =>
    root.render(
      <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
        <Probe realm={realm} />
      </GameProvider>,
    ),
  );
  expect(tree).toBeUndefined();

  act(() => store.applyFacts([researchRulesFact()] as never));
  const well = tree!.nodes.find(({ key }) => key === "well")!;
  expect([well.essence, well.state, well.level]).toEqual([1_000, "short", 0]);
  expect(well.needs).toEqual([{ kind: "essence", met: false, have: 0, need: 1_000 }]);
});

it("reads the realm's own level of a row and the price of the next", () => {
  const { store, realm } = realmBoard();
  store.applyFacts([researchRulesFact(), researchedFact(research.FIELDS_RESEARCH, 6)] as never);
  act(() =>
    root.render(
      <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
        <Probe realm={realm} />
      </GameProvider>,
    ),
  );
  const fields = () => tree!.nodes.find(({ row }) => row === research.FIELDS_RESEARCH)!;
  expect([fields().level, fields().essence]).toEqual([6, 37_000]);
  act(() => store.applyFacts([researchedFact(research.FIELDS_RESEARCH, 7)] as never));
  expect([fields().level, fields().essence]).toEqual([7, 50_000]);
});

it("says the tree is on its way while a fact it reads is missing, and draws the tree once it arrives", () => {
  const { store, realm } = realmBoard();
  act(() =>
    root.render(
      <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
        <DrawnSheet place="page" />
        <FrontierResearch realm={realm} onClose={() => undefined} />
      </GameProvider>,
    ),
  );
  const page = () => seenText(host.querySelector('section[aria-label="Research"]')!);
  expect(page()).toContain(words.researchTree.onItsWay);

  act(() => store.applyFacts([researchRulesFact()] as never));
  expect(page()).not.toContain(words.researchTree.onItsWay);
  expect(page()).toContain("Shrine");
});

it("opens on the tree alone, to browse, and brings a node's choice only when its tile is tapped", () => {
  const { store, realm } = realmBoard();
  store.applyFacts([researchRulesFact()] as never);
  act(() =>
    root.render(
      <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
        <DrawnSheet place="page" />
        <FrontierResearch realm={realm} onClose={() => undefined} />
      </GameProvider>,
    ),
  );
  // The owner, 27 October: "it shouldnt open up the one I can research I just wanna browse".
  expect(host.querySelector("[data-lab='node-choice']")).toBeNull();

  act(() => host.querySelector<HTMLButtonElement>("[data-node='shrine']")!.click());
  expect(host.querySelector("[data-lab='node-choice']")!.textContent).toContain("Shrine");
});

it("reads Conscription's troops a minute from the Barracks' own rule in the game's facts", () => {
  const { store, realm } = realmBoard();
  const knight = store.require("ResourceRule", { game_id: 1, resource_type: ResourcesIds.Knight });
  store.applyFacts([
    researchRulesFact(),
    {
      model: "ResourceRule",
      key: `0x5${ResourcesIds.Knight}`,
      value: {
        game_id: 1,
        resource_type: ResourcesIds.Knight,
        unit_weight: String(knight.unit_weight),
        realm_rate: String((180n * RESOURCE_PRECISION_BIGINT) / 3600n),
        village_rate: String(knight.village_rate),
      },
    },
  ] as never);
  act(() =>
    root.render(
      <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
        <Probe realm={realm} />
      </GameProvider>,
    ),
  );
  const conscription = tree!.nodes.find(({ row }) => row === research.CONSCRIPTION_RESEARCH)!;
  expect(conscription.figure.now).toBe("3");
});

it("takes a locked research row to the castle on the current board", () => {
  const { store, realm } = realmBoard();
  store.applyFacts([researchRulesFact()] as never);
  const previous = window.location.href;
  const { selectedBuildingHex, setSelectedBuildingHex } = useUIStore.getState();
  window.history.replaceState({}, "", "/g/0xa1/1/hex");
  try {
    act(() =>
      root.render(
        <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
          <DrawnSheet place="page" />
          <FrontierResearch realm={realm} onClose={() => undefined} />
        </GameProvider>,
      ),
    );
    const node = host.querySelector<HTMLButtonElement>(`[data-node="row-${research.CONSCRIPTION_RESEARCH}"]`)!;
    expect(node.dataset.state).toBe("locked");
    act(() => node.click());
    act(() => buttonSeen(host, words.researchTree.levelUpCastle)!.click());
    expect(useUIStore.getState().selectedBuildingHex).toEqual({
      structureId: Number(realm.entity_id),
      innerCol: BUILDINGS_CENTER[0],
      innerRow: BUILDINGS_CENTER[1],
    });
  } finally {
    setSelectedBuildingHex(selectedBuildingHex);
    window.history.replaceState({}, "", previous);
  }
});
