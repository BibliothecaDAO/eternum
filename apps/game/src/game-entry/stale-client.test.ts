import { GameOnNewerReleaseError, ShardReleaseMismatchError } from "@bibliothecadao/eternum/game-client";
import { pageNavigation } from "@/utils/page-navigation";
import { afterEach, expect, it, vi } from "vitest";

import { reloadForNewerRelease } from "./stale-client";

const SHARD = "https://shard.test";
const reloads = () => vi.spyOn(pageNavigation, "reload").mockImplementation(() => {});

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

it("reloads once to take the deployed client when a game runs a newer release, and refuses after that", () => {
  const reload = reloads();
  expect(reloadForNewerRelease(new GameOnNewerReleaseError(SHARD, "41"))).toBe(true);
  expect(reload.mock.calls).toEqual([["new-version"]]);

  expect(reloadForNewerRelease(new GameOnNewerReleaseError(SHARD, "41"))).toBe(false);
  expect(reload).toHaveBeenCalledOnce();

  expect(reloadForNewerRelease(new GameOnNewerReleaseError(SHARD, "42"))).toBe(true);
  expect(reload.mock.calls).toEqual([["new-version"], ["new-version"]]);
});

it("does not reload for a release this client cannot read for another reason", () => {
  const reload = reloads();
  expect(reloadForNewerRelease(new ShardReleaseMismatchError(SHARD, "41"))).toBe(false);
  expect(reloadForNewerRelease(new Error("The world did not answer"))).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

it("does not reload where the tab cannot remember that it already did", () => {
  const reload = reloads();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("storage is off");
  });
  expect(reloadForNewerRelease(new GameOnNewerReleaseError(SHARD, "41"))).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});
