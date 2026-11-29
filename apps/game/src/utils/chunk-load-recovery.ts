import { pageNavigation } from "./page-navigation";

const RECOVERY_KEY = "eternum:chunk-load-recovery";
const RUNNING_RELEASE = import.meta.env.VITE_PUBLIC_GAME_VERSION || "development";

/** A tab open across a deployment may still request a retired lazy chunk. */
export function claimNewVersionReload(
  browser: Window,
  hasPendingTransaction: boolean,
  version: string = RUNNING_RELEASE,
): boolean {
  if (!browser.navigator.onLine || hasPendingTransaction) return false;
  try {
    if (browser.sessionStorage.getItem(RECOVERY_KEY) === version) return false;
    browser.sessionStorage.setItem(RECOVERY_KEY, version);
    return true;
  } catch {
    return false;
  }
}

export function recoverChunkLoad(
  event: Event,
  browser: Window = window,
  hasPendingTransaction = false,
  version: string = RUNNING_RELEASE,
): void {
  if (!claimNewVersionReload(browser, hasPendingTransaction, version)) return;
  event.preventDefault();
  pageNavigation.reload("new-version");
}
