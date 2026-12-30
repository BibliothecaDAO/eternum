import { message } from "@bibliothecadao/types";
import { IdentityRequestError } from "@realms-world/identity";
import { act, useState } from "react";
import { Account, RpcError, hash, num } from "starknet";
import { createRoot } from "react-dom/client";
import { BrowserRouter, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { stateSettles } from "@/testing/settles";

const { identity, joinRealmsAccount, approveDeviceChange, provider, testShard } = vi.hoisted(() => ({
  testShard: (chainId: string) => ({
    chainId,
    rpcUrl: "https://rpc.test",
    accountClassHash: "0x3",
    guardianPublicKey: "0x9",
    contracts: { games: "0x6a3e5" },
    l2GasBound: "0x47868c00",
  }),
  identity: { session: { user: { realmsId: "0xabc" } } as { user: { realmsId: string } } | null },
  joinRealmsAccount: vi.fn(),
  approveDeviceChange: vi.fn(),
  provider: {
    getClassHashAt: vi.fn(async () => "0x3"),
    callContract: vi.fn(async () => ["0x1"]),
    getEvents: vi.fn(async () => ({ events: [] as { keys: string[] }[] })),
    waitForTransaction: vi.fn(async () => ({})),
  },
}));
vi.mock("@bibliothecadao/eternum", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@bibliothecadao/eternum")>();
  joinRealmsAccount.mockImplementation(actual.joinRealmsAccount);
  return { ...actual, getOrCreateDeviceKey: () => ({ privateKey: "0x1", publicKey: "0x2" }), joinRealmsAccount };
});
vi.mock("@bibliothecadao/eternum/game-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/eternum/game-client")>()),
  configureGameplayAccountSubmits: (account: unknown) => account,
}));
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  identityClient: { approveDeviceChange },
  useIdentitySession: () =>
    identity.session
      ? { status: "signed-in", session: identity.session, error: null, retry: vi.fn() }
      : { status: "anonymous", session: null, error: null, retry: vi.fn() },
}));
vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: vi.fn(async (chainId: string) => testShard(chainId)),
  openDirectoryShard: async () => testShard("0xa1"),
}));
vi.mock("@/utils/shard-rpc-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/shard-rpc-provider")>()),
  getShardRpcProvider: () => provider,
}));

import { useAccountStore } from "@/hooks/store/use-account-store";
import { requireOpenShard } from "@/runtime/world/shards";

import { isExplicitSpectateSession, resolveSpectateIntent } from "@/utils/spectator-session";

import { accountFailureLine, GameplayAccountSync } from "./gameplay-account-sync";
import { GateHold } from "@/launcher/gate/gate-hold";
import { buttonSaying, dialogIn, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { doorwayView } from "@/ui/features/game-entry/doorway/doorway-view";
import { LAB_GUARDIAN } from "@/shell/lab/app-lab-fixtures";
import { words } from "@/ui/design-system/kit/words";

beforeEach(async () => {
  const account = await import("../../../../../packages/core/src/account/realms-account");
  joinRealmsAccount.mockImplementation(account.joinRealmsAccount);
  // A device change is numbered by the account's gameplay queue, which reads the nonce and sees inclusion through the
  // account itself.
  vi.spyOn(Account.prototype, "getNonce").mockResolvedValue("0x7");
  vi.spyOn(Account.prototype, "getTransactionStatus").mockResolvedValue({ finality_status: "PRE_CONFIRMED" } as never);
});

async function openAt(path: string, stands: () => void = () => undefined) {
  window.history.pushState({}, "", path);
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <BrowserRouter>
        <GameplayAccountSync>{null}</GameplayAccountSync>
      </BrowserRouter>,
    ),
  );
  await stateSettles(stands);
  await act(async () => root.unmount());
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(requireOpenShard).mockClear();
  provider.callContract.mockReset().mockResolvedValue(["0x1"]);
  provider.getEvents.mockReset().mockResolvedValue({ events: [] });
  joinRealmsAccount.mockClear();
  approveDeviceChange.mockReset();
  provider.getClassHashAt.mockReset().mockResolvedValue("0x3");
  identity.session = { user: { realmsId: "0xabc" } };
  window.history.pushState({}, "", "/");
});

it("joins no account for a game the player only spectates, or on the landing", async () => {
  await openAt("/g/0xa1/1?spectate=true");
  await openAt("/");
  expect([vi.mocked(requireOpenShard), joinRealmsAccount].map((read) => read.mock.calls.length)).toEqual([0, 0]);
});

it("joins the game's shard when the player enters it to play", async () => {
  await openAt("/g/0xa1/1", () => expect(useAccountStore.getState().account).not.toBeNull());
  expect(joinRealmsAccount).toHaveBeenCalledOnce();
  expect(joinRealmsAccount.mock.calls[0][0]).toMatchObject({ shard: { chainId: "0xa1" }, realmsId: "0xabc" });
});

it("clears the gameplay signer when the identity session is absent", async () => {
  await openAt("/g/0xa1/1", () => expect(useAccountStore.getState().account).not.toBeNull());
  identity.session = null;
  await openAt("/");
  expect(useAccountStore.getState()).toMatchObject({ account: null, owner: null });
});

it.each([
  ["device_revoked", words.profile.deviceRemovedLine],
  ["account_not_secured", message("notice.signIn")],
  ["not_your_account", message("notice.accountMismatch")],
  ["device_limit", words.doorway.deviceLimit],
])("shows the recovery for guardian refusal %s", async (code, expected) => {
  provider.getClassHashAt.mockRejectedValueOnce({ code: 20 });
  approveDeviceChange.mockRejectedValueOnce(new IdentityRequestError(403, code));
  await openAt("/g/0xa1/1", () => expect(useAccountStore.getState().provisioningError).toBe(code));
  expect(accountFailureLine(code)).toBe(expected);
});

it("keeps asking by itself while the service is down, with no failure shown, until the player is in", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const root = createRoot(document.createElement("div"));
  try {
    vi.spyOn(console, "error").mockImplementation(() => {});
    joinRealmsAccount
      .mockRejectedValueOnce(new IdentityRequestError(503, "device_join_unavailable"))
      .mockRejectedValueOnce(new IdentityRequestError(503, "value_service_unavailable"))
      .mockResolvedValueOnce({ address: "0x1", signer: { signTransaction: vi.fn() } });
    window.history.pushState({}, "", "/g/0xa1/1");
    await act(async () =>
      root.render(
        <BrowserRouter>
          <GameplayAccountSync>{null}</GameplayAccountSync>
        </BrowserRouter>,
      ),
    );
    const after = async (ms: number) => {
      await act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
      const { account, provisioningError } = useAccountStore.getState();
      return { asked: joinRealmsAccount.mock.calls.length, playing: account !== null, provisioningError };
    };
    expect(await after(1_999)).toEqual({ asked: 1, playing: false, provisioningError: null });
    expect(await after(1)).toEqual({ asked: 2, playing: false, provisioningError: null });
    expect(await after(4_999)).toEqual({ asked: 2, playing: false, provisioningError: null });
    expect(await after(1)).toEqual({ asked: 3, playing: true, provisioningError: null });
  } finally {
    await act(async () => root.unmount());
    vi.useRealTimers();
  }
});

it("joins the account the moment a spectator presses Play, though the spectated map latched the intent", async () => {
  window.history.pushState({}, "", "/g/0xa1/1/map?spectate=true");
  const navigation: { to: ((path: string) => void) | null } = { to: null };
  const Navigator = () => {
    navigation.to = useNavigate();
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <BrowserRouter>
        <GameplayAccountSync>
          <Navigator />
        </GameplayAccountSync>
      </BrowserRouter>,
    ),
  );
  // The spectated map's boot latches the intent, as it does in the game.
  resolveSpectateIntent(window.location);
  expect([vi.mocked(requireOpenShard), joinRealmsAccount].map((read) => read.mock.calls.length)).toEqual([0, 0]);

  // The identity chip's Play leads to the doorway's play entry, in-app: no reload clears the latch.
  await act(async () => navigation.to!("/g/0xa1/1"));
  await stateSettles(() => expect(joinRealmsAccount).toHaveBeenCalledOnce());
  expect(isExplicitSpectateSession()).toBe(false);
  expect(joinRealmsAccount.mock.calls[0][0]).toMatchObject({ shard: { chainId: "0xa1" }, realmsId: "0xabc" });
  await act(async () => root.unmount());
});

it.each(["entry", "boot"] as const)(
  "leads a player on 8 devices from the %s doorway to their devices, and into the game once they removed one",
  async (source) => {
    window.history.pushState({}, "", "/g/0xa1/1");
    provider.callContract.mockImplementation(async () => ["0x0"]);
    provider.getEvents.mockResolvedValue({
      events: Array.from({ length: 8 }, (_, i) => ({
        keys: [num.toHex(hash.starknetKeccak("DeviceAdded")), num.toHex(i + 100)],
      })),
    });
    const removals: string[] = [];
    approveDeviceChange.mockImplementation(async ({ action, deviceKey }: { action: string; deviceKey: string }) => {
      if (action === "REVOKE") {
        removals.push(deviceKey);
        provider.getEvents.mockResolvedValue({ events: [] });
      }
      return ["0x5", "0x6"];
    });
    vi.stubGlobal("fetch", async () => Response.json(LAB_GUARDIAN));
    const execute = vi
      .spyOn(Account.prototype, "execute")
      .mockRejectedValueOnce(
        new RpcError({ code: -32010, message: "Transaction refused" } as never, "starknet_addInvokeTransaction", {}),
      )
      .mockResolvedValue({ transaction_hash: "0x8" });
    const Recovery = ({ retry }: { retry: () => void }) => {
      const { account, provisioningError: accountError } = useAccountStore();
      if (account) return <p>Joined game</p>;
      const view =
        source === "entry"
          ? doorwayView({ source, phase: "account", audience: "player", signedIn: true, accountError })
          : doorwayView({ source, phase: "reconnect_required", audience: "player", accountError });
      return <GateHold view={view} opensAt={null} retry={retry} signIn={() => {}} results={null} />;
    };
    const Entry = () => {
      const [attempt, retry] = useState(0);
      return (
        <GameplayAccountSync key={attempt}>
          <Recovery retry={() => retry(attempt + 1)} />
        </GameplayAccountSync>
      );
    };
    try {
      const { page } = await openLauncherPage({ "/g/0xa1/1": <Entry /> }, { at: "/g/0xa1/1", land: false });
      expect(dialogIn(page)!.textContent).toContain(words.doorway.deviceLimit);
      expect(page.textContent).not.toContain("Transaction refused");
      expect(execute).toHaveBeenCalledOnce();
      expect(buttonSaying(page, words.tryAgain)).toBeUndefined();
      await press(dialogIn(page)!, words.doorway.removeDevice);
      const last = num.toHex(107);
      await settled(() => expect(page.textContent).toContain(words.profile.device(last.slice(2))));
      expect(removals).toEqual([]);
      await press(dialogIn(page)!, words.profile.remove);
      expect(removals).toEqual([]);
      await press(dialogIn(page)!, words.profile.remove);
      await settled(() => expect(page.textContent).toContain("Joined game"));
      expect(removals).toEqual([num.toHex(100)]);
      expect(execute).toHaveBeenCalledTimes(2);
      expect(dialogIn(page)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      await leaveLauncherPages();
    }
  },
);
