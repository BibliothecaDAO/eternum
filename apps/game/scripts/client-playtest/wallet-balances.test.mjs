import { expect, it } from "vitest";

import { walletBalancesStep } from "./wallet-balances.mjs";

const listed = { panel: "pick", status: 200, sources: ["layerswap:BASE_MAINNET:USDC"] };
const verdict = (opens) => walletBalancesStep.verify({ played: { opens } }).status;

it("passes ten opens that each listed the wallet's balances", () => {
  expect(verdict(Array(10).fill(listed))).toBe("completed");
});

it("fails one unread open among ten, and a run cut short", () => {
  expect(verdict([...Array(9).fill(listed), { panel: "readFailed", status: 503, sources: [] }])).toBe("failed");
  expect(verdict(Array(9).fill(listed))).toBe("failed");
});

it("fails an open that puts the picker before the balances", () => {
  expect(verdict([...Array(9).fill(listed), { ...listed, picker: true }])).toBe("failed");
});
