import { message, ActionRefusedError, createSystemCalls } from "@bibliothecadao/types";
import { afterEach, expect, it, vi } from "vitest";

import { playSound } from "@/audio/sound-cues";
import { useEventFeedStore } from "./event-feed-store";
import { toast } from "./notify";

vi.mock("@/audio/sound-cues", () => ({ playSound: vi.fn() }));

const notices = () => useEventFeedStore.getState().notices.map(({ kind, title }) => ({ kind, title }));

afterEach(() => {
  useEventFeedStore.getState().dismiss();
  vi.restoreAllMocks();
  vi.mocked(playSound).mockClear();
});

it("plays the refusal sound once with every refusal or error notice, and none with news", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  toast.failed(new ActionRefusedError("no"), "fallback");
  toast.error("boom");
  toast.info("news");
  expect(vi.mocked(playSound).mock.calls).toEqual([["ui.tx_fail"], ["ui.tx_fail"]]);
});

it("tells a refused action's reason as news, and logs nothing: the game simply takes no action yet", () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  toast.failed(new ActionRefusedError(message("notice.startsIn", { time: "2m 33s" })), "Failed to found the tribe.");
  expect(notices()).toEqual([{ kind: "info", title: "Starts in 2m 33s" }]);
  expect(logged).not.toHaveBeenCalled();
});

it("tells a failure from outside a system call as an error, and logs it once", () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const failure = new Error("Insufficient wheat");
  toast.failed(failure, "Failed to found the tribe.");
  expect(notices()).toEqual([{ kind: "error", title: "Insufficient wheat" }]);
  expect(logged.mock.calls).toEqual([["Failed to found the tribe.", failure]]);
});

it("logs a system call's failure once: the system call's handler logs it, the notice beside it does not", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const failure = new Error("Insufficient wheat");
  const calls = createSystemCalls({
    provider: { upgrade_realm: async () => Promise.reject(failure) },
    // As bootstrap's handler does.
    authHandler: { onError: (error) => console.error(`System call error: ${error.message}`) },
  });
  await calls.upgrade_realm({ signer: { address: "0x1" }, realm_entity_id: 1 } as never).catch((error: unknown) => {
    toast.failed(error, "Failed to found the tribe.");
  });
  expect(notices()).toEqual([{ kind: "error", title: "Insufficient wheat" }]);
  expect(logged.mock.calls).toEqual([["System call error: Insufficient wheat"]]);
});

it("logs nothing for a system call refused before play, and tells its reason", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const calls = createSystemCalls({
    provider: { upgrade_realm: vi.fn() },
    authHandler: { refuseNow: () => "Starts in 2m 33s", onError: (error) => console.error(error) },
  });
  await calls.upgrade_realm({ signer: { address: "0x1" }, realm_entity_id: 1 } as never).catch((error: unknown) => {
    toast.failed(error, "Failed to found the tribe.");
  });
  expect(notices()).toEqual([{ kind: "info", title: "Starts in 2m 33s" }]);
  expect(logged).not.toHaveBeenCalled();
});
