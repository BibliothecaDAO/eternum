import { GameOnNewerReleaseError } from "@bibliothecadao/eternum/game-client";
import { pageNavigation } from "@/utils/page-navigation";

const RELOADED_FOR_KEY = "eternum:reloaded-for-release";

export function reloadForNewerRelease(error: unknown, page: Window = window): boolean {
  if (!(error instanceof GameOnNewerReleaseError) || reloadedFor(page) === error.releaseId) return false;
  try {
    page.sessionStorage.setItem(RELOADED_FOR_KEY, error.releaseId);
  } catch {
    return false;
  }
  pageNavigation.reload("new-version");
  return true;
}

function reloadedFor(page: Window): string | null {
  try {
    return page.sessionStorage.getItem(RELOADED_FOR_KEY);
  } catch {
    return null;
  }
}
