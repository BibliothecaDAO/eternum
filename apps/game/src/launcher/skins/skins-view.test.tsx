import { act } from "react";
import type { AccountInterface } from "starknet";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { HeraldPlayerStructure } from "@bibliothecadao/eternum/game-sync";
import { TransactionNoAnswerError } from "@bibliothecadao/eternum/game-client";
import {
  ASPECT_KNIGHT_SKINS,
  aspects,
  GIFT_ARCHER_SKIN,
  rankName,
  seasonGameName,
  StructureType,
  TROOP_SKINS,
} from "@bibliothecadao/types";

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
vi.mock("@/shell/herald", async (original) => ({
  ...(await original<typeof import("@/shell/herald")>()),
  useDirectory: () => ({
    data: directory.games === null ? undefined : { games: directory.games, confirmedBlock: directory.confirmedBlock },
    isPending: directory.games === null,
    isError: false,
    refetch: async () => {},
  }),
  useRealmsPlayer: () => ({ data: "0xa1" }),
  useRecentResults: () => ({ isSuccess: true, isError: false, data: { games: [], failures: [] } }),
  useSettledGames: () => ({ isSuccess: true, isError: false, data: [] }),
}));
vi.mock("@/hooks/context/identity-session", async (original) => {
  const actual = await original<typeof import("@/hooks/context/identity-session")>();
  const session = () => ({
    status: player.signedIn ? "signed-in" : "signed-out",
    session: player.signedIn
      ? { session: { id: "signed-in-test" }, user: { id: "aldric-id", image: null, name: "Aldric", realmsId: "0x123" } }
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
          set_account_skin: async (command: unknown) => {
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
import { REALM_RANKS } from "@/three/cosmetics/realm-skins";
import { words } from "@/ui/design-system/kit/words";

import { HOME_PATH } from "../places-route";
import { stoodAt } from "@/testing/stood-at";
import { ARMY_SKINS_PATH, COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";
import { DEVICES_PATH, WALLET_PATH } from "@/shell/profile/settings-route";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import { type LauncherPage, leaveLauncherPages, openLauncherPage, waitingOn } from "@/testing/launcher-page";
import { COMPUTER_WINDOWS, expectChatBeside } from "@/testing/chat-beside";
import { LauncherChat } from "../windows/launcher-chat";
import { SkinsView } from "./skins-view";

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

const season = (
  structures: HeraldPlayerStructure[],
  skins: readonly number[],
  dev_mode_on = false,
  equipped_skins?: Record<number, number>,
) => ({
  chainId: "0x52",
  game_id: 1,
  name: seasonGameName(NOW - 1_000),
  mode: "frontier",
  status: "Live",
  dev_mode_on,
  realm_skin_enabled: true,
  clock: { start_main_at: NOW - 1_000, end_at: NOW + 100_000 },
  player_state: { registered: true, settled: true, structures, fragments: null, skins, equipped_skins },
});

let shown: LauncherPage | null = null;
afterEach(async () => {
  if (shown) {
    directory.confirmedBlock = 15;
    await drawAgain();
  }
  await leaveLauncherPages();
  shown = null;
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

const open = async (at = COSMETICS_PATH) => {
  shown = await openLauncherPage({ [COSMETICS_PATH]: <SkinsView /> }, { at });
  return shown.page;
};
const leave = async () => {
  await shown?.leave();
  shown = null;
};
const drawAgain = () => shown!.draw();

const standings = (container: HTMLElement) =>
  Object.fromEntries(
    [...container.querySelectorAll<HTMLElement>("[data-skin]")].map((card) => [
      card.dataset.skin,
      card.dataset.standing,
    ]),
  );

const lockedAmong = (container: HTMLElement, cards: string) =>
  [...container.querySelectorAll<HTMLElement>(cards)].map((card) => [
    card.dataset.skin ?? card.dataset.armySkin,
    card.getAttribute("aria-label")!.includes(words.cosmetics.locked),
  ]);

const buttonNamed = (container: HTMLElement, name: string) =>
  [...container.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === name);

const press = (container: HTMLElement, name: string) =>
  act(async () => {
    buttonNamed(container, name)!.click();
    await vi.dynamicImportSettled();
  });

const pick = async (container: HTMLElement, skin: string) =>
  act(async () => container.querySelector<HTMLElement>(`[data-skin="${skin}"]`)!.click());

const worn = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("[data-skin][data-equipped]")?.dataset.skin;
const stood = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-skins]")?.dataset.skins;
const tabNamed = (container: HTMLElement, name: string) =>
  [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === name);
const rankLit = (container: HTMLElement) =>
  REALM_RANKS.map(rankName).find((name) => tabNamed(container, name)?.getAttribute("aria-selected") === "true");

describe("the army skins beside the castle's", () => {
  const openArmy = async () => {
    const container = await open();
    await act(async () => tabNamed(container, words.armySkins.army)!.click());
    return container;
  };
  const armySkin = (container: HTMLElement, paint: string) =>
    container.querySelector<HTMLElement>(`[data-army-skin="${paint}"]`)!;
  const worn = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLElement>("[data-army-skin][data-worn]")].map((card) => card.dataset.armySkin);
  const lineOf = async (container: HTMLElement, paint: string) => {
    const button = armySkin(container, paint);
    await act(async () => (button.closest("button") ?? button.querySelector("button") ?? button).click());
    const { withTheSeal, withFirstPurchase } = words.armySkins;
    return [withTheSeal, withFirstPurchase, words.cosmetics.equipped].filter((line) =>
      container.textContent!.includes(line),
    );
  };

  it("opens on the side its address names, the castle's or the army's, and turns to the other by its tab", async () => {
    directory.games = [season([realm({ aspect: 3 })], [])];
    const lit = (container: HTMLElement) =>
      [words.cosmetics.castle, words.armySkins.army].filter(
        (name) => tabNamed(container, name)!.getAttribute("aria-selected") === "true",
      );
    expect(lit(await open())).toEqual([words.cosmetics.castle]);
    await leave();
    const container = await open(ARMY_SKINS_PATH);
    expect(lit(container)).toEqual([words.armySkins.army]);
    expect(armySkin(container, ASPECT_KNIGHT_SKINS[3].paint)).not.toBeNull();
    await act(async () => tabNamed(container, words.cosmetics.castle)!.click());
    expect(lit(container)).toEqual([words.cosmetics.castle]);
  });

  it("offers every catalog skin with their unlocks to a player who holds neither", async () => {
    directory.games = [season([realm({ aspect: 3 })], [])];
    const container = await openArmy();
    const shownSkins = [...container.querySelectorAll<HTMLElement>("[data-army-skin]")];
    expect(shownSkins.map(({ dataset }) => [dataset.armySkin, dataset.held])).toEqual(
      TROOP_SKINS.map(({ paint }) => [paint, "false"]),
    );
    expect(worn(container)).toEqual([]);
    expect(await lineOf(container, ASPECT_KNIGHT_SKINS[3].paint)).toEqual([words.armySkins.withTheSeal]);
    expect(await lineOf(container, GIFT_ARCHER_SKIN.paint)).toEqual([words.armySkins.withFirstPurchase]);
  });

  it.each(TROOP_SKINS)("equips and resets $paint without a Realm", async (skin) => {
    player.signedIn = true;
    const slot = skin === GIFT_ARCHER_SKIN ? 3 : 1;
    const game = season([], [skin.skin]);
    const wearing = (code: number) => [
      { ...game, player_state: { ...game.player_state, equipped_skins: { [slot]: code } } },
    ];
    directory.games = wearing(0);
    const container = await openArmy();
    await lineOf(container, skin.paint);
    await press(container, words.cosmetics.equip);
    directory.games = wearing(skin.skin);
    await drawAgain();
    expect(worn(container)).toEqual([skin.paint]);
    await press(container, words.cosmetics.useBase);
    directory.games = wearing(0);
    await drawAgain();
    expect(worn(container)).toEqual([]);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, slot, skin: skin.skin },
      { signer: testSigner, slot, skin: 0 },
    ]);
  });

  it.each(COMPUTER_WINDOWS)("stands beside the chat, closed and open, on a %ix%i window", async (width, height) => {
    player.signedIn = true;
    directory.games = [season([realm({})], [])];
    const beside = (
      <>
        <SkinsView />
        <LauncherChat />
      </>
    );
    shown = await openLauncherPage({ [COSMETICS_PATH]: beside }, { at: COSMETICS_PATH, width, height });
    const { page } = shown;
    await vi.waitFor(() => expect(page.querySelector("[data-skins]")).not.toBeNull());
    expect(page.querySelector("[data-skins] [data-cut-words]")).toBeNull();
    await expectChatBeside(page, () => [
      page.querySelector<HTMLElement>('[role="navigation"]'),
      page.querySelector<HTMLElement>("[data-skins]"),
    ]);
  });

  it.each(aspects)("defaults to the Realm's $name Knight and the Archer until a slot is chosen", async ({ id }) => {
    directory.games = [
      season(
        [realm({ aspect: id })],
        TROOP_SKINS.map(({ skin }) => skin),
      ),
    ];
    const container = await openArmy();
    const knight = ASPECT_KNIGHT_SKINS[id].paint;
    expect(worn(container)).toEqual([knight, GIFT_ARCHER_SKIN.paint]);
    expect(container.querySelectorAll("[data-army-skin]")).toHaveLength(TROOP_SKINS.length);
    expect(container.querySelectorAll('[data-skins] [role="tab"]')).toHaveLength(2);
    expect(armySkin(container, knight).getAttribute("aria-pressed")).toBe("true");
    expect(await lineOf(container, GIFT_ARCHER_SKIN.paint)).toEqual([words.cosmetics.equipped]);
    expect(await lineOf(container, knight)).toEqual([words.cosmetics.equipped]);
  });
});

describe("the skins at the castle", () => {
  it("owns and wears Base by default for a player the season knows nothing of", async () => {
    directory.games = [];
    const container = await open();
    expect(stood(container)).toBe("base");
    expect(container.querySelector('[data-skin="wonder"]')?.textContent).toBe(words.cosmetics.states.wonder);
    expect(worn(container)).toBe("base");
    expect(standings(container)).toEqual({
      base: "owned",
      "season-1": "season",
      "devcon-golden": "event",
      devcon: "event",
      starknet: "wallet",
      wonder: "wonder",
    });
  });

  it("opens on an owned castle skin without a Realm when no account slot is set yet", async () => {
    player.signedIn = true;
    directory.games = [season([], [DEVCON_REALM_SKIN], false, {})];
    const container = await open();
    expect(stood(container)).toBe("devcon");
    expect(worn(container)).toBe("devcon");
    expect(buttonNamed(container, words.cosmetics.useBase)).toBeDefined();
    expect(buttonNamed(container, words.cosmetics.useAuto)).toBeUndefined();
    await pick(container, "base");
    expect(buttonNamed(container, words.cosmetics.equip)).toBeDefined();
  });

  it("marks as locked every castle and soldier a player does not own, signed in or out, and none they own", async () => {
    const lockedCastles = (container: HTMLElement) =>
      lockedAmong(container, "[data-skin]").flatMap(([skin, isLocked]) => (isLocked ? [skin] : []));
    const lockedSoldiers = async (container: HTMLElement) => {
      await act(async () => tabNamed(container, words.armySkins.army)!.click());
      return lockedAmong(container, "[data-army-skin]").flatMap(([skin, isLocked]) => (isLocked ? [skin] : []));
    };
    directory.games = [];
    const signedOut = await open();
    expect(lockedCastles(signedOut).toSorted()).toEqual(["devcon", "devcon-golden", "season-1", "starknet", "wonder"]);
    expect(await lockedSoldiers(signedOut)).toHaveLength(TROOP_SKINS.length);

    await leave();
    player.signedIn = true;
    directory.games = [season([realm({ aspect: 2 })], [STARKNET_REALM_SKIN, GIFT_ARCHER_SKIN.skin])];
    const holder = await open();
    expect(lockedCastles(holder).toSorted()).toEqual(["devcon", "devcon-golden", "season-1", "wonder"]);
    const soldiers = await lockedSoldiers(holder);
    expect(soldiers).toEqual(Object.values(ASPECT_KNIGHT_SKINS).map(({ paint }) => paint));
    expect(soldiers).not.toContain(GIFT_ARCHER_SKIN.paint);
  });

  it("shows the loading state and no skin until the directory has answered", async () => {
    directory.games = null;
    const container = await open();
    expect(waitingOn(container)).toContain(words.homeStep.loading);
    expect(container.querySelector("[data-skin]")).toBeNull();
    directory.games = [season([realm({ aspect: 3 })], [SEASON_ONE_REALM_SKIN])];
    await drawAgain();
    expect(standings(container)["season-1"]).toBe("owned");
    expect(waitingOn(container)).not.toContain(words.homeStep.loading);
  });

  it("owns Season 1 once the Seal is held and Wonder on a Wonder realm", async () => {
    directory.games = [season([realm({ aspect: 3, has_wonder: true })], [SEASON_ONE_REALM_SKIN])];
    const container = await open();
    const owned = Object.entries(standings(container))
      .filter(([, standing]) => standing === "owned")
      .map(([skin]) => skin);
    expect(owned.sort()).toEqual(["base", "season-1", "wonder"]);
  });

  it("equips Season 1 before founding and previews it without an Aspect", async () => {
    player.signedIn = true;
    const game = season([], [SEASON_ONE_REALM_SKIN]);
    directory.games = [game];
    const container = await open();
    await pick(container, "season-1");
    await press(container, words.cosmetics.equip);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, slot: 0, skin: SEASON_ONE_REALM_SKIN },
    ]);
    directory.games = [
      { ...game, player_state: { ...game.player_state, equipped_skins: { 0: SEASON_ONE_REALM_SKIN } } },
    ];
    await drawAgain();
    expect(worn(container)).toBe("season-1");
  });

  it("opens on the player's worn family at their realm rank and follows the directory until they pick one", async () => {
    directory.games = null;
    const container = await open();
    expect(stood(container)).toBeUndefined();

    directory.games = [season([realm({ aspect: 4, has_wonder: true, level: 1 })], [])];
    await drawAgain();
    expect([stood(container), rankLit(container)]).toEqual(["wonder-insight", rankName(1)]);

    await pick(container, "devcon");
    directory.games = [season([realm({ aspect: 4, has_wonder: true, level: 2 })], [])];
    await drawAgain();
    expect([stood(container), rankLit(container)]).toEqual(["devcon", rankName(2)]);
  });

  it("says who holds a locked Season 1 family, with no way to buy it, and disables event-exclusive families", async () => {
    player.signedIn = true;
    const sealed = season([realm({ entity_id: 7, aspect: 2 })], []);
    directory.games = [{ ...sealed, player_state: { ...sealed.player_state, ancient_seal: true } }];
    const container = await open();
    const waysToTheShop = () => container.querySelectorAll(`a[href="${FRAGMENTS_PATH}"]`).length;
    const onTheBar = waysToTheShop();
    await pick(container, "devcon-golden");
    expect(container.textContent).toContain(words.cosmetics.eventExclusive);
    expect(buttonNamed(container, words.cosmetics.equip)).toBeUndefined();

    expect(standings(container)["season-1"]).toBe("season");
    await pick(container, "season-1");
    expect(container.textContent).toContain(words.cosmetics.seasonOneHolders);
    expect(waysToTheShop()).toBe(onTheBar);
    expect(buttonNamed(container, words.cosmetics.equip)).toBeUndefined();
  });

  it("asks a signed-out player to connect before equipping an owned family", async () => {
    directory.games = [];
    const container = await open();
    await pick(container, "base");
    expect(buttonNamed(container, words.cosmetics.signInToEquip)?.disabled).toBe(false);
  });

  it("joins the season shard from a fresh tab and equips a family through SetAccountSkin", async () => {
    player.signedIn = true;
    directory.games = [season([realm({ entity_id: 7, aspect: 3, has_wonder: true })], [])];
    const container = await open();
    expect(worn(container)).toBe("wonder");
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(joinGameplayAccount).toHaveBeenCalledWith({ chainId: "0x52" }, "0x123");
    expect(player.sent).toEqual([
      {
        context: expect.objectContaining({ chainId: "0x52", gameId: 1, intent: "play" }),
        command: { signer: testSigner, slot: 0, skin: REALM_SKIN_FAMILIES.BASE_REALM_SKIN },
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
        command: { signer: testSigner, slot: 0, skin: REALM_SKIN_FAMILIES.BASE_REALM_SKIN },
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
      { signer: testSigner, slot: 0, skin: REALM_SKIN_FAMILIES.BASE_REALM_SKIN },
    ]);
  });

  it("offers sign-in recovery when the gameplay device has been revoked", async () => {
    player.signedIn = true;
    joinGameplayAccount.mockRejectedValueOnce(new DeviceRemovedError("0x1"));
    directory.games = [season([realm({ aspect: 3, has_wonder: true })], [])];
    const container = await open();
    await pick(container, "base");
    await press(container, words.cosmetics.equip);
    expect(buttonNamed(container, words.profile.signInAgain)?.disabled).toBe(false);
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

    directory.games = [season([home], [], false, { 0: REALM_SKIN_FAMILIES.BASE_REALM_SKIN })];
    await drawAgain();
    expect(worn(container)).toBe("base");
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
    await leave();
    await act(async () => finishJoin(testSigner));
    expect(attach).not.toHaveBeenCalled();

    player.beforeAttach = () => {};
    player.outcomeMissing = true;
    let finishWait!: () => void;
    player.beforeOutcome = () => new Promise((resolve) => (finishWait = resolve));
    const first = await open();
    await pick(first, "base");
    await press(first, words.cosmetics.equip);
    await leave();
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
    const home = realm({ has_wonder: true });
    directory.games = [season([home], [], false, { 0: REALM_SKIN_FAMILIES.BASE_REALM_SKIN })];
    const container = await open();
    expect(standings(container).wonder).toBe("wonder");
    expect(stood(container)).toBe("base");
    expect(worn(container)).toBe("base");
    expect(buttonNamed(container, words.cosmetics.useBase)).toBeUndefined();
    expect(buttonNamed(container, words.cosmetics.useAuto)).toBeUndefined();
  });

  it("only offers Auto when it would change the worn skin, and offers Use Base otherwise on non-Base skins", async () => {
    player.signedIn = true;
    useAccountStore.setState({ account: { address: "0x1" } } as never);
    const home = realm({ entity_id: 7, aspect: 3, has_wonder: true });
    directory.games = [season([home], [])];
    const container = await open();
    expect(worn(container)).toBe("wonder");
    expect(buttonNamed(container, words.cosmetics.useAuto)).toBeUndefined();
    await press(container, words.cosmetics.useBase);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, slot: 0, skin: REALM_SKIN_FAMILIES.BASE_REALM_SKIN },
    ]);

    directory.games = [season([home], [], false, { 0: REALM_SKIN_FAMILIES.BASE_REALM_SKIN })];
    directory.confirmedBlock = 15;
    await drawAgain();
    await pick(container, "base");
    await press(container, words.cosmetics.useAuto);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, slot: 0, skin: REALM_SKIN_FAMILIES.BASE_REALM_SKIN },
      { signer: testSigner, slot: 0, skin: REALM_SKIN_FAMILIES.DEFAULT_REALM_SKIN },
    ]);

    directory.games = [season([home], [], false, { 0: REALM_SKIN_FAMILIES.WONDER_REALM_SKIN })];
    directory.confirmedBlock = 20;
    await drawAgain();
    await pick(container, "wonder");
    expect(buttonNamed(container, words.cosmetics.useAuto)).toBeUndefined();
    expect(buttonNamed(container, words.cosmetics.useBase)).toBeDefined();

    player.refused = true;
    directory.games = [season([home], [], false, { 0: REALM_SKIN_FAMILIES.BASE_REALM_SKIN })];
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
    expect(worn(container)).toBe("devcon-golden");
    expect(worn(container)).toBe("devcon-golden");

    await pick(container, "devcon");
    await press(container, words.cosmetics.equip);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, slot: 0, skin: REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN },
    ]);

    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], both, false, { 0: DEVCON_REALM_SKIN })];
    directory.confirmedBlock = 15;
    await drawAgain();
    expect(worn(container)).toBe("devcon");

    await pick(container, "devcon-golden");
    await press(container, words.cosmetics.equip);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, slot: 0, skin: REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN },
      { signer: testSigner, slot: 0, skin: REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN },
    ]);
  });

  it("unlocks all six families on dev games and locks none of them", async () => {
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

    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], [], true)];
    await drawAgain();
    expect(Object.values(standings(container))).toEqual(Array.from({ length: 6 }, () => "owned"));

    await pick(container, "devcon-golden");
    await press(container, words.cosmetics.equip);
    directory.confirmedBlock = 15;
    await drawAgain();
    await pick(container, "wonder");
    await press(container, words.cosmetics.equip);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, slot: 0, skin: REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN },
      { signer: testSigner, slot: 0, skin: REALM_SKIN_FAMILIES.WONDER_REALM_SKIN },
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

    await leave();
    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], [STARKNET_REALM_SKIN])];
    const wearing = await open();
    expect(standings(wearing).starknet).toBe("owned");
    expect(worn(wearing)).toBe("starknet");

    await leave();
    directory.games = [season([realm({ entity_id: 7, aspect: 2 })], [SEASON_ONE_REALM_SKIN, STARKNET_REALM_SKIN])];
    const owned = await open();
    expect(worn(owned)).toBe("season-1");
    await pick(owned, "starknet");
    await press(owned, words.cosmetics.equip);
    expect(player.sent.map(({ command }) => command)).toEqual([
      { signer: testSigner, slot: 0, skin: REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN },
    ]);
  });
});

it("insets the skin name and closes the phone wardrobe to Home", async () => {
  directory.games = [];
  shown = await openLauncherPage({ [COSMETICS_PATH]: <SkinsView /> }, { at: COSMETICS_PATH, width: 390, height: 844 });
  const container = shown.page;
  const panel = container.querySelector<HTMLElement>("[data-skins]")!;
  expect(stoodAt(panel.querySelector("h2")!).left - stoodAt(panel).left).toBeGreaterThanOrEqual(10);
  const close = panel.querySelector<HTMLButtonElement>(`button[aria-label="${words.close}"]`)!;
  await act(async () => close.click());
  expect(container.querySelector("[data-where]")?.textContent).toBe(HOME_PATH);
});
