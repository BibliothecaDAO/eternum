import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import type { AccountInterface } from "starknet";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { HeraldPlayerStructure } from "@bibliothecadao/eternum/game-sync";
import { TransactionNoAnswerError } from "@bibliothecadao/eternum/game-client";
import { aspectName, aspects, seasonGameName, StructureType } from "@bibliothecadao/types";

const directory = vi.hoisted(() => ({ games: [] as unknown[] | null, confirmedBlock: 10 }));
const player = vi.hoisted(() => ({
  signedIn: false,
  refused: false,
  outcomeMissing: false,
  beforeOutcome: async () => {},
  reportedBlock: 11 as number | null,
  beforeAttach: () => {},
  activeGame: null as { chainId: string; gameId: number } | null,
  sent: [] as { context: unknown; command: unknown }[],
}));
vi.mock("../herald", async (original) => ({
  ...(await original<typeof import("../herald")>()),
  useDirectory: () => ({
    data: directory.games === null ? undefined : { games: directory.games, confirmedBlock: directory.confirmedBlock },
    isPending: directory.games === null,
    isError: false,
    refetch: async () => {},
  }),
}));
vi.mock("@/hooks/context/identity-session", async (original) => {
  const actual = await original<typeof import("@/hooks/context/identity-session")>();
  const session = () => ({
    status: player.signedIn ? "signed-in" : "signed-out",
    session: player.signedIn
      ? { session: { id: "signed-in-test" }, user: { image: null, name: "Aldric", realmsId: "0x123" } }
      : null,
  });
  return {
    ...actual,
    useIdentitySession: session,
    useIdentitySessionStore: Object.assign(actual.useIdentitySessionStore, {
      getState: session,
    }),
  };
});
const testSigner = vi.hoisted(() => ({
  address: "0x1",
  getChainId: async () => "0x52",
  getTransactionReceipt: vi.fn<
    () => Promise<{ block_number: number; execution_status?: "REVERTED"; revert_reason?: string }>
  >(async () => ({ block_number: 15 })),
}));
const joinGameplayAccount = vi.hoisted(() => vi.fn(async () => testSigner));
vi.mock("@/hooks/context/gameplay-account-sync", async (original) => ({
  ...(await original<typeof import("@/hooks/context/gameplay-account-sync")>()),
  joinGameplayAccount,
}));
vi.mock("@/runtime/world/store", async (original) => ({
  ...(await original<typeof import("@/runtime/world/store")>()),
  getActiveGame: () => player.activeGame,
}));
vi.mock("@/runtime/world/shards", () => ({
  requireOpenShard: async (chainId: string) => ({ chainId }),
}));
vi.mock("@/init/bootstrap", () => ({
  attachGameClient: async (context: unknown) => {
    player.beforeAttach();
    return {
      shard: { worldAddress: "0x1ab" },
      setup: {
        network: { provider: { provider: testSigner } },
        systemCalls: {
          set_realm_skin: async (command: unknown) => {
            player.sent.push({ context, command });
            return { transaction_hash: "0x1" };
          },
        },
      },
      waitForAction: async (hash: string) => {
        await player.beforeOutcome();
        if (player.outcomeMissing) throw new TransactionNoAnswerError(hash);
        return player.refused
          ? { hash, block: 11, status: "REJECTED", revertReason: "game is over" }
          : { hash, block: player.reportedBlock, status: "SUCCEEDED" };
      },
    };
  },
}));

import {
  devCosmeticsUnlocked,
  DeviceLimitError,
  DeviceRemovedError,
  REALM_SKIN_FAMILIES,
} from "@bibliothecadao/eternum";
import { isAccountStatePrompt } from "@/hooks/context/gameplay-account-sync";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { REALM_RANKS, WARDROBE_SKIN_FAMILIES } from "@/three/cosmetics/realm-skins";
import { words } from "@/ui/design-system/kit/words";

import { setViewportWidth } from "../frame/test-viewport";
import { DEVICES_PATH, PROFILE_PATH, WALLET_PATH } from "../profile/settings-route";
import { FRAGMENTS_PATH } from "../shop/fragments-route";
import { CosmeticsPage } from "./cosmetics-page";
import { COSMETICS_HASH, COSMETICS_PATH } from "./cosmetics-route";

const NOW = Math.floor(Date.now() / 1000);

const realm = (over: Partial<HeraldPlayerStructure>): HeraldPlayerStructure => ({
  entity_id: 1,
  category: StructureType.Realm,
  level: 2,
  realm_id: 7,
  coord_x: 0,
  coord_y: 0,
  resources_packed: "0",
  aspect: null,
  has_wonder: false,
  realm_skin: 0,
  name: "Tulleli",
  ...over,
});

const { SEASON_ONE_REALM_SKIN, DEVCON_REALM_SKIN, GOLDEN_DEVCON_REALM_SKIN, STARKNET_REALM_SKIN } = REALM_SKIN_FAMILIES;

const season = (structures: HeraldPlayerStructure[], skins: readonly number[], dev_mode_on = false) => ({
  chainId: "0x52",
  game_id: 1,
  name: seasonGameName(NOW - 1_000),
  mode: "frontier",
  status: "Live",
  dev_mode_on,
  realm_skin_enabled: true,
  clock: { start_main_at: NOW - 1_000, end_at: NOW + 100_000 },
  player_state: { registered: true, settled: true, structures, fragments: null, skins },
});

const Where = () => {
  const { pathname, hash } = useLocation();
  return <output data-where>{`${pathname}${hash}`}</output>;
};

let root: Root | null = null;
afterEach(async () => {
  if (root) {
    directory.confirmedBlock = 15;
    await drawAgain();
  }
  await act(async () => root?.unmount());
  root = null;
  player.signedIn = false;
  player.refused = false;
  player.outcomeMissing = false;
  player.beforeOutcome = async () => {};
  player.reportedBlock = 11;
  player.beforeAttach = () => {};
  player.activeGame = null;
  player.sent = [];
  directory.confirmedBlock = 10;
  joinGameplayAccount.mockReset().mockResolvedValue(testSigner);
  testSigner.getTransactionReceipt.mockReset().mockResolvedValue({ block_number: 15 });
  useAccountStore.getState().setGameplayAccount(null, null);
});

const open = async (width = 1440) => {
  setViewportWidth(width);
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  root = createRoot(container);
  await drawAgain();
  return container;
};

const queries = new QueryClient();
const drawAgain = () =>
  act(async () =>
    root!.render(
      <QueryClientProvider client={queries}>
        <MemoryRouter initialEntries={[COSMETICS_PATH]}>
          <Routes>
            <Route path={COSMETICS_PATH} element={<CosmeticsPage />} />
            <Route path="*" element={<Where />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );

const standings = (container: HTMLElement) =>
  Object.fromEntries(
    [...container.querySelectorAll<HTMLElement>("[data-skin]")].map((card) => [
      card.dataset.skin,
      card.dataset.standing,
    ]),
  );

const buttonNamed = (container: HTMLElement, name: string) =>
  [...container.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === name);

const press = (container: HTMLElement, name: string) =>
  act(async () => {
    buttonNamed(container, name)!.click();
    await vi.dynamicImportSettled();
  });

const pick = async (container: HTMLElement, skin: string) =>
  act(async () => container.querySelector<HTMLElement>(`[data-skin="${skin}"]`)!.click());

const pickAspect = async (container: HTMLElement, aspectId: number) =>
  act(async () => container.querySelector<HTMLElement>(`[data-preview-aspect="${aspectId}"]`)!.click());

describe("the Cosmetics wardrobe page", () => {
  it("shows all six skin families split into Your skins and Locked with zero Owned spam and zero Default order text", async () => {
    player.signedIn = true;
    directory.games = [
      season(
        [realm({ entity_id: 7, aspect: 1 })],
        [SEASON_ONE_REALM_SKIN, DEVCON_REALM_SKIN, GOLDEN_DEVCON_REALM_SKIN],
      ),
    ];
    const container = await open();

    expect(Object.keys(standings(container)).sort()).toEqual(WARDROBE_SKIN_FAMILIES.map((family) => family.id).sort());
    expect(container.querySelectorAll('[data-shelf="owned"] [data-skin]')).toHaveLength(4);
    expect(container.querySelectorAll('[data-shelf="locked"] [data-skin]')).toHaveLength(2);
    expect(container.textContent).not.toMatch(/\bOwned\b/);
    expect(container.textContent).not.toMatch(/Default order/i);

    const wearing = container.querySelector<HTMLElement>("[data-wearing]")!;
    expect(wearing.dataset.wearing).toBe("season-1");
    expect(wearing.textContent).toContain(words.cosmetics.wearing);
    expect(wearing.textContent).toContain(words.cosmetics.families["season-1"]);
    expect(wearing.textContent).toContain(words.cosmetics.realmOfAspect(aspectName(1)));
    expect(container.querySelector('[data-skin="season-1"] [data-standing="equipped"]')).not.toBeNull();
  });

  it("owns only Base for a player the season knows nothing of and shows no Wearing chip without a realm", async () => {
    directory.games = [];
    const container = await open();
    expect(container.querySelector('[data-preview="base"]')).not.toBeNull();
    expect(container.querySelector("[data-wearing]")).toBeNull();
    expect(container.querySelector('[data-standing="equipped"]')).toBeNull();
    expect(standings(container)).toEqual({
      base: "owned",
      "season-1": "season",
      "devcon-golden": "event",
      devcon: "event",
      starknet: "wallet",
      wonder: "wonder",
    });
  });

  it("shows the loading state, never a skin as locked, until the directory has answered", async () => {
    directory.games = null;
    const container = await open();
    expect(container.querySelector('[data-state="unknown"]')).not.toBeNull();
    expect(container.querySelector("[data-skin]")).toBeNull();
    expect(container.textContent).not.toContain(words.cosmetics.locked);
    directory.games = [season([realm({ aspect: 3 })], [SEASON_ONE_REALM_SKIN])];
    await drawAgain();
    expect(standings(container)["season-1"]).toBe("owned");
    expect(container.querySelector('[data-state="unknown"]')).toBeNull();
  });

  it("owns Season 1 once the Seal is held and Wonder on a Wonder realm", async () => {
    directory.games = [season([realm({ aspect: 3, has_wonder: true })], [SEASON_ONE_REALM_SKIN])];
    const container = await open();
    const owned = Object.entries(standings(container))
      .filter(([, standing]) => standing === "owned")
      .map(([skin]) => skin);
    expect(owned.sort()).toEqual(["base", "season-1", "wonder"]);
    expect(container.textContent).toContain(words.cosmetics.unlockedOf(3, 6));
  });

  it("lets the player browse all four Aspects and all four Ranks on Aspect-matched families", async () => {
    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], [SEASON_ONE_REALM_SKIN])];
    const container = await open();
    for (const familyId of ["season-1", "wonder"] as const) {
      await pick(container, familyId);
      for (const { id: aspectId } of aspects) {
        await pickAspect(container, aspectId);
        const slug = aspectName(aspectId).toLowerCase();
        const rankButtons = [...container.querySelectorAll<HTMLButtonElement>(".cosmetics__rank")];
        expect(rankButtons.map((button) => button.querySelector<HTMLElement>("[data-icon]")?.dataset.icon)).toEqual(
          REALM_RANKS.map((rank) => `${familyId}-${slug}-realm-${rank}`),
        );
        for (const [index, rank] of REALM_RANKS.entries()) {
          await act(async () => rankButtons[index]!.click());
          const expected = `${familyId}-${slug}-realm-${rank}`;
          expect(container.querySelector<HTMLElement>("[data-preview]")?.dataset.preview).toBe(`${familyId}-${slug}`);
          expect(container.querySelector<HTMLElement>("[data-preview] > [data-icon]")?.dataset.icon).toBe(expected);
          const matchingIcons = [...container.querySelectorAll<HTMLElement>(".cosmetics__matching [data-icon]")].map(
            (icon) => icon.dataset.icon,
          );
          expect(matchingIcons).toEqual([expected, expected]);
        }
      }
    }
  });

  it("marks only the player's own Aspect with the Yours badge across selection states and omits the old dot", async () => {
    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], [SEASON_ONE_REALM_SKIN])];
    const container = await open();
    await pick(container, "season-1");

    const ownButton = () => container.querySelector<HTMLButtonElement>('[data-preview-aspect="2"]')!;
    const otherButton = () => container.querySelector<HTMLButtonElement>('[data-preview-aspect="1"]')!;

    expect(container.querySelector(".cosmetics__yours-dot")).toBeNull();
    expect(container.querySelectorAll(".cosmetics__yours-badge")).toHaveLength(1);
    expect(ownButton().dataset.yours).toBe("true");
    expect(ownButton().getAttribute("aria-pressed")).toBe("true");
    expect(ownButton().querySelector(".cosmetics__yours-badge")?.textContent).toBe(words.cosmetics.yours);
    expect(otherButton().dataset.yours).toBeUndefined();
    expect(otherButton().querySelector(".cosmetics__yours-badge")).toBeNull();

    await pickAspect(container, 1);
    expect(otherButton().getAttribute("aria-pressed")).toBe("true");
    expect(ownButton().getAttribute("aria-pressed")).toBe("false");
    expect(ownButton().dataset.yours).toBe("true");
    expect(ownButton().querySelector(".cosmetics__yours-badge")?.textContent).toBe(words.cosmetics.yours);
    expect(container.querySelectorAll(".cosmetics__yours-badge")).toHaveLength(1);

    directory.games = [season([realm({ entity_id: 7, aspect: null })], [SEASON_ONE_REALM_SKIN])];
    await drawAgain();
    expect(container.querySelectorAll(".cosmetics__yours-badge")).toHaveLength(0);
    expect(container.querySelector(".cosmetics__yours-dot")).toBeNull();
  });

  it("distinguishes no settled realm from a realm without an Aspect when equipping Season 1", async () => {
    player.signedIn = true;
    directory.games = [season([], [SEASON_ONE_REALM_SKIN])];
    const container = await open();
    expect(standings(container)["season-1"]).toBe("owned");
    await pick(container, "season-1");
    expect(buttonNamed(container, words.cosmetics.equip)).toBeUndefined();
    expect(container.querySelector("[data-not-wearable]")?.textContent).toBe(words.cosmetics.settleToEquip);

    directory.games = [season([realm({ entity_id: 7, aspect: null })], [SEASON_ONE_REALM_SKIN])];
    await drawAgain();
    expect(buttonNamed(container, words.cosmetics.equip)).toBeUndefined();
    expect(container.querySelector("[data-not-wearable]")?.textContent).toBe(words.cosmetics.needsRealmAspect);
  });

  it("opens on the player's worn family at their realm rank and follows the directory until they pick one", async () => {
    directory.games = null;
    const container = await open();
    const stage = () => container.querySelector<HTMLElement>("[data-preview]")!;
    expect(container.querySelector("[data-preview]")).toBeNull();

    directory.games = [season([realm({ aspect: 4, has_wonder: true, level: 1 })], [])];
    await drawAgain();
    expect([stage().dataset.preview, stage().dataset.rank]).toEqual(["wonder-insight", "1"]);

    await pick(container, "devcon");
    directory.games = [season([realm({ aspect: 4, has_wonder: true, level: 2 })], [])];
    await drawAgain();
    expect([stage().dataset.preview, stage().dataset.rank]).toEqual(["devcon", "2"]);
  });

  it("says who holds a locked Season 1 family, with no way to buy it, and disables event-exclusive families", async () => {
    player.signedIn = true;
    const sealed = season([realm({ entity_id: 7, aspect: 2 })], []);
    directory.games = [{ ...sealed, player_state: { ...sealed.player_state, ancient_seal: true } }];
    const container = await open();
    await pick(container, "devcon-golden");
    expect(buttonNamed(container, words.cosmetics.eventExclusive)!.disabled).toBe(true);

    expect(standings(container)["season-1"]).toBe("season");
    await pick(container, "season-1");
    expect(container.querySelector(".cosmetics__preview .cosmetics__note")!.textContent).toBe(
      words.cosmetics.seasonOneHolders,
    );
    expect(container.querySelector(`.cosmetics a[href="${FRAGMENTS_PATH}"]`)).toBeNull();
    expect(buttonNamed(container, words.cosmetics.equip)).toBeUndefined();
  });

  it("asks a signed-out player to connect before equipping an owned family", async () => {
    directory.games = [];
    const container = await open();
    await pick(container, "base");
    expect(buttonNamed(container, words.cosmetics.connectToEquip)).toBeDefined();
  });

  it("joins the season shard from a fresh tab and equips a family through SetRealmSkin", async () => {
    player.signedIn = true;
    directory.games = [season([realm({ entity_id: 7, aspect: 3, has_wonder: true })], [])];
    const container = await open();
    expect(container.querySelector('[data-skin="wonder"] [data-standing="equipped"]')).not.toBeNull();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(joinGameplayAccount).toHaveBeenCalledWith({ chainId: "0x52" }, "0x123");
    expect(player.sent).toEqual([
      {
        context: expect.objectContaining({ chainId: "0x52", gameId: 1, intent: "play" }),
        command: { signer: testSigner, entity_id: 7, family: REALM_SKIN_FAMILIES.BASE_REALM_SKIN },
      },
    ]);
  });

  it("equips the player's live rehearsal realm when the official season has no realm for them", async () => {
    player.signedIn = true;
    directory.games = [
      season([], []),
      { ...season([realm({ entity_id: 8, aspect: 3, has_wonder: true })], []), game_id: 2, name: "rehearsal" },
    ];
    const container = await open();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(player.sent).toEqual([
      {
        context: expect.objectContaining({ gameId: 2 }),
        command: { signer: testSigner, entity_id: 8, family: REALM_SKIN_FAMILIES.BASE_REALM_SKIN },
      },
    ]);
  });

  it("equips the realm in the last game played when both live games have a realm", async () => {
    player.signedIn = true;
    player.activeGame = { chainId: "0x52", gameId: 2 };
    directory.games = [
      season([realm({ entity_id: 7, aspect: 3, has_wonder: true })], []),
      { ...season([realm({ entity_id: 8, aspect: 3, has_wonder: true })], []), game_id: 2, name: "rehearsal" },
    ];
    const container = await open();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, entity_id: 8, family: REALM_SKIN_FAMILIES.BASE_REALM_SKIN },
    ]);
  });

  it("offers sign-in recovery when the gameplay device has been revoked", async () => {
    player.signedIn = true;
    joinGameplayAccount.mockRejectedValueOnce(new DeviceRemovedError("0x1"));
    directory.games = [season([realm({ aspect: 3, has_wonder: true })], [])];
    const container = await open();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(buttonNamed(container, words.profile.signInAgain)).toBeDefined();
    expect(buttonNamed(container, words.tryAgain)).toBeUndefined();
  });

  it("links to device management when the gameplay device limit is reached", async () => {
    player.signedIn = true;
    joinGameplayAccount.mockRejectedValueOnce(new DeviceLimitError());
    directory.games = [season([realm({ aspect: 3, has_wonder: true })], [])];
    const container = await open();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(container.querySelector(`a[href="${DEVICES_PATH}"]`)?.textContent).toBe(words.doorway.removeDevice);
    expect(player.sent).toEqual([]);
  });

  it("rechecks a cached device before retrying a refused equip", async () => {
    player.signedIn = true;
    player.refused = true;
    useAccountStore.getState().setGameplayAccount(testSigner as unknown as AccountInterface, "0x123");
    joinGameplayAccount.mockRejectedValueOnce(new DeviceRemovedError("0x1"));
    directory.games = [season([realm({ aspect: 3, has_wonder: true })], [])];
    const container = await open();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(player.sent).toHaveLength(1);
    await press(container, words.tryAgain);
    expect(isAccountStatePrompt(useAccountStore.getState().provisioningError)).toBe(true);
    expect(player.sent).toHaveLength(1);
  });

  it("shows Equipping pending feedback and keeps actions locked until the directory reaches the receipt block", async () => {
    player.signedIn = true;
    const home = realm({ aspect: 3, has_wonder: true, realm_skin: REALM_SKIN_FAMILIES.BASE_REALM_SKIN });
    directory.games = [season([home], [])];
    const container = await open();
    await pick(container, "wonder");
    await press(container, words.cosmetics.equip);
    expect(buttonNamed(container, words.cosmetics.equipping)?.disabled).toBe(true);
    expect(player.sent).toHaveLength(1);

    directory.confirmedBlock = 11;
    await drawAgain();
    expect(buttonNamed(container, words.cosmetics.equip)?.disabled).toBe(false);
  });

  it("does not restore a signer or submit if the player signs out while attaching", async () => {
    player.signedIn = true;
    player.beforeAttach = () => {
      player.signedIn = false;
    };
    directory.games = [season([realm({ aspect: 3, has_wonder: true })], [])];
    const container = await open();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(player.sent).toEqual([]);
    expect(useAccountStore.getState().account).toBeNull();
  });

  it("waits for the transaction's block when the first status has no block", async () => {
    player.signedIn = true;
    player.reportedBlock = null;
    directory.games = [season([realm({ aspect: 3, has_wonder: true })], [])];
    const container = await open();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(testSigner.getTransactionReceipt).toHaveBeenCalledWith("0x1");
    directory.confirmedBlock = 14;
    await drawAgain();
    expect(buttonNamed(container, words.cosmetics.equipping)?.disabled).toBe(true);
    directory.confirmedBlock = 15;
    await drawAgain();
    expect(buttonNamed(container, words.cosmetics.equip)?.disabled).toBe(false);
  });

  it("releases an applied equip when the directory shows it during a receipt outage", async () => {
    player.signedIn = true;
    player.reportedBlock = null;
    testSigner.getTransactionReceipt.mockRejectedValue(new Error("receipt unavailable"));
    const home = realm({ aspect: 3, has_wonder: true });
    directory.games = [season([home], [])];
    const container = await open();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(buttonNamed(container, words.cosmetics.equipping)?.disabled).toBe(true);

    directory.games = [season([{ ...home, realm_skin: REALM_SKIN_FAMILIES.BASE_REALM_SKIN }], [])];
    await drawAgain();
    expect(container.querySelector('[data-wearing="base"]')).not.toBeNull();
    expect(container.querySelector('[data-skin="base"] [data-standing="equipped"]')).not.toBeNull();
    expect(buttonNamed(container, words.cosmetics.useAuto)?.disabled).toBe(false);
  });

  it("does not attach the old game when leaving Cosmetics during account join and retains pending equip across remount", async () => {
    player.signedIn = true;
    const attach = vi.fn();
    player.beforeAttach = attach;
    let finishJoin!: (signer: typeof testSigner) => void;
    joinGameplayAccount.mockImplementationOnce(() => new Promise((resolve) => (finishJoin = resolve)));
    directory.games = [season([realm({ aspect: 3, has_wonder: true })], [])];
    const container = await open();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    await act(async () => root?.unmount());
    root = null;
    await act(async () => finishJoin(testSigner));
    expect(attach).not.toHaveBeenCalled();

    player.beforeAttach = () => {};
    player.outcomeMissing = true;
    let finishWait!: () => void;
    player.beforeOutcome = () => new Promise((resolve) => (finishWait = resolve));
    const first = await open();
    await pick(first, "base");
    await press(first, words.cosmetics.equip);
    await act(async () => root?.unmount());
    root = null;
    const reopened = await open();
    await pick(reopened, "base");
    expect(buttonNamed(reopened, words.cosmetics.equipping)?.disabled).toBe(true);
    await act(async () => finishWait());
    expect(buttonNamed(reopened, words.cosmetics.equipping)?.disabled).toBe(true);
    directory.confirmedBlock = 15;
    await drawAgain();
    expect(buttonNamed(reopened, words.tryAgain)).toBeUndefined();
    expect(buttonNamed(reopened, words.cosmetics.equip)?.disabled).toBe(false);
  });

  it("never shows an equip the chain confirmed as failed when the game client closes before its answer", async () => {
    player.signedIn = true;
    player.beforeOutcome = () => Promise.reject(new Error("Game client disposed"));
    directory.games = [season([realm({ aspect: 3, has_wonder: true })], [])];
    const container = await open();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(testSigner.getTransactionReceipt).toHaveBeenCalledWith("0x1");
    expect(buttonNamed(container, words.tryAgain)).toBeUndefined();
    expect(buttonNamed(container, words.cosmetics.equipping)?.disabled).toBe(true);
    directory.confirmedBlock = 15;
    await drawAgain();
    expect(buttonNamed(container, words.cosmetics.equip)?.disabled).toBe(false);
  });

  it("asks to try again once the receipt of an unanswered equip shows it reverted", async () => {
    player.signedIn = true;
    player.beforeOutcome = () => Promise.reject(new Error("Game client disposed"));
    testSigner.getTransactionReceipt.mockResolvedValue({
      block_number: 15,
      execution_status: "REVERTED",
      revert_reason: "game is over",
    });
    directory.games = [season([realm({ aspect: 3, has_wonder: true })], [])];
    const container = await open();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(buttonNamed(container, words.tryAgain)?.disabled).toBe(false);
  });

  it("falls back to Base for a Wonder realm without an Aspect and offers no reset action when Base matches automatic selection", async () => {
    player.signedIn = true;
    const home = realm({ has_wonder: true, realm_skin: REALM_SKIN_FAMILIES.BASE_REALM_SKIN });
    directory.games = [season([home], [])];
    const container = await open();
    expect(standings(container).wonder).toBe("wonder");
    expect(container.querySelector('[data-preview="base"]')).not.toBeNull();
    expect(container.querySelector('[data-skin="base"] [data-standing="equipped"]')).not.toBeNull();
    expect(buttonNamed(container, words.cosmetics.useBase)).toBeUndefined();
    expect(buttonNamed(container, words.cosmetics.useAuto)).toBeUndefined();
  });

  it("only offers Auto when it would change the worn skin, and offers Use Base otherwise on non-Base skins", async () => {
    player.signedIn = true;
    useAccountStore.setState({ account: { address: "0x1" } } as never);
    const home = realm({ entity_id: 7, aspect: 3, has_wonder: true });
    directory.games = [season([home], [])];
    const container = await open();
    expect(container.querySelector('[data-wearing="wonder"]')).not.toBeNull();
    expect(buttonNamed(container, words.cosmetics.useAuto)).toBeUndefined();
    await press(container, words.cosmetics.useBase);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, entity_id: 7, family: REALM_SKIN_FAMILIES.BASE_REALM_SKIN },
    ]);

    directory.games = [season([{ ...home, realm_skin: REALM_SKIN_FAMILIES.BASE_REALM_SKIN }], [])];
    directory.confirmedBlock = 15;
    await drawAgain();
    await pick(container, "base");
    await press(container, words.cosmetics.useAuto);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, entity_id: 7, family: REALM_SKIN_FAMILIES.BASE_REALM_SKIN },
      { signer: testSigner, entity_id: 7, family: REALM_SKIN_FAMILIES.DEFAULT_REALM_SKIN },
    ]);

    directory.games = [season([{ ...home, realm_skin: REALM_SKIN_FAMILIES.WONDER_REALM_SKIN }], [])];
    directory.confirmedBlock = 20;
    await drawAgain();
    await pick(container, "wonder");
    expect(buttonNamed(container, words.cosmetics.useAuto)).toBeUndefined();
    expect(buttonNamed(container, words.cosmetics.useBase)).toBeDefined();

    player.refused = true;
    directory.games = [season([{ ...home, realm_skin: REALM_SKIN_FAMILIES.BASE_REALM_SKIN }], [])];
    directory.confirmedBlock = 25;
    await drawAgain();
    await pick(container, "wonder");
    await press(container, words.cosmetics.equip);
    expect(buttonNamed(container, words.tryAgain)).toBeDefined();
    await pick(container, "base");
    expect(buttonNamed(container, words.tryAgain)).toBeUndefined();
  });

  it("leaves Equip unavailable when the live game does not enable realm skins", async () => {
    player.signedIn = true;
    const game = season([realm({ aspect: 3, has_wonder: true })], []);
    directory.games = [{ ...game, realm_skin_enabled: false }];
    const container = await open();
    await pick(container, "base");
    expect(buttonNamed(container, words.cosmetics.equip)).toBeUndefined();
    expect(container.textContent).toContain(words.cosmetics.equipUnavailable);
  });

  it("treats Devcon and Golden Devcon as separate freely equippable families when both are held", async () => {
    player.signedIn = true;
    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], [DEVCON_REALM_SKIN])];
    const container = await open();
    expect(standings(container).devcon).toBe("owned");
    expect(standings(container)["devcon-golden"]).toBe("event");

    const both = [DEVCON_REALM_SKIN, GOLDEN_DEVCON_REALM_SKIN];
    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], both)];
    await drawAgain();
    expect(standings(container).devcon).toBe("owned");
    expect(standings(container)["devcon-golden"]).toBe("owned");
    expect(container.querySelector('[data-wearing="devcon-golden"]')).not.toBeNull();
    expect(container.querySelector('[data-skin="devcon-golden"] [data-standing="equipped"]')).not.toBeNull();

    await pick(container, "devcon");
    await press(container, words.cosmetics.equip);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, entity_id: 7, family: REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN },
    ]);

    directory.games = [season([realm({ entity_id: 7, aspect: 2, realm_skin: DEVCON_REALM_SKIN })], both)];
    directory.confirmedBlock = 15;
    await drawAgain();
    expect(container.querySelector('[data-wearing="devcon"]')).not.toBeNull();

    await pick(container, "devcon-golden");
    await press(container, words.cosmetics.equip);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, entity_id: 7, family: REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN },
      { signer: testSigner, entity_id: 7, family: REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN },
    ]);
  });

  it("unlocks all six families on dev games and hides the Locked shelf when none remain locked", async () => {
    expect(devCosmeticsUnlocked({ dev_mode_on: false })).toBe(false);
    expect(devCosmeticsUnlocked(undefined)).toBe(false);
    expect(devCosmeticsUnlocked({ dev_mode_on: true })).toBe(true);

    player.signedIn = true;
    useAccountStore.setState({ account: { address: "0x1" } } as never);
    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], [], false)];
    const container = await open();
    expect(standings(container).devcon).toBe("event");
    expect(standings(container)["devcon-golden"]).toBe("event");
    expect(standings(container)["season-1"]).toBe("season");
    expect(standings(container).wonder).toBe("wonder");
    expect(standings(container).starknet).toBe("wallet");

    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], [], [SEASON_ONE_REALM_SKIN])];
    await drawAgain();
    expect(container.querySelector('[data-shelf="locked"]')).toBeNull();
    expect(container.querySelectorAll('[data-shelf="owned"] [data-skin]')).toHaveLength(6);

    await pick(container, "devcon-golden");
    await press(container, words.cosmetics.equip);
    directory.confirmedBlock = 15;
    await drawAgain();
    await pick(container, "wonder");
    await press(container, words.cosmetics.equip);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, entity_id: 7, family: REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN },
      { signer: testSigner, entity_id: 7, family: REALM_SKIN_FAMILIES.WONDER_REALM_SKIN },
    ]);
  });

  it("locks the Starknet Bunker until the account holds it, then wears it unless a higher skin is worn, and equips it over one", async () => {
    player.signedIn = true;
    useAccountStore.setState({ account: { address: "0x1" } } as never);
    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], [])];
    const container = await open();
    expect(standings(container).starknet).toBe("wallet");
    await pick(container, "starknet");
    expect(container.textContent).toContain(words.cosmetics.connectStarknetWallet);
    await press(container, words.cosmetics.connectWallet);
    expect(container.querySelector("[data-where]")!.textContent).toBe(WALLET_PATH);

    await act(async () => root?.unmount());
    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], [STARKNET_REALM_SKIN])];
    const wearing = await open();
    expect(standings(wearing).starknet).toBe("owned");
    expect(wearing.querySelector<HTMLElement>("[data-wearing]")!.dataset.wearing).toBe("starknet");

    await act(async () => root?.unmount());
    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], [SEASON_ONE_REALM_SKIN, STARKNET_REALM_SKIN])];
    const owned = await open();
    expect(owned.querySelector<HTMLElement>("[data-wearing]")!.dataset.wearing).toBe("season-1");
    await pick(owned, "starknet");
    await press(owned, words.cosmetics.equip);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, entity_id: 7, family: REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN },
    ]);
  });

  it("opens inside You on a phone", async () => {
    directory.games = [];
    const container = await open(390);
    expect(container.querySelector("[data-where]")!.textContent).toBe(`${PROFILE_PATH}${COSMETICS_HASH}`);
  });
});
