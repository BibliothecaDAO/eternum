import { EKUBO_ROUTER, MAINNET_TOKENS } from "@realms-world/chain";
import { WALLET_GAS_TOKEN } from "@realms-world/identity/wallet";
import { act, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const ledger = vi.hoisted(() => ({ balances: new Map<bigint, bigint>(), failing: new Set<bigint>() }));
const chain = vi.hoisted(() => ({
  callContract: async ({ contractAddress }: { contractAddress: string }) => {
    if (ledger.failing.has(BigInt(contractAddress))) throw new Error("rpc_429");
    return [String(ledger.balances.get(BigInt(contractAddress)) ?? 0n), "0"];
  },
  waitForTransaction: async () => ({ isReverted: () => false }),
}));
vi.mock("@/runtime/l2-rpc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/l2-rpc")>()),
  l2Provider: () => chain,
}));
const quoting = vi.hoisted(() => vi.fn());
vi.mock("@realms-world/chain", async (actual) => ({
  ...(await actual<typeof import("@realms-world/chain")>()),
  ekuboExactIn: quoting,
}));
import { WALLET_TOKENS } from "@/shell/value/token-balance";
import { WAYS } from "@/testing/place-ways";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { openLauncherPage, settled } from "@/testing/launcher-page";
import { button } from "@/three/ui/ui-kit";
import { REALMS_WALLET_ADDRESS, signInTestPlayer } from "@/testing/realms-wallet";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { walletScreensStep } from "../../../scripts/client-playtest/player-screens.mjs";
import { openTheHoldings, windowLines } from "../../../scripts/client-playtest/wallet-holdings.mjs";
import { fillTheSend } from "../../../scripts/client-playtest/wallet-send.mjs";
import { placeUnderHead } from "../place-frame";
import { usePlaceView } from "../use-place-view";
import { WalletSendWindow } from "./wallet-send-window";

const WEI = 10n ** 18n;
const { eth, survivor, usdc } = MAINNET_TOKENS;
const lords = WALLET_TOKENS.find(({ key }) => key === "lords")!;
const FRIEND = "0x0213c67ed78bc280887234fe5ed5e77272465317978ae86c25a71531d9332a2d";

const holding = (balances: [string, bigint][]) => {
  ledger.balances = new Map(balances.map(([token, held]) => [BigInt(token), held]));
};

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;
let player: ReturnType<typeof signInTestPlayer>;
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
const asked = () => player.identity.build.mock.lastCall![0];

beforeEach(() => {
  player = signInTestPlayer();
});

afterEach(async () => {
  await page.close();
  player.leave();
  ledger.failing.clear();
  onClose.mockClear();
});

it("sends LORDS to another wallet once its fee is shown and the passkey signs", async () => {
  holding([
    [lords.address, 100n * WEI],
    [WALLET_GAS_TOKEN, 100n * WEI],
  ]);
  await open();
  await settled(() => expect(page.title()).toBe(words.wallet.sendTitle("LORDS")));

  await page.type(words.wallet.sendTo, FRIEND);
  await page.type(words.wallet.sendAmount, "5");
  await page.press(words.wallet.review);
  expect(page.text()).toContain(words.wallet.sendLine("5", "LORDS"));
  expect(page.text()).toContain(FRIEND);
  expect(document.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  expect(asked()).toEqual([
    {
      contractAddress: lords.address,
      entrypoint: "transfer",
      calldata: [`0x${BigInt(FRIEND).toString(16)}`, `0x${(5n * WEI).toString(16)}`, "0x0"],
    },
  ]);

  await settled(() => expect(page.button(words.wallet.confirmPasskey)?.disabled).toBe(false));
  expect(player.identity.execute).not.toHaveBeenCalled();
  await page.press(words.wallet.confirmPasskey);
  await settled(() => expect(page.text()).toContain(words.wallet.sent));
  expect(player.identity.execute).toHaveBeenCalledOnce();
});

it("refuses what is no address, the wallet's own address and more than it holds, and never reviews them", async () => {
  holding([[lords.address, 100n * WEI]]);
  await open();
  await settled(() => expect(page.field(words.wallet.sendTo)).toBeTruthy());

  await page.type(words.wallet.sendTo, "0xnot");
  expect(page.text()).toContain(words.wallet.notAnAddress);
  await page.type(words.wallet.sendTo, REALMS_WALLET_ADDRESS);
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

it("keeps the token an amount was typed for when LORDS are read late, in the form and in what is signed", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  holding([
    [lords.address, 100n * WEI],
    [usdc.address, 40_000_000n],
  ]);
  ledger.failing.add(BigInt(lords.address));
  await open();
  await settled(() => expect(page.title()).toBe(words.wallet.sendTitle("USDC")));
  await settled(() => expect(page.text()).toContain(words.wallet.walletUnread));
  await page.type(words.wallet.sendTo, FRIEND);
  await page.type(words.wallet.sendAmount, "20");
  ledger.failing.clear();
  await page.press(words.tryAgain);
  await settled(() => expect(page.text()).not.toContain(words.wallet.walletUnread));
  expect(page.title()).toBe(words.wallet.sendTitle("USDC"));
  await page.press(words.wallet.review);
  expect(page.text()).toContain(words.wallet.sendLine("20", "USDC"));
  expect(asked()).toMatchObject([{ contractAddress: usdc.address, calldata: [expect.anything(), "0x1312d00", "0x0"] }]);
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
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  holding([[lords.address, WEI]]);
  await open();
  await pressRow("lords");
  await page.press(words.wallet.copyAddress);
  Reflect.deleteProperty(navigator, "clipboard");
  expect(writeText).toHaveBeenCalledWith(REALMS_WALLET_ADDRESS);
});

it("converts every other token whole into USDC in one send, leaving out one with no sponsored route", async () => {
  holding([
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
  await pressRow("eth");
  await page.press(words.wallet.convert);
  await settled(() => expect(row("survivor")!.textContent).toContain(words.wallet.convertNoRoute));
  expect(row("usdc")).toBeFalsy();
  await settled(() => expect(page.button(words.wallet.convertTo("USDC"))!.disabled).toBe(false));
  await page.press(words.wallet.convertTo("USDC"));

  expect(page.text()).toContain(words.wallet.convertLine("20", "USDC"));
  expect(asked().map(({ contractAddress, entrypoint }) => [contractAddress, entrypoint])).toEqual([
    [eth.address, "transfer"],
    [EKUBO_ROUTER, "multi_multihop_swap"],
    [EKUBO_ROUTER, "clear_minimum"],
    [EKUBO_ROUTER, "clear"],
  ]);
});

const HallWithSend = () => {
  const [isSending, setSending] = useState(false);
  usePlaceView((screen) =>
    placeUnderHead(
      {
        ways: WAYS,
        purse: { lords: 100n * 10n ** 18n, fragments: null },
        body: () => [button(words.hall.sendLords, () => setSending(true))],
      },
      screen,
    ),
  );
  return isSending ? <WalletSendWindow onClose={() => setSending(false)} /> : null;
};

const pageBrowser = {
  read: (expression: string) => {
    let answer = "";
    act(() => void (answer = window.eval(expression)));
    return JSON.parse(answer);
  },
  run: ([command, selector, value]: string[]) => {
    if (command !== "fill") return;
    const field = document.querySelector<HTMLInputElement>(selector!)!;
    act(() => {
      field.value = value!;
      field.setSelectionRange(value!.length, value!.length);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
  },
};
const untilRead = async (read: () => unknown) => {
  let answer: unknown;
  await settled(() => expect((answer = read())).toBeTruthy());
  return answer;
};
const openTheHall = async () => {
  standGameInterfaceInTestPage();
  const hall = await openLauncherPage({ "*": <HallWithSend /> }, { at: "/profile#wallet", land: false });
  page = { ...page, close: hall.leave };
};

it(
  "plays the playtest's wallet screens: its own address refused, the LORDS on top and the fee",
  { timeout: 20_000 },
  async () => {
    holding([
      [lords.address, 100n * WEI],
      [WALLET_GAS_TOKEN, 100n * WEI],
    ]);
    await openTheHall();
    const balanceRead = {
      method: "Network.requestWillBeSent",
      params: {
        request: {
          method: "POST",
          postData: JSON.stringify({
            method: "starknet_call",
            params: { request: { calldata: [REALMS_WALLET_ADDRESS] } },
          }),
        },
      },
    };
    const played = await walletScreensStep.play({
      browser: pageBrowser,
      devTools: { onEvent: (told: (event: typeof balanceRead) => void) => told(balanceRead) },
      extraScreenshot: () => {},
    } as never);
    expect(played).toMatchObject({ lordsHeld: "100", chip: "100", ownAddressError: words.wallet.ownAddress });
    expect(walletScreensStep.verify({ played } as never).status).toBe("completed");
  },
);

it("lets the playtest choose a token, fill the send and reach the passkey", { timeout: 20_000 }, async () => {
  holding([
    [lords.address, 100n * WEI],
    [usdc.address, 25_000_000n],
    [WALLET_GAS_TOKEN, 100n * WEI],
  ]);
  await openTheHall();
  const { holdings } = await openTheHoldings(pageBrowser, untilRead);
  expect(holdings).toContainEqual({ token: "usdc", shown: "USDC25" });
  expect(await fillTheSend(pageBrowser, { token: "USDC", amount: "2", to: FRIEND })).toEqual({});
  expect(windowLines(pageBrowser)).toContain(words.wallet.sendLine("2", "USDC"));
});
