import { afterEach, expect, it, vi } from "vitest";

import { signInTestPlayer } from "@/testing/realms-wallet";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { SettingsWindow } from "./settings-window";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile Safari/604.1";

afterEach(() => vi.restoreAllMocks());

it("tells an iPhone's browser what alerts need first, in the place of the call to turn them on", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE);
  const player = signInTestPlayer();
  const page = await openWindowInTestPage(<SettingsWindow opensAt="alerts" onClose={() => {}} />);
  expect(page.text()).toContain(words.alertSettings.installFirst);
  expect(page.text()).not.toContain(words.alertSettings.reminder);
  await page.close();
  player.leave();
});
