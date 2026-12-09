import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { patchNotes } from "../generated/patch-notes";
import { useOpeningStore } from "@/ui/features/frontier/opening/opening-store";

import { NEWEST_NOTE_LINE } from "./newest-note";
import { PATCH_KINDS } from "./patch-note";

vi.hoisted(() => vi.stubGlobal("fetch", async () => new Response(null, { status: 401 })));
// Signed out: What's new is read by anyone.
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "anonymous", session: null }),
}));

import { installSelectionRules, isSelectable, oneOfEachKind } from "../frame/test-selection";
import { setViewportWidth } from "../frame/test-viewport";
import { WhatsNewPage } from "./news";

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

/** A release as a player reads it: its name, then each section it changed, in order, its changes New, Balance, Fixes. */
const SECTIONS = [
  ["all", "All modes"],
  ["frontier", "Frontier"],
  ["blitz", "Blitz"],
  ["eternum", "Eternum"],
] as const;
const asRead = (note: (typeof patchNotes)[number]) => ({
  title: note.title,
  sections: SECTIONS.filter(([mode]) => note.modes[mode].length > 0).map(([mode, name]) => [
    name,
    note.modes[mode]
      .toSorted((left, right) => PATCH_KINDS.indexOf(left.kind) - PATCH_KINDS.indexOf(right.kind))
      .map((change) => [change.title, change.line]),
  ]),
});

const Where = () => <output data-where>{useLocation().pathname}</output>;

const open = async (width: number) => {
  setViewportWidth(width);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/scroll"]}>
          <Routes>
            <Route path="/scroll" element={<WhatsNewPage />} />
            <Route path="*" element={null} />
          </Routes>
          <Where />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  unmount = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
};

const panel = (page: HTMLElement, title: string) =>
  [...page.querySelectorAll<HTMLElement>(".app-panel")].find(
    (each) => each.querySelector("h2")?.textContent === title,
  )!;

describe.each([390, 1440])("What's new at %i px", (width) => {
  it("is read from the footer: no Back, the bar holds its places with none lit; signed out, You is Connect", async () => {
    const page = await open(width);
    expect(page.querySelector('[data-role="back"]')).toBeNull();
    const places = [...page.querySelectorAll<HTMLElement>('[data-role="tab"]')];
    expect(places.map((place) => place.getAttribute("aria-label") ?? place.textContent)).toEqual(
      width >= 1024
        ? ["Play", "Season", "Cosmetics", "Shop", "Connect"]
        : ["Play", "Season", "Shop", "Chat", "Connect"],
    );
    const current = places.filter((place) => place.getAttribute("aria-current") === "page");
    expect(current).toEqual([]);
    // Connect, by what it does, for a script to find it whatever its word or place (the playtest runner's sign-in).
    expect([...page.querySelectorAll('[data-action="connect"]')].map((place) => place.textContent)).toEqual([
      "Connect",
    ]);
  });

  it("leads to Realms' marketplace from its footer, in a new tab, never from the bar", async () => {
    const page = await open(width);
    const market = [...page.querySelectorAll<HTMLAnchorElement>("a")].filter((link) =>
      link.href.startsWith("https://realms.market"),
    );
    expect(
      market.map((link) => [link.closest('[data-band="footer"]') !== null, link.textContent, link.href, link.target]),
    ).toEqual([[true, "Market", "https://realms.market/", "_blank"]]);
  });

  it("writes out every release in full, newest first: its name, then each section it changed, in order", async () => {
    const page = await open(width);
    const read = [...page.querySelectorAll<HTMLElement>("article")].map((release) => ({
      title: release.querySelector(".app-panel h2")?.textContent,
      sections: [...release.querySelectorAll<HTMLElement>(".app-panel")]
        .filter((section) => section.querySelector("section[aria-label]"))
        .map((section) => [
          section.querySelector("h2")?.textContent,
          [...section.querySelectorAll(".app-row")].map((row) => [
            row.querySelector(".app-row__title")?.textContent,
            row.querySelector(".app-row__detail")?.textContent,
          ]),
        ]),
    }));
    expect(read).toEqual(patchNotes.map(asRead));
  });

  it("lets a reader select and copy every word of the notes, and none of the bar's places", async () => {
    const removeRules = installSelectionRules();
    try {
      const page = await open(width);
      const words = [...page.querySelectorAll("article")].flatMap((release) => textHoldersIn(release));
      expect(words.length).toBeGreaterThan(patchNotes.length * 3);
      expect(
        oneOfEachKind(words)
          .filter((holder) => !isSelectable(holder))
          .map((holder) => holder.textContent),
      ).toEqual([]);
      const places = [...page.querySelectorAll('[data-role="tab"]')];
      expect(places.length).toBeGreaterThan(0);
      expect(places.filter(isSelectable)).toEqual([]);
    } finally {
      removeRules();
    }
  });

  it("counts the newest note read once opened, so the game shows it no more", async () => {
    localStorage.clear();
    useOpeningStore.setState(useOpeningStore.getInitialState(), true);
    const read = () => useOpeningStore.getState().seen.has(NEWEST_NOTE_LINE);
    expect(read()).toBe(false);
    await open(width);
    expect(read()).toBe(true);
  });

  it("leads from the patch notes to the full rules on the docs site, in a new tab", async () => {
    const page = await open(width);
    const cues = [...page.querySelectorAll<HTMLAnchorElement>(".app-panel__cue a")];
    expect(cues).toHaveLength(1);
    const rules = panel(page, patchNotes[0].title).querySelector<HTMLAnchorElement>(".app-panel__cue a")!;
    expect([rules.textContent, rules.href, rules.target]).toEqual([
      "Full rules",
      "https://docs.realms.party/",
      "_blank",
    ]);
  });
});

const textHoldersIn = (root: Element): Element[] => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const holders: Element[] = [];
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (text.textContent?.trim() && text.parentElement) holders.push(text.parentElement);
  }
  return holders;
};
