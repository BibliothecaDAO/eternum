import { EKUBO_ROUTER, MAINNET_TOKENS } from "@realms-world/chain";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const ledger = vi.hoisted(() => ({ balances: new Map<bigint, bigint>(), failing: new Set<bigint>() }));
vi.mock("@/runtime/l2-rpc", async (actual) => {
  const provider = {
    callContract: async ({ contractAddress }: { contractAddress: string }) => {
      if (ledger.failing.has(BigInt(contractAddress))) throw new Error("rpc_429");
      return [String(ledger.balances.get(BigInt(contractAddress)) ?? 0n), "0"];
    },
    waitForTransaction: async () => ({ isReverted: () => false }),
  };
  const { MAINNET_TOKENS } = await import("@realms-world/chain");
  return {
    ...(await actual<typeof import("@/runtime/l2-rpc")>()),
    L2_LORDS: MAINNET_TOKENS.lords.address,
    l2Provider: () => provider,
  };
});
const quoting = vi.hoisted(() => vi.fn());
vi.mock("@realms-world/chain", async (actual) => ({
  ...(await actual<typeof import("@realms-world/chain")>()),
  ekuboExactIn: quoting,
}));
vi.mock("@/ui/modules/identity/passkey", async (actual) => ({
  ...(await actual<typeof import("@/ui/modules/identity/passkey")>()),
  signWithPasskey: async () => ["0x1"],
}));

import { identityClient } from "@/hooks/context/identity-session";
import { shortAddress } from "@/ui/design-system/kit/address";
import { settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import { signInWithWallet, WALLET } from "./wallet.test-support";
import { WalletSendWindow } from "./wallet-send-window";
import { openWindowInTestPage } from "./window.test-support";

const WEI = 10n ** 18n;
const { lords, eth, survivor, usdc } = MAINNET_TOKENS;
const FRIEND = "0x0213c67ed78bc280887234fe5ed5e77272465317978ae86c25a71531d9332a2d";

const holding = (balances: [string, bigint][]) => {
  ledger.balances = new Map(balances.map(([token, held]) => [BigInt(token), held]));
};

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;
let restoreReads: () => void;
const onClose = vi.fn();
const open = async () => {
  page = await openWindowInTestPage(<WalletSendWindow onClose={onClose} />);
};
const row = (key: string) => page.dialog()?.querySelector<HTMLElement>(`[data-wallet-holding="${key}"]`);
const pressRow = async (key: string) => {
  await settled(() => expect(row(key)).toBeTruthy());
  const target = row(key)!;
  await page.click(target);
};
const asked = () => vi.mocked(identityClient.buildDefaultWalletCall).mock.lastCall![0];

beforeEach(() => {
  restoreReads = signInWithWallet();
});

afterEach(async () => {
  await page.close();
  restoreReads();
  ledger.failing.clear();
  onClose.mockClear();
  vi.restoreAllMocks();
  localStorage.clear();
});

it("sends LORDS to another wallet once its fee is shown and the passkey signs", async () => {
  holding([[lords.address, 100n * WEI]]);
  await open();
  await settled(() => expect(page.title()).toBe(words.wallet.sendTitle("LORDS")));

  await page.type(words.wallet.sendTo, FRIEND);
  await page.type(words.wallet.sendAmount, "5");
  await page.press(words.wallet.review);
  expect(page.text()).toContain(words.wallet.sendLine("5", "LORDS", shortAddress(FRIEND)));
  expect(asked()).toEqual([
    {
      contractAddress: lords.address,
      entrypoint: "transfer",
      calldata: [`0x${BigInt(FRIEND).toString(16)}`, `0x${(5n * WEI).toString(16)}`, "0x0"],
    },
  ]);

  await settled(() => expect(page.button(words.wallet.confirmPasskey)?.disabled).toBe(false));
  expect(identityClient.executeDefaultWalletCall).not.toHaveBeenCalled();
  await page.press(words.wallet.confirmPasskey);
  await settled(() => expect(page.text()).toContain(words.wallet.sent));
  expect(identityClient.executeDefaultWalletCall).toHaveBeenCalledOnce();
});

it("refuses what is no address, the wallet's own address and more than it holds, and never reviews them", async () => {
  holding([[lords.address, 100n * WEI]]);
  await open();
  await settled(() => expect(page.field(words.wallet.sendTo)).toBeTruthy());

  await page.type(words.wallet.sendTo, "0xnot");
  expect(page.text()).toContain(words.wallet.notAnAddress);
  await page.type(words.wallet.sendTo, WALLET.address);
  expect(page.text()).toContain(words.wallet.ownAddress);
  await page.type(words.wallet.sendTo, FRIEND);
  await page.type(words.wallet.sendAmount, "100.5");
  expect(page.text()).toContain(words.wallet.notAnAmount);
  expect(page.button(words.wallet.review)!.disabled).toBe(true);

  await page.press(words.wallet.sendMax);
  expect(page.field(words.wallet.sendAmount)!.value).toBe("100");
  expect(page.button(words.wallet.review)!.disabled).toBe(false);
});

it("offers only held tokens to send, each with what the wallet holds, a speck shown as dust", async () => {
  holding([
    [lords.address, 12_345n * WEI],
    [eth.address, 500n],
    [usdc.address, 25_000_000n],
  ]);
  await open();
  await pressRow("lords");
  expect(row("lords")!.textContent).toBe("LORDS12,345");
  expect(row("eth")!.textContent).toBe("ETH<0.0001");
  expect(row("survivor")!.querySelector("button")).toBeNull();

  await pressRow("usdc");
  expect(page.title()).toBe(words.wallet.sendTitle("USDC"));
});

it("says a token could not be read instead of showing it empty, and reads it again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  holding([[usdc.address, 40_000_000n]]);
  ledger.failing.add(BigInt(lords.address));
  await open();
  await settled(() => expect(page.text()).toContain(words.wallet.walletUnread));

  ledger.failing.clear();
  holding([
    [lords.address, 7n * WEI],
    [usdc.address, 40_000_000n],
  ]);
  await page.press(words.wallet.tryAgain);
  await settled(() => expect(page.text()).not.toContain(words.wallet.walletUnread));
  await settled(() => expect(page.title()).toBe(words.wallet.sendTitle("LORDS")));
});

it("copies the wallet's address to receive tokens", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  holding([[lords.address, WEI]]);
  await open();
  await pressRow("lords");
  await page.press(words.wallet.copyAddress);
  vi.unstubAllGlobals();
  expect(writeText).toHaveBeenCalledWith(WALLET.address);
});

it("converts every other token whole into USDC in one send, leaving out one with no sponsored route", async () => {
  holding([
    [lords.address, 5n * WEI],
    [eth.address, 12n * 10n ** 15n],
    [survivor.address, 400n * WEI],
    [usdc.address, 25_000_000n],
  ]);
  quoting.mockImplementation(async ({ input, amountIn }: { input: string; amountIn: bigint }) => ({
    amountOut: input === eth.address ? 20_000_000n : 16_000_000n,
    routes: [
      {
        pools: [
          {
            token0: usdc.address,
            token1: input,
            fee: 1n,
            tickSpacing: 200n,
            extension: input === survivor.address ? "0x1234" : "0x0",
          },
        ],
        amountIn,
      },
    ],
  }));
  await open();
  await pressRow("lords");
  await page.press(words.wallet.convert);
  await settled(() => expect(row("survivor")!.textContent).toContain(words.wallet.convertNoRoute));
  expect(row("usdc")).toBeFalsy();
  await settled(() => expect(page.button(words.wallet.convertTo("USDC"))!.disabled).toBe(false));
  await page.press(words.wallet.convertTo("USDC"));

  expect(page.text()).toContain(words.wallet.convertLine("36", "USDC"));
  expect(asked().map(({ contractAddress, entrypoint }) => [contractAddress, entrypoint])).toEqual(
    [lords.address, eth.address].flatMap((token) => [
      [token, "transfer"],
      [EKUBO_ROUTER, "multi_multihop_swap"],
      [EKUBO_ROUTER, "clear_minimum"],
      [EKUBO_ROUTER, "clear"],
    ]),
  );
});
