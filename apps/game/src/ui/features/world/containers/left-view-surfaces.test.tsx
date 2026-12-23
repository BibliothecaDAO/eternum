import { BLITZ_BUILDING_TYPES } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { LeftView } from "@/types";
import { panelOf } from "@/ui/design-system/molecules/surface-panel-testing";

import { SurfaceFrame } from "@/ui/design-system/molecules/popover";
import { LeftViewSurfaces } from "./left-view-surfaces";
import { InGame } from "@/testing/in-game";
import { words } from "@/ui/design-system/kit/words";
import { BASE_REALM_ID, installBlitzBase } from "../../../../testing/frontier/blitz-base-fixture";
import { installLabGame } from "../../../../testing/frontier/fixture-game";

const RIVAL = "0x9e";

// A player in a game whose play is open; each workspace's own contents are not this test's business, only its frame.
vi.mock("@/utils/can-issue-orders", () => ({
  canIssueOrders: () => true,
  refusedBeforePlay: () => false,
  useActNowRefusal: () => null,
}));
vi.mock("@/ui/features/world/containers/military-modal", () => {
  return {
    MilitaryModal: () => (
      <SurfaceFrame title={words.military} onClose={() => {}}>
        Armies
      </SurfaceFrame>
    ),
  };
});

beforeEach(() => {
  vi.stubGlobal("innerWidth", 1440);
  vi.stubGlobal("innerHeight", 900);
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(400);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The workspace the player switches to, through the one writer every way into a workspace uses. */
const switchTo = (view: LeftView) => act(async () => useUIStore.getState().setLeftNavigationView(view));

it("never opens the base of a realm another player holds", async () => {
  const store = installLabGame("blitz", false);
  installBlitzBase(store, {});
  const realm = store.require("Structure", { game_id: 1, entity_id: BASE_REALM_ID });
  store.applyFacts([{ model: "Structure", key: "0x7", value: { ...realm, owner: RIVAL } }]);
  const host = document.createElement("div");
  const root = createRoot(host);
  await switchTo(LeftView.ConstructionView);
  await act(async () =>
    root.render(
      <InGame store={store}>
        <LeftViewSurfaces />
      </InGame>,
    ),
  );
  expect(host.querySelectorAll("[data-base-building]")).toHaveLength(0);
  await switchTo(LeftView.None);
  await act(async () => root.unmount());
});

it("opens the realm's base for Build, and takes it away for another workspace", async () => {
  const store = installLabGame("blitz", false);
  installBlitzBase(store, {});
  const host = document.createElement("div");
  const root = createRoot(host);
  await switchTo(LeftView.ConstructionView);
  await act(async () =>
    root.render(
      <InGame store={store}>
        <LeftViewSurfaces />
      </InGame>,
    ),
  );
  expect(host.querySelectorAll("[data-base-building]")).toHaveLength(BLITZ_BUILDING_TYPES.length);
  await switchTo(LeftView.MilitaryView);
  expect(host.querySelectorAll("[data-base-building]")).toHaveLength(0);
  expect(panelOf("military")).not.toBeNull();
  await switchTo(LeftView.None);
  await act(async () => root.unmount());
});
