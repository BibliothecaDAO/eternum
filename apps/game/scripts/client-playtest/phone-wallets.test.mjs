import { expect, it } from "vitest";

import { phoneWalletsStep } from "./phone-wallets.mjs";

const iphone = {
  opened: {
    MetaMask: { url: "metamask://wc?uri=wc%3Aab", target: "_self" },
    Rabby: { url: "rabby://wc?uri=wc%3Aab", target: "_self" },
  },
  unopenable: 124,
  offered: [],
};
const android = {
  ...iphone,
  opened: { ...iphone.opened, MetaMask: { url: "https://metamask.app.link/wc?uri=wc%3Aab", target: "_blank" } },
};
const verdict = (phones) => phoneWalletsStep.verify({ played: { phones } }).status;

it("passes when each wallet opens its own link where the phone follows it", () => {
  expect(verdict({ iphone, android })).toBe("completed");
});

it("fails an app link sent to a new window, and a listed wallet that cannot open", () => {
  const newWindow = { ...iphone.opened, MetaMask: { url: "metamask://wc?uri=wc%3Aab", target: "_blank" } };
  expect(verdict({ iphone: { ...iphone, opened: newWindow }, android })).toBe("failed");
  expect(verdict({ iphone, android: { ...android, offered: ["Brave Wallet"] } })).toBe("failed");
});
