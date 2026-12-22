import { SeasonOver } from "@/shell/season-tab/season-over";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { getStructureName, readExpeditionRules } from "@bibliothecadao/eternum";
import { LabGame } from "@/testing/frontier/lab-game";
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

const identity = vi.hoisted(() => ({
  status: "signed-in" as "signed-in" | "signed-out",
  session: { user: { id: "u1", realmsId: "", name: "uxplay", email: "uxplay@example.com", address: "0x7" } },
}));
vi.mock("@realms-world/identity", async (original) => ({
  ...(await original<typeof import("@realms-world/identity")>()),
  fetchIdentityProfiles: async (_origin: string, accounts: string[]) =>
    Object.fromEntries(
      accounts.map((account) => [account, { name: account === "0x222" ? "Hope" : null, portrait: null }]),
    ),
}));
vi.mock("@/hooks/context/identity-session", async (original) => ({
  ...(await original<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: identity.status, session: identity.session }),
}));
const visiting = vi.hoisted(() => ({ visit: null as { player: string; structureId: number; opensOn: null } | null }));
vi.mock("@/sync/active-game-client", async (original) => ({
  ...(await original<typeof import("@/sync/active-game-client")>()),
  useRealmVisit: () => visiting.visit,
}));
vi.mock("@/ui/features/social", async (original) => ({
  ...(await original<typeof import("@/ui/features/social")>()),
  RealtimeChatShell: () => <input aria-label="Message" />,
  RealtimeChatTabs: () => <div role="tablist" aria-label="Chat rooms" />,
  RealtimeChatBody: () => <input aria-label="Message" />,
  GameChatMap: ({ children }: { children: ReactNode }) => children,
}));

playFrontierHud();

const neighbour = (store: Parameters<NonNullable<Parameters<typeof LabGame>[0]["facts"]>>[0]) => {
  const own = store.require("Structure", { game_id: 1, entity_id: 7 });
  return { ...own, entity_id: 8n, owner: 0x222n, metadata: { ...own.metadata, realm_id: own.metadata.realm_id + 1 } };
};

const renderVisit = async (facts: unknown[] = []) => {
  let names = { own: "", visited: "" };
  visiting.visit = { player: "0x222", structureId: 8, opensOn: null };
  await act(async () =>
    root.render(
      <MemoryRouter>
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
  return names;
};
it("shows the visited realm on the desktop top bar without duplicating the player's own identity", async () => {
  viewport.set(1440);
  try {
    const names = await renderVisit();
    const card = host.querySelector('section[aria-label="Realm"]')!;
    expect(names.visited).not.toBe(names.own);
    expect(card.textContent).toContain(names.visited);
    expect(host.textContent).not.toContain(names.own);
    expect(card.querySelector('[aria-label="Stores"]')).not.toBeNull();
    expect(card.querySelector("[data-realm-castle]")).toBeNull();
  } finally {
    visiting.visit = null;
  }
});

const SPECTATED_CHIP = 'button[aria-label="Hope"]';

it("shows the spectated player's name in the top-bar chip rather than the signed-in viewer's identity", async () => {
  viewport.set(1440);
  const { isSpectating } = useUIStore.getState();
  try {
    await act(async () => useUIStore.setState({ isSpectating: false }));
    await renderVisit();
    expect(host.querySelector(SPECTATED_CHIP)).toBeNull();

    await act(async () => useUIStore.setState({ isSpectating: true }));
    const chip = await shownIn(SPECTATED_CHIP);
    expect(host.textContent).not.toContain("uxplay");

    await act(async () => chip.click());
    expect(host.querySelector('[data-frontier-rail] [data-right-page] section[aria-label="Season"]')).not.toBeNull();
  } finally {
    visiting.visit = null;
    await act(async () => useUIStore.setState({ isSpectating }));
  }
});

it("keeps the account sign-in chip beside the spectated player chip for a signed-out spectator", async () => {
  viewport.set(1440);
  const { isSpectating } = useUIStore.getState();
  const previousStatus = identity.status;
  try {
    identity.status = "signed-out";
    await renderVisit();
    await act(async () => useUIStore.setState({ isSpectating: true }));
    await shownIn(SPECTATED_CHIP);
    const account = host.querySelector<HTMLButtonElement>('button[aria-label="Account"]');
    expect(account).not.toBeNull();
    expect(account?.textContent).toBe("Sign in");
  } finally {
    identity.status = previousStatus;
    visiting.visit = null;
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
    visiting.visit = null;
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
    controls: ["Close"],
  });
});

it.each([
  ["desktop", 1440],
  ["phone", 390],
])("opens the visited realm's castle on a %s's tap with no Upgrade and no research", async (_, width) => {
  const { title, controls } = await tapOnVisit(width, { innerCol: 10, innerRow: 10 });
  expect(title).toBe("Castle");
  expect(controls).toEqual(["Close"]);
});

it("lights a plot on the player's own board for its first build, the Barracks, and none on a realm they visit", async () => {
  await renderHud();
  const own = useUIStore.getState().firstBuild;
  try {
    await renderVisit();
    expect(useUIStore.getState().firstBuild).toBeNull();
  } finally {
    visiting.visit = null;
  }
  await renderHud();
  expect(useUIStore.getState().firstBuild).toBe(own);
  expect(own).toBe(BuildingType.ResourceKnightT1);
});

it("keeps Chat reachable from its strip at the bottom right while visiting another realm", async () => {
  viewport.set(1440);
  try {
    await renderVisit();
    const chat = host.querySelector<HTMLButtonElement>('.frontier-chat-dock button[aria-label="Chat strip"]');
    expect(chat).not.toBeNull();
    expect(host.querySelector('[aria-label="Places"] button[aria-label="Research"]')).toBeNull();
    await act(async () => chat!.click());
    expect(chatOpen()).toBe(true);
  } finally {
    visiting.visit = null;
  }
});
