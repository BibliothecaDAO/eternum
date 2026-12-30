/**
 * The one way the client reloads its page or leaves it for another address. A browser's `location` cannot be
 * redefined, nor can jsdom's, so a test sees where the page went by spying on these.
 */
const PAGE_RELOAD_CAUSES = ["asked", "new-version", "gpu-lost", "connection-back"] as const;

export type PageReloadCause = (typeof PAGE_RELOAD_CAUSES)[number];

export type PageOpenedAfter = PageReloadCause | "browser-reload" | "browser-discarded";

export type UnaskedReopen = Exclude<PageOpenedAfter, "asked" | "browser-reload">;

export const LEAVING_KEY = "eternum:page-leaving";

export const pageNavigation = {
  reload: (cause: PageReloadCause = "asked"): void => leavePage(cause, () => window.location.reload()),
  restart: (url: string, cause: PageReloadCause): void => leavePage(cause, () => window.location.replace(url)),
  open: (url: string): void => window.location.assign(url),
};

function leavePage(cause: PageReloadCause, leave: () => void): void {
  keepLeavingCause(window, cause);
  leave();
}

export function keepLeavingCause(page: Window, cause: PageReloadCause): void {
  console.info(`[PageReload] leaving: ${cause}`);
  try {
    page.sessionStorage.setItem(LEAVING_KEY, cause);
  } catch (error) {
    console.warn("[PageReload] the cause could not be kept for the next page", error);
  }
}

const TAB_KEY = "eternum:tab";

export async function dropPagesKeptBehind(page: Window): Promise<void> {
  const untilThePageEnds = () => new Promise<never>(() => {});
  try {
    await page.navigator.locks?.request(`eternum:page-of:${tabOf(page)}`, untilThePageEnds);
  } catch (error) {
    console.info("[PageReload] this page holds no lock for its tab", error);
  }
}

function tabOf(page: Window): string {
  const known = page.sessionStorage.getItem(TAB_KEY);
  if (known) return known;
  const tab = page.crypto.randomUUID();
  page.sessionStorage.setItem(TAB_KEY, tab);
  return tab;
}

let openedAfter: PageOpenedAfter | null | undefined;

export function pageOpenedAfter(): PageOpenedAfter | null {
  if (openedAfter === undefined) {
    openedAfter = readPageOpenedAfter(window);
    if (openedAfter) console.info(`[PageReload] opened after: ${openedAfter}`);
  }
  return openedAfter;
}

export function unaskedReopen(): UnaskedReopen | null {
  const after = pageOpenedAfter();
  return after === "asked" || after === "browser-reload" ? null : after;
}

export function readPageOpenedAfter(page: Window): PageOpenedAfter | null {
  const kept = takeLeavingCause(page);
  if (kept) return kept;
  if (Reflect.get(page.document, "wasDiscarded") === true) return "browser-discarded";
  const [navigation] = page.performance.getEntriesByType("navigation");
  return navigation && "type" in navigation && navigation.type === "reload" ? "browser-reload" : null;
}

function takeLeavingCause(page: Window): PageReloadCause | null {
  try {
    const kept = page.sessionStorage.getItem(LEAVING_KEY);
    page.sessionStorage.removeItem(LEAVING_KEY);
    return PAGE_RELOAD_CAUSES.find((cause) => cause === kept) ?? null;
  } catch {
    return null;
  }
}
