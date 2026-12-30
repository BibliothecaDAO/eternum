// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// A player in a game whose play is open, on a phone held upright, with no tile chosen. What the panels hold is not this
// test's business, only the tab bar and the Details tab's empty state.
const viewer = vi.hoisted(() => ({ ordersAllowed: true, outOfGame: false }));
vi.mock("@/utils/can-issue-orders", () => ({ canIssueOrders: () => viewer.ordersAllowed }));
vi.mock("@/ui/features/world/components/bottom-right-panel", () => ({
  MinimapPanel: () => <svg data-minimap />,
  useSelectedTileDetails: () => null,
}));
vi.mock("@/ui/features/event-feed/quick-feed", () => ({
  FeedToasts: () => null,
  UnreadFeedBadge: () => null,
  useUnreadImportantCount: () => 0,
}));
vi.mock("@/ui/features/event-feed/event-log-panel", () => ({ EventLogPanel: () => null }));
vi.mock("./left-facets/empire-cockpit", () => ({ EmpireCockpit: () => null }));
vi.mock("./left-facets/structure-list-column", () => ({ StructureListColumn: () => null }));
vi.mock("./left-facets/use-structure-actions", () => ({ useStructureActions: () => null }));
// The line for a player whose last realm fell (its reading is out-of-game.test.tsx's); here, only where it shows.
vi.mock("@/ui/features/world/hud/out-of-game", () => ({
  OutOfGameLine: () => (viewer.outOfGame ? <p>{words.outOfGame}</p> : null),
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { setActiveGame } from "@/runtime/world/store";
import { InGame } from "@/testing/in-game";
import { installLabGame } from "../../../../testing/frontier/fixture-game";
import { CompactHud } from "./compact-hud";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

const Hud = ({ lane }: Parameters<typeof CompactHud>[0]) => (
  <QueryClientProvider client={new QueryClient()}>
    <CompactHud lane={lane} />
  </QueryClientProvider>
);

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  // The game has loaded: the blank overlay that covers the boot is gone.
  useUIStore.setState({ showBlankOverlay: false });
  viewer.ordersAllowed = true;
  viewer.outOfGame = false;
  view("map");
  act(() =>
    root.render(
      <InGame store={installLabGame("blitz", false)}>
        <Hud lane="portrait" />
      </InGame>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

/** The game's view as the address names it: the world map, or the realm's own tiles. */
const view = (scene: "map" | "hex") =>
  act(() => {
    window.history.pushState({}, "", `/g/0xa/3/${scene}`);
    window.dispatchEvent(new Event("urlChanged"));
  });

const tab = (name: string) =>
  host.querySelector<HTMLButtonElement>(`nav[aria-label="HUD tabs"] [aria-label="${name}"]`)!;

it("draws the Details tab's empty state with the explore painting, not a broken image named after it", () => {
  act(() => tab("Details").click());
  const sheet = host.querySelector('section[aria-label="HUD sheet"]')!;
  expect(sheet.textContent).toContain(words.hud.noTileSelected);
  const painting = [...sheet.querySelectorAll("img")].find((img) =>
    img.parentElement?.textContent?.includes(words.hud.noTileSelected),
  )!;
  expect(painting.dataset.icon).toBe("explore");
  expect(painting.getAttribute("src")).toBe(iconUrl("explore", 64));
  // Every painting the sheet draws loads from an address, never from a meaning's bare name.
  expect([...sheet.querySelectorAll("img")].map((img) => img.getAttribute("src")?.startsWith("/"))).not.toContain(
    false,
  );
});

it("tells a player out of the game so in the Empire sheet, which a spectator has no tab for", () => {
  viewer.outOfGame = true;
  act(() => useUIStore.setState({}));
  act(() => tab("Empire").click());
  expect(host.querySelector('section[aria-label="HUD sheet"]')!.textContent).toContain(words.outOfGame);
  viewer.ordersAllowed = false;
  act(() => useUIStore.setState({}));
  const tabs = [...host.querySelectorAll('nav[aria-label="HUD tabs"] button')].map((button) => button.textContent);
  expect(tabs).toEqual(["Map", "Log", "Chat", "Details"]);
  expect(host.querySelector('section[aria-label="HUD sheet"]')).toBeNull();
});

it("offers the minimap on the world map only: the realm view has no Map tab, and an open Map sheet closes there", () => {
  act(() => tab("Map").click());
  expect(host.querySelector('section[aria-label="HUD sheet"] [data-minimap]')).not.toBeNull();
  view("hex");
  const tabs = [...host.querySelectorAll('nav[aria-label="HUD tabs"] button')].map((button) => button.textContent);
  expect(tabs).toEqual(["Empire", "Log", "Chat", "Details"]);
  expect(host.querySelector('section[aria-label="HUD sheet"]')).toBeNull();
});

const ResultsProbe = () => <p data-results>{useParams().id}</p>;

it.each(["portrait", "landscape"] as const)("leads from a finished match to its results in one press, %s", (lane) => {
  setActiveGame({ chainId: "0xa", gameId: 3, name: "blitz" });
  act(() =>
    root.render(
      <MemoryRouter initialEntries={["/g/0xa/3/map"]}>
        <Routes>
          <Route
            path="/g/:chain/:game/*"
            element={
              <InGame store={installLabGame("blitz", true)}>
                <Hud lane={lane} />
              </InGame>
            }
          />
          <Route path="/results/:id" element={<ResultsProbe />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
  const results = [...host.querySelectorAll("button")].find(
    (button) => button.textContent === words.topBar.seeResults,
  )!;
  act(() => results.click());
  expect(host.querySelector("[data-results]")?.textContent).toBe("0xa-3");
});
