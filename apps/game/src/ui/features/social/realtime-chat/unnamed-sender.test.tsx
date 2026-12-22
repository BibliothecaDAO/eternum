import { UNCLAIMED_NAME } from "@bibliothecadao/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { appQueryClient } from "@/runtime/query-client";
import { useEventFeedStore } from "@/ui/features/event-feed/event-feed-store";

import { useChatPeople } from "./hooks/use-chat-people";
import { useRealtimeChatStore } from "./model/store";

const SENDER = "0x6680bd57463650d7246a159f55ae821617280ba618a11dbf50888ccc6e33090";

afterEach(() => {
  useRealtimeChatStore.getState().actions.resetClient();
  useIdentitySessionStore.setState({ status: "loading", session: null });
  vi.unstubAllGlobals();
});

it("tells of a private message from a player with no name without showing their id", () => {
  useRealtimeChatStore.getState().actions.receiveDirectMessage({
    id: "d1",
    threadId: `0x7|${SENDER}`,
    senderId: SENDER,
    recipientId: "0x7",
    content: "see you at dawn",
    createdAt: "2026-12-22T11:00:00.000Z",
  } as never);
  const told = JSON.stringify(useEventFeedStore.getState());
  expect(told).toContain(`${UNCLAIMED_NAME}: see you at dawn`);
  expect(told).not.toContain(SENDER.slice(0, 8));
});

it("names a chat's sender plainly until their game account is known", async () => {
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  const host = document.createElement("div");
  const root = createRoot(host);
  const Line = () => <p>{useChatPeople().nameOf(SENDER)}</p>;
  await act(async () =>
    root.render(
      <QueryClientProvider client={appQueryClient}>
        <Line />
      </QueryClientProvider>,
    ),
  );
  expect(host.textContent).toBe(UNCLAIMED_NAME);
  await act(async () => root.unmount());
});
