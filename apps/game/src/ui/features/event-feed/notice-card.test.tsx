import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { sharedWords } from "@bibliothecadao/types";

import { useEventFeedStore } from "./event-feed-store";
import { toast } from "./notify";
import { NoticeCard } from "./quick-feed";

afterEach(() => useEventFeedStore.setState({ notices: [] }));

const card = (host: HTMLElement) => {
  const banner = host.querySelector<HTMLElement>('[role="status"]');
  return (
    banner && { title: banner.getAttribute("aria-label"), words: banner.textContent, tone: banner.dataset.tone ?? null }
  );
};

it("shows the newest notice as the announcement card, its kicker named by its kind", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<NoticeCard />));
  try {
    expect(card(host)).toBeNull();
    await act(async () => void toast.error("Army is out of stamina", { description: "Wait for it to rest." }));
    expect(card(host)).toEqual({
      title: "Army is out of stamina",
      words: `${sharedWords.alerts.cards.notice.refused}Army is out of staminaWait for it to rest.`,
      tone: "bad",
    });
    await act(async () => void toast.success("Sent"));
    expect(card(host)).toEqual({
      title: "Sent",
      words: `${sharedWords.alerts.cards.notice.done}Sent`,
      tone: "good",
    });
  } finally {
    await act(async () => root.unmount());
  }
});
