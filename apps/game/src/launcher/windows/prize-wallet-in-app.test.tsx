import { expect, it, vi } from "vitest";

vi.hoisted(() => vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone) RealmsApp/ios"));

import { REALMS_WALLET_ADDRESS, signInTestPlayer } from "@/testing/realms-wallet";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { PrizeWalletWindow } from "./prize-wallet-window";

it("offers only the Realms wallet inside the iOS app, where no other wallet can open", async () => {
  const player = signInTestPlayer({ linked: null, hasWallet: false });
  const page = await openWindowInTestPage(<PrizeWalletWindow onClose={() => {}} />);
  const answers = [...page.dialog()!.querySelectorAll("button")].map((button) => button.textContent);
  expect(answers.filter(Boolean)).toEqual([words.wallet.createWallet]);
  await page.close();
  player.leave();
});

it("offers no Replace of a linked Realms wallet inside the iOS app, where nothing could replace it", async () => {
  const player = signInTestPlayer({ linked: REALMS_WALLET_ADDRESS });
  const page = await openWindowInTestPage(<PrizeWalletWindow onClose={() => {}} />);
  expect(page.button(words.wallet.unlink)?.disabled).toBe(false);
  expect(page.text()).not.toContain(words.wallet.replace);
  await page.close();
  player.leave();
});
