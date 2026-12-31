import { SeasonOver } from "@/launcher/season/season-over";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { HOME_PATH } from "@/launcher/places-route";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import {
  disposeGameSyncSession,
  installActiveGameClient,
  leaveRealmVisit,
  startRealmVisit,
} from "@/sync/active-game-client";
import { type GameClient, getStructureName, readExpeditionRules } from "@bibliothecadao/eternum";
import { LabGame } from "@/testing/frontier/lab-game";
import { words } from "@/ui/design-system/kit/words";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { FrontierHud } from "@/ui/features/frontier/frontier-hud";
import { BuildingType } from "@bibliothecadao/types";
import { buildingName } from "@/ui/features/frontier/build/building-names";
import {
  viewport,
  host,
  root,
  renderHud,
  shownIn,
  wireRow,
  standing,
  playFrontierHud,
} from "@/testing/frontier/frontier-hud-page";

vi.mock("@realms-world/identity", async (original) => ({
  ...(await original<typeof import("@realms-world/identity")>()),
  fetchIdentityProfiles: async (_origin: string, accounts: string[]) =>
    Object.fromEntries(
      accounts.map((account) => [account, { name: account === "0x222" ? "Hope" : null, portrait: null }]),
    ),
}));

playFrontierHud();

const signInAs = (user: object | null) => useIdentitySessionStore.getState().applySession((user && { user }) as never);

beforeEach(() => {
  installActiveGameClient({
    connect: vi.fn(),
    disconnect: vi.fn(),
    dispose: vi.fn(),
    visit: vi.fn(),
    setup: { store: null },
  } as unknown as GameClient);
  signInAs({ id: "u1", realmsId: "", name: "uxplay", email: "uxplay@example.com", address: "0x7" });
});

afterEach(disposeGameSyncSession);

const neighbour = (store: Parameters<NonNullable<Parameters<typeof LabGame>[0]["facts"]>>[0]) => {
  const own = store.require("Structure", { game_id: 1, entity_id: 7 });
  return { ...own, entity_id: 8n, owner: 0x222n, metadata: { ...own.metadata, realm_id: own.metadata.realm_id + 1 } };
};

const Address = () => <output data-address="">{useLocation().pathname}</output>;

const renderVisit = async (facts: unknown[] = []) => {
  let names = { own: "", visited: "" };
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={["/g/0x1ab9/1/map"]}>
        <Address />
        <QueryClientProvider client={new QueryClient()}>
          <LabGame
            mode="frontier"
            facts={(store) => {
              const visited = neighbour(store);
              names = {
                own: getStructureName(store.require("Structure", { game_id: 1, entity_id: 7 }), store).name,
                visited: getStructureName(visited, store).name,
              };
              return [{ model: "Structure", key: "0x1ad0", value: wireRow(visited) }, ...facts] as never;
            }}
          >
            {(store) => <FrontierHud seasonOver={SeasonOver} rules={readExpeditionRules(store, 1)!} />}
          </LabGame>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );
  await act(async () => startRealmVisit({ player: "0x222", structureId: 8, opensOn: null }));
  return names;
};
it("shows the visited realm on the desktop top bar without duplicating the player's own identity", async () => {
  viewport.set(1440);
  const names = await renderVisit();
  await act(async () => host.querySelector<HTMLButtonElement>("[data-chat-strip]")!.click());
  expect(host.querySelector("[data-chat-pane]")).not.toBeNull();
  const card = host.querySelector(`button[data-frame-realm][aria-label="${names.visited}"]`)!;
  expect(names.visited).not.toBe(names.own);
  expect(card.getAttribute("aria-label")).toBe(names.visited);
  expect(host.textContent).not.toContain(names.own);
  expect(card.querySelectorAll("[data-store]").length).toBeGreaterThan(0);
  expect(host.querySelector("[data-realm-castle]")).toBeNull();
});

const VISIT_BAR = `[role="status"][aria-label="${words.visit} Hope"]`;

it("names the visited player once, on the bar that leaves, and never the signed-in viewer", async () => {
  viewport.set(1440);
  const { isSpectating } = useUIStore.getState();
  try {
    await act(async () => useUIStore.setState({ isSpectating: true }));
    await renderVisit();
    const bar = await shownIn(VISIT_BAR);
    expect(bar.textContent).toContain("Hope");
    expect(host.textContent!.split("Hope")).toHaveLength(2);
    expect(host.textContent).not.toContain("uxplay");
  } finally {
    await act(async () => useUIStore.setState({ isSpectating }));
  }
});

it("keeps the account sign-in chip beside the visit's bar for a signed-out spectator", async () => {
  viewport.set(1440);
  const { isSpectating } = useUIStore.getState();
  try {
    signInAs(null);
    await renderVisit();
    await act(async () => useUIStore.setState({ isSpectating: true }));
    await shownIn(VISIT_BAR);
    const account = host.querySelector<HTMLButtonElement>('button[aria-label="Account"]');
    expect(account).not.toBeNull();
    expect(account?.textContent).toBe("Sign in");
    expect(host.querySelector<HTMLButtonElement>("[data-realm-mark]")?.disabled).toBe(false);
    const home = [...host.querySelectorAll("button")].find(
      (button) => button.textContent === words.launcherVictory.home,
    )!;
    expect(host.querySelector("[data-address]")?.textContent).toBe("/g/0x1ab9/1/map");
    await act(async () => home.click());
    expect(host.querySelector("[data-address]")?.textContent).toBe(HOME_PATH);
  } finally {
    await act(async () => useUIStore.setState({ isSpectating }));
  }
});

const tapOnVisit = async (width: number, at: { innerCol: number; innerRow: number }) => {
  viewport.set(width);
  const { isSpectating, structureEntityId, selectedBuildingHex } = useUIStore.getState();
  window.history.replaceState(null, "", "/g/0x1ab9/1/hex?col=1&row=1");
  try {
    await renderVisit([
      standing("0x1ae0", 7, BuildingType.SupplyYard),
      standing("0x1ae1", 8, BuildingType.ResourceKnightT1),
    ]);
    await act(async () =>
      useUIStore.setState({ isSpectating: true, structureEntityId: 8, selectedBuildingHex: { structureId: 8, ...at } }),
    );
    const card = host.querySelector("[data-kit-sheet]");
    return {
      title: card?.getAttribute("aria-label"),
      controls: [...(card?.querySelectorAll("button") ?? [])].map(
        (each) => each.getAttribute("aria-label") ?? each.textContent,
      ),
    };
  } finally {
    await act(async () => useUIStore.setState({ isSpectating, structureEntityId, selectedBuildingHex }));
  }
};
it.each([
  ["desktop", 1440],
  ["phone", 390],
])("opens the visited realm's building on a %s's tap, read as it stands, never the player's own", async (_, width) => {
  expect(buildingName(BuildingType.ResourceKnightT1)).not.toBe(buildingName(BuildingType.SupplyYard));
  expect(await tapOnVisit(width, { innerCol: 11, innerRow: 10 })).toEqual({
    title: buildingName(BuildingType.ResourceKnightT1),
    controls: width === 390 ? ["Close"] : [],
  });
});

it.each([
  ["desktop", 1440],
  ["phone", 390],
])("opens the visited realm's castle on a %s's tap with no Upgrade and no research", async (_, width) => {
  const { title, controls } = await tapOnVisit(width, { innerCol: 10, innerRow: 10 });
  expect(title).toBe("Castle");
  expect(controls).toEqual(width === 390 ? ["Close"] : []);
});

it("lights a plot on the player's own board for its first build, the Barracks, and none on a realm they visit", async () => {
  await renderHud();
  const own = useUIStore.getState().wantedBuild;
  await renderVisit();
  expect(useUIStore.getState().wantedBuild).toBeNull();
  act(() => leaveRealmVisit());
  await renderHud();
  expect(useUIStore.getState().wantedBuild).toBe(own);
  expect(own).toBe(BuildingType.ResourceKnightT1);
});

it("keeps Chat reachable from its bar while visiting another realm", async () => {
  viewport.set(1440);
  await renderVisit();
  const chat = host.querySelector<HTMLButtonElement>("[data-chat-strip]");
  expect(chat).not.toBeNull();
  expect(host.querySelector('[aria-label="Places"] button[aria-label="Research"]')).toBeNull();
  await act(async () => chat!.click());
  expect(host.querySelector("[data-chat-pane]")).not.toBeNull();
});
