import { aspectName, ordersOfAspect } from "@bibliothecadao/types";
import { IdentityRequestError } from "@realms-world/identity";
import { firstAccountClassOn, playerAccountOn } from "@realms-world/identity/account";
import { shortString } from "starknet";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { chain, provider } = vi.hoisted(() => {
  const chain = { shard: { chainId: "" }, devices: [] as string[] };
  const provider = {
    getClassHashAt: async () => {
      if (chain.devices.length === 0) throw { code: 20 };
      return "0x3";
    },
    callContract: async ({ entrypoint, calldata }: { entrypoint: string; calldata?: string[] }) => {
      if (entrypoint === "authentication") return ["0x1", "0x3"];
      if (chain.devices.length === 0) throw { code: 20 };
      if (entrypoint === "device_change_counter") return [`0x${chain.devices.length.toString(16)}`];
      return [chain.devices.some((device) => BigInt(device) === BigInt(calldata![0]!)) ? "0x1" : "0x0"];
    },
  };
  return { chain, provider };
});
vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  openDirectoryShard: async () => chain.shard,
  requireOpenShard: async () => chain.shard,
}));
vi.mock("@/utils/shard-rpc-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/shard-rpc-provider")>()),
  getShardRpcProvider: () => provider,
}));

import { GameplayAccountSync } from "@/hooks/context/gameplay-account-sync";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { PREREGISTRATION } from "@/shell/play/preregistration-prizes";
import { buttonSaying, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { PlacePage } from "../place-page";
import { NEXT_SEASON_PATH } from "../places-route";

const CHAIN_ID = shortString.encodeShortString("REALMS_DEV_2");
const REALMS_ID = "0x2";
const GAME_PATH = `/g/${CHAIN_ID}/1`;
const shard = {
  chainId: CHAIN_ID,
  url: "https://herald.test",
  rpcUrl: "https://rpc.test",
  accountClassHash: firstAccountClassOn(CHAIN_ID),
  guardianPublicKey: "0x9",
  contracts: { games: "0x6a3e5" },
  l2GasBound: "0x47868c00",
};
const served = { order: null as number | null };
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

const approved = async ({ deviceKey }: { deviceKey: string }) => {
  chain.devices.push(deviceKey);
  return ["0x5", "0x6"];
};
const approveDevice = () => vi.mocked(identityClient.approveDeviceChange);

beforeEach(() => {
  chain.shard = shard;
  chain.devices = [];
  served.order = null;
  localStorage.clear();
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00Z", userId: REALMS_ID },
      user: { id: REALMS_ID, realmsId: REALMS_ID, address: null, name: "player", email: "player@test" },
    },
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(identityClient, "joinedShare").mockResolvedValue(null);
  vi.spyOn(identityClient, "approveDeviceChange").mockImplementation(approved);
  vi.spyOn(identityClient, "getOrderIntent").mockImplementation(async () => ({ order: served.order, members: {} }));
  vi.spyOn(identityClient, "chooseOrder").mockImplementation(async (order) => {
    served.order = order;
    return { order, members: { [order]: 1 } };
  });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    if (pathname === "/api/factory/calendar")
      return Response.json({
        phases: [
          {
            phase: "frontier",
            season: PREREGISTRATION.season,
            startsAt: inDays(3),
            endsAt: inDays(53),
          },
        ],
      });
    if (pathname === "/api/directory")
      return Response.json({ shard: { url: shard.url, chainId: CHAIN_ID, manifest: null, games: [] } });
    return Response.json({ games: [], next: null, failures: [], profiles: {} });
  });
});

afterEach(async () => {
  await leaveLauncherPages();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  useIdentitySessionStore.setState({ status: "loading", session: null });
  useAccountStore.getState().setGameplayAccount(null, null);
});

const standBefore = async () => {
  const { page } = await openLauncherPage(
    { [NEXT_SEASON_PATH]: <PlacePage name="before" /> },
    { at: NEXT_SEASON_PATH, land: false },
  );
  const says = (line: string) => settled(() => expect(page.textContent).toContain(line));
  return { page, says };
};

const register = async () => {
  const stand = await standBefore();
  await settled(() => expect(stand.page.querySelector('[data-aspect-id="2"]')).not.toBeNull());
  await press(stand.page, aspectName(2));
  await settled(() => expect(buttonSaying(stand.page, words.preseason.register)?.disabled).toBe(false));
  await press(stand.page, words.preseason.register);
  await stand.says(words.preseason.registered);
  return stand;
};

const enterGame = async () => {
  await openLauncherPage(
    { [GAME_PATH]: <GameplayAccountSync>{null}</GameplayAccountSync> },
    { at: GAME_PATH, land: false },
  );
  await settled(() => expect(useAccountStore.getState().owner).toBe(REALMS_ID));
};

it("opens the account of a player who pre-registers, and asks for no second one when they enter the season", async () => {
  await register();
  await settled(() => expect(chain.devices).toHaveLength(1));
  expect(approveDevice().mock.calls[0]![0]).toMatchObject({
    chainId: CHAIN_ID,
    account: playerAccountOn(shard, REALMS_ID),
    action: "ADD",
    counter: 1,
  });
  await leaveLauncherPages();
  await enterGame();
  expect(BigInt(useAccountStore.getState().account!.address)).toBe(BigInt(playerAccountOn(shard, REALMS_ID)));
  expect(approveDevice()).toHaveBeenCalledOnce();
});

it("keeps the registration when the account could not be opened, says nothing of it, and asks again", async () => {
  approveDevice().mockRejectedValueOnce(new IdentityRequestError(503, "device_join_unavailable"));
  const { page } = await register();
  await settled(() => expect(approveDevice()).toHaveBeenCalledOnce());
  expect(chain.devices).toHaveLength(0);
  expect(page.textContent).toContain(words.preseason.registered);
  expect(page.textContent).not.toContain(failureLine("season"));
  await settled(() => expect(chain.devices).toHaveLength(1));
  expect(page.textContent).toContain(words.preseason.registered);
  expect(identityClient.chooseOrder).toHaveBeenCalledOnce();
});

it("opens the account at a later visit of a player whose registration was already kept", async () => {
  served.order = ordersOfAspect(2)[0]!.orderId;
  const { says } = await standBefore();
  await says(words.preseason.registered);
  await settled(() => expect(chain.devices).toHaveLength(1));
  expect(identityClient.chooseOrder).not.toHaveBeenCalled();
});

it("opens no account for a player who did not pre-register until they enter the season", async () => {
  const { page, says } = await standBefore();
  await says(words.preseason.count(0));
  await settled(() => expect(buttonSaying(page, words.preseason.register)).toBeDefined());
  expect(approveDevice()).not.toHaveBeenCalled();
  await leaveLauncherPages();
  await enterGame();
  expect(approveDevice()).toHaveBeenCalledOnce();
  expect(chain.devices).toHaveLength(1);
});
