import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const identity = vi.hoisted(() => ({
  read: vi.fn(),
  status: "signed-in" as "loading" | "anonymous" | "signed-in",
  realmsId: "0xa",
}));
vi.mock("./identity-session", () => {
  const sessionOf = () => (identity.status === "signed-in" ? { user: { realmsId: identity.realmsId } } : null);
  return {
    identityClient: { readDefaultWallet: identity.read },
    useIdentitySessionStore: {
      getState: () => ({ status: identity.status, session: sessionOf() }),
    },
    useIdentitySession: () =>
      identity.status === "signed-in"
        ? { status: "signed-in", session: { user: { realmsId: identity.realmsId } }, error: null, retry: () => {} }
        : identity.status === "anonymous"
          ? { status: "anonymous", session: null, error: null, retry: () => {} }
          : { status: "loading", error: null, retry: () => {} },
  };
});

import { noteDefaultWallet, useDefaultWallet } from "./default-wallet";

const WALLET = {
  address: "0x123",
  credentialId: "c",
  publicKeyX: "0x1",
  origin: "https://realms.test",
  rpId: "realms.test",
};

let seen: ReturnType<typeof useDefaultWallet>;
const Probe = () => {
  seen = useDefaultWallet();
  return null;
};
let root: ReturnType<typeof createRoot> | undefined;
const mount = async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  root = createRoot(document.createElement("div"));
  await act(async () => root!.render(<Probe />));
};
const unmount = async () => {
  await act(async () => root?.unmount());
  root = undefined;
};
afterEach(async () => {
  await unmount();
  identity.status = "signed-in";
  identity.read.mockReset();
});

it("keeps wallet unknown while identity is loading instead of reporting no wallet", async () => {
  identity.status = "loading";
  await mount();
  expect(seen).toMatchObject({ wallet: undefined, failed: false });
  expect(identity.read).not.toHaveBeenCalled();

  await unmount();
  identity.status = "anonymous";
  await mount();
  expect(seen).toMatchObject({ wallet: null, failed: false });
});

it("reads again by itself a while after a failure, so the wallet arrives without a reload", async () => {
  vi.useFakeTimers();
  identity.realmsId = "0xd";
  identity.read.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(WALLET);
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  await mount();
  expect(seen.failed).toBe(true);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(30_000);
  });
  expect(identity.read).toHaveBeenCalledTimes(2);
  expect(seen).toMatchObject({ wallet: WALLET, failed: false });
  logged.mockRestore();
  vi.useRealTimers();
});

it("tries again the read of the account signed in when the retry comes, not the one that failed first", async () => {
  vi.useFakeTimers();
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  identity.realmsId = "0xe";
  identity.read.mockRejectedValueOnce(new Error("timeout"));
  await mount();
  await unmount();
  identity.realmsId = "0xf";
  identity.read.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(WALLET);
  await mount();
  expect(seen.failed).toBe(true);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(30_000);
  });
  expect(seen).toMatchObject({ wallet: WALLET, failed: false });
  logged.mockRestore();
  vi.useRealTimers();
});

it("keeps a failed read unknown, never none, and reads again when a surface mounts", async () => {
  identity.realmsId = "0xa";
  identity.read.mockRejectedValueOnce(new Error("offline"));
  await mount();
  expect(seen.wallet).toBeUndefined();
  expect(seen.failed).toBe(true);
  await unmount();
  identity.read.mockResolvedValue(WALLET);
  await mount();
  await act(async () => {});
  expect(identity.read).toHaveBeenCalledTimes(2);
  expect(seen).toMatchObject({ wallet: WALLET, failed: false });
});

it("reads again on retry after a failure", async () => {
  identity.realmsId = "0xb";
  identity.read.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(null);
  await mount();
  expect(seen.failed).toBe(true);
  await act(async () => seen.retry());
  expect(seen).toMatchObject({ wallet: null, failed: false });
});

it("never lets an older empty read replace the wallet just made", async () => {
  identity.realmsId = "0xc";
  let finish!: (value: null) => void;
  identity.read.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  await mount();
  await act(async () => noteDefaultWallet("0xc", WALLET));
  expect(seen.wallet).toEqual(WALLET);
  await act(async () => finish(null));
  expect(seen.wallet).toEqual(WALLET);
});
