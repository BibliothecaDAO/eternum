import { StrictMode } from "react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { installWallet } from "@/ui/modules/identity/test-wallet.test-support";
import { PasskeyWindow } from "./passkey-window";
import { failureSentence } from "@/ui/modules/identity/identity-failures";
import { words } from "@/ui/design-system/kit/words";
import { IdentityRequestError } from "@realms-world/identity";

const LINKED = "0x04a1000000000000000000000000000000000000000000000000000000003e9f";
const CALLS = [{ contractAddress: "0x10e5", entrypoint: "mint", calldata: [LINKED, "1000", "0"] }];

const openSend = async () => {
  const landed = vi.fn();
  const { page: container } = await openLauncherPage(
    {
      "/shop": (
        <StrictMode>
          <PasskeyWindow
            title={words.fragmentsPage.walletPay.pick}
            body={[]}
            calls={CALLS}
            onLanded={landed}
            onClose={() => {}}
          />
        </StrictMode>
      ),
    },
    { at: "/shop" },
  );
  return { container, landed };
};

const buttonsOf = (container: HTMLElement) =>
  [...container.querySelectorAll("button")]
    .filter((button) => button.getAttribute("aria-label") !== words.close)
    .map((button) => button.textContent);
beforeAll(giveTestPageAnInterfaceSurface);
beforeEach(() => {
  vi.spyOn(identityClient, "getSession").mockImplementation(async () => useIdentitySessionStore.getState().session);
  useIdentitySessionStore.setState({ status: "anonymous", session: null, error: null });
});

afterEach(async () => {
  await leaveLauncherPages();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("sends from this browser's own Realms wallet with its passkey, though no one is signed in", async () => {
  const wallet = { address: LINKED, credentialId: "c", publicKeyX: "0x1", origin: "https://realms.test", rpId: "r" };
  localStorage.setItem("realms.default-wallet", JSON.stringify(wallet));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const build = vi.spyOn(identityClient, "buildDefaultWalletCall").mockRejectedValue(new Error("offline"));
  await openSend();
  const asked = [{ ...CALLS[0], calldata: [LINKED.replace("0x0", "0x"), "0x3e8", "0x0"] }];
  await settled(() => expect(build).toHaveBeenCalledWith(asked));
});

/** The account's Realms wallet as the paying wallet, signed in: its passkey signs, and its fee is paid in LORDS. */
const withRealmsWallet = async () => {
  const { useIdentitySessionStore, identityClient } = await import("@/hooks/context/identity-session");
  const realmsWallet = {
    address: LINKED,
    credentialId: "c",
    publicKeyX: "0x1",
    origin: "https://realms.test",
    rpId: "realms.test",
  };
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(realmsWallet);
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId: "0x9", name: "Ysolde", email: "you@mail.test", address: LINKED },
    },
  });
  return {
    realmsWallet,
    signOut: () => useIdentitySessionStore.setState({ status: "anonymous", session: null }),
  };
};
const LORDS = 10n ** 18n;
const SHORT_OF_LORDS = new IdentityRequestError(502, "PAYMASTER_REFUSED");
/** A prepared send paying its own fee: about 7.88 LORDS, at most `max`. */
const preparedPaying = (max: bigint, id = "first") => ({
  execution: { primaryType: "OutsideExecution", id } as never,
  fee: { estimated: 7_880_650_978_512_778_123n, max },
});

it("shows the Realms wallet's fee in LORDS before its passkey confirms, and opens no wallet", async () => {
  const send = await import("@/ui/modules/identity/wallet-send");
  const prepared = preparedPaying(9_120_000_000_000_000_000n);
  const prepare = vi.spyOn(send, "prepareDefaultWalletSend").mockResolvedValue(prepared);
  const sendFromDefault = vi.spyOn(send, "sendFromDefaultWallet").mockResolvedValue({ kind: "landed" });
  const { realmsWallet, signOut } = await withRealmsWallet();
  const braavos = installWallet("braavos", { account: LINKED });
  try {
    const { container, landed } = await openSend();
    await settled(() => expect(buttonsOf(container)).toEqual([words.wallet.confirmPasskey]));
    expect(container.textContent).toContain(words.wallet.networkFee("7.89", "9.12"));
    expect(prepare).toHaveBeenCalledWith(LINKED, CALLS, expect.anything(), 0n);
    await press(container, words.wallet.confirmPasskey);
    await settled(() => expect(landed).toHaveBeenCalledOnce());
    expect(sendFromDefault).toHaveBeenCalledWith(
      realmsWallet,
      prepared.execution,
      expect.anything(),
      expect.any(Function),
      expect.any(AbortSignal),
    );
    expect(braavos.connections()).toEqual([]);
  } finally {
    signOut();
    vi.restoreAllMocks();
  }
});

it("says a sponsored send's network fee is paid by Realms before its passkey confirms", async () => {
  const send = await import("@/ui/modules/identity/wallet-send");
  vi.spyOn(send, "prepareDefaultWalletSend").mockResolvedValue({
    execution: { primaryType: "OutsideExecution", id: "sponsored" } as never,
    fee: null,
  });
  const sendFromDefault = vi.spyOn(send, "sendFromDefaultWallet").mockResolvedValue({ kind: "landed" });
  const { signOut } = await withRealmsWallet();
  try {
    const { container, landed } = await openSend();
    await settled(() => expect(buttonsOf(container)).toEqual([words.wallet.confirmPasskey]));
    expect(container.textContent).toContain(words.wallet.feeSponsored);
    await press(container, words.wallet.confirmPasskey);
    await settled(() => expect(landed).toHaveBeenCalledOnce());
    expect(sendFromDefault).toHaveBeenCalledOnce();
  } finally {
    signOut();
    vi.restoreAllMocks();
  }
});

it("signs nothing whose fee rose past the one shown: a stale send is priced again and its new fee shown first", async () => {
  const send = await import("@/ui/modules/identity/wallet-send");
  const shown = preparedPaying(9n * LORDS, "shown");
  const higher = preparedPaying(10n * LORDS, "higher");
  const now = Date.now();
  // Priced at 9 LORDS now; past the minute a prepared send keeps, the network asks 10.
  vi.spyOn(send, "prepareDefaultWalletSend").mockImplementation(async () =>
    Date.now() > now + 60_000 ? higher : shown,
  );
  const sendFromDefault = vi.spyOn(send, "sendFromDefaultWallet").mockResolvedValue({ kind: "landed" });
  const { signOut } = await withRealmsWallet();
  try {
    const { container, landed } = await openSend();
    await settled(() => expect(container.textContent).toContain(words.wallet.networkFee("7.89", "9.00")));
    // The player comes back two minutes later: the prepared send is stale, and the network fee went up meanwhile.
    vi.spyOn(Date, "now").mockReturnValue(now + 120_000);
    await press(container, words.wallet.confirmPasskey);
    await settled(() => expect(container.textContent).toContain(words.wallet.feeRose));
    expect(container.textContent).toContain(words.wallet.networkFee("7.89", "10.00"));
    expect(sendFromDefault).not.toHaveBeenCalled();
    // Confirmed again, the fee now shown: it sends the execution priced at that fee.
    await press(container, words.wallet.confirmPasskey);
    await settled(() => expect(landed).toHaveBeenCalledOnce());
    expect(sendFromDefault).toHaveBeenCalledWith(
      expect.anything(),
      higher.execution,
      expect.anything(),
      expect.any(Function),
      expect.any(AbortSignal),
    );
  } finally {
    signOut();
    vi.restoreAllMocks();
  }
});

it("shows why a send could not be prepared (too little LORDS for its fee), and prices it again on Try again", async () => {
  const send = await import("@/ui/modules/identity/wallet-send");
  // Refused while the wallet is short of LORDS for the fee; priced once the player has added some.
  let short = true;
  vi.spyOn(send, "prepareDefaultWalletSend").mockImplementation(async () => {
    if (short) throw SHORT_OF_LORDS;
    return preparedPaying(9n * LORDS);
  });
  const sendFromDefault = vi.spyOn(send, "sendFromDefaultWallet");
  const { signOut } = await withRealmsWallet();
  try {
    const { container } = await openSend();
    await settled(() => expect(buttonsOf(container)).toEqual([words.wallet.tryAgain]));
    expect(container.textContent).toContain(failureSentence("send", SHORT_OF_LORDS));
    short = false;
    await press(container, words.wallet.tryAgain);
    await settled(() => expect(buttonsOf(container)).toEqual([words.wallet.confirmPasskey]));
    expect(container.textContent).toContain(words.wallet.networkFee("7.89", "9.00"));
    expect(sendFromDefault).not.toHaveBeenCalled();
  } finally {
    signOut();
    vi.restoreAllMocks();
  }
});

it("says how much LORDS to leave for the fee where the amount is fixed (an entry), and prices it again on Try again", async () => {
  const send = await import("@/ui/modules/identity/wallet-send");
  const fee = { estimated: 11n * LORDS, max: 35n * LORDS };
  let held = 100n * LORDS;
  vi.spyOn(send, "prepareDefaultWalletSend").mockImplementation(async () => {
    if (held < 105n * LORDS) throw new send.FeeRoomShortError(fee);
    return preparedPaying(fee.max);
  });
  const { signOut } = await withRealmsWallet();
  try {
    const { container } = await openSend();
    await settled(() => expect(buttonsOf(container)).toEqual([words.wallet.tryAgain]));
    expect(container.textContent).toContain(words.wallet.leaveForFee("35.00"));
    held = 120n * LORDS;
    await press(container, words.wallet.tryAgain);
    await settled(() => expect(buttonsOf(container)).toEqual([words.wallet.confirmPasskey]));
  } finally {
    signOut();
    vi.restoreAllMocks();
  }
});

it("on re-entry with a send still uncertain, sends nothing new, and ends it once the chain says it landed", async () => {
  const { useIdentitySessionStore, identityClient } = await import("@/hooks/context/identity-session");
  const send = await import("@/ui/modules/identity/wallet-send");
  const uncertain = await import("@/ui/modules/identity/uncertain-sends");
  const realmsWallet = {
    address: LINKED,
    credentialId: "c",
    publicKeyX: "0x1",
    origin: "https://realms.test",
    rpId: "realms.test",
  };
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(realmsWallet);
  const prepare = vi.spyOn(send, "prepareDefaultWalletSend");
  const execute = vi.spyOn(identityClient, "executeDefaultWalletCall");
  const standing = vi.spyOn(uncertain, "standingOf").mockResolvedValue({ kind: "pending" });
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId: "0x9", name: "Ysolde", email: "you@mail.test", address: LINKED },
    },
  });
  // The same send as this one was handed to the paymaster before the page closed; its answer was lost.
  uncertain.rememberUncertain({
    via: "passkey",
    owner: LINKED,
    execution: { message: { Nonce: "0x77", "Execute Before": 2_000 } } as never,
    ownerSignature: ["0x4"],
    hash: null,
    at: Date.now(),
  });
  try {
    const { container, landed } = await openSend();
    await settled(() => expect(container.textContent).toContain(words.wallet.onItsWay));
    expect(buttonsOf(container)).toEqual([words.wallet.checkAgain, words.value.sendAgain]);
    expect(prepare).not.toHaveBeenCalled();
    standing.mockResolvedValue({ kind: "landed" });
    await press(container, words.wallet.checkAgain);
    await settled(() => expect(uncertain.uncertainSendOf(LINKED)).toBeUndefined());
    expect(execute).not.toHaveBeenCalled();
    expect(landed).not.toHaveBeenCalled();
  } finally {
    useIdentitySessionStore.setState({ status: "anonymous", session: null });
    vi.restoreAllMocks();
  }
});

it("on re-entry with a passkey still asked when its panel closed, offers only Check again: nothing signed to send again", async () => {
  const send = await import("@/ui/modules/identity/wallet-send");
  const uncertain = await import("@/ui/modules/identity/uncertain-sends");
  const { signOut } = await withRealmsWallet();
  const prepare = vi.spyOn(send, "prepareDefaultWalletSend");
  vi.spyOn(uncertain, "standingOf").mockResolvedValue({ kind: "pending" });
  uncertain.rememberUncertain({
    via: "passkey",
    owner: LINKED,
    execution: { message: { Nonce: "0x77", "Execute Before": 2_000 } } as never,
    ownerSignature: null,
    hash: null,
    at: Date.now(),
  });
  try {
    const { container, landed } = await openSend();
    await settled(() => expect(container.textContent).toContain(words.wallet.onItsWay));
    expect(buttonsOf(container)).toEqual([words.wallet.checkAgain]);
    expect(prepare).not.toHaveBeenCalled();
    expect(landed).not.toHaveBeenCalled();
  } finally {
    signOut();
    vi.restoreAllMocks();
  }
});
