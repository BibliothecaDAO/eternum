import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { sharedWords } from "@bibliothecadao/types";

import { useEventFeedStore } from "./event-feed-store";
import { toast } from "./notify";
import { NoticeCard } from "./quick-feed";

afterEach(() => useEventFeedStore.setState({ notices: [] }));

const card = (host: HTMLElement) => {
  const banner = host.querySelector<HTMLElement>(".ui-banner");
  return (
    banner && {
      kicker: banner.querySelector(".ui-banner__eyebrow")?.textContent,
      title: banner.querySelector(".ui-banner__title")?.textContent,
      line: banner.querySelector(".ui-banner__line")?.textContent ?? null,
      tone: banner.dataset.tone ?? null,
      timed: banner.querySelector(".ui-banner__timer") !== null,
    }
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
      kicker: sharedWords.alerts.cards.notice.refused,
      title: "Army is out of stamina",
      line: "Wait for it to rest.",
      tone: "bad",
      timed: true,
    });
    await act(async () => void toast.success("Sent"));
    expect(card(host)).toEqual({
      kicker: sharedWords.alerts.cards.notice.done,
      title: "Sent",
      line: null,
      tone: "good",
      timed: true,
    });
  } finally {
    await act(async () => root.unmount());
  }
});
