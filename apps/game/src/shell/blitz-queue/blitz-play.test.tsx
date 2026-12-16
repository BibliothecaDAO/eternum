import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { BLITZ_SEATS } from "@bibliothecadao/eternum";
import { sharedWords } from "@bibliothecadao/types";
import { buildEntryHref } from "@/play/navigation/play-route";
import { words } from "@/ui/design-system/kit/words";

import type { BlitzQueue } from "./blitz-queue";
import { BlitzPlay } from "./blitz-play";

const OPEN: BlitzQueue = {
  window: { open: true, opensAt: null, closesAt: "2027-01-01T20:00:00.000Z" },
  place: null,
  match: null,
};
const MATCH = { chainId: "0x5245414c4d53", startsAt: "2027-01-01T19:01:00.000Z" };

let answer: BlitzQueue = OPEN;
const sent: string[] = [];
let host: HTMLElement;
let root: Root;
let client: QueryClient;

const Location = () => {
  const location = useLocation();
  return <i data-location>{location.pathname + location.search}</i>;
};

const render = () =>
  act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/"]}>
          <Routes>
            <Route path="*" element={<BlitzPlay />} />
          </Routes>
          <Location />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );

const press = (label: string) =>
  act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent?.includes(label))!.click());
const text = () => document.body.textContent ?? "";

beforeEach(() => {
  answer = OPEN;
  sent.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit = {}) => {
      sent.push(init.method ?? "GET");
      return new Response(JSON.stringify(answer), { status: 200 });
    }),
  );
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const location = () => host.ownerDocument.querySelector("[data-location]")?.textContent;
const shows = (phrase: string) => vi.waitFor(() => expect(text()).toContain(phrase));

it("joins the queue from Play Blitz and counts the players found of six until Stop looking", async () => {
  await render();
  await shows(words.blitzQueue.play);
  answer = { ...OPEN, place: { joinedAt: "2027-01-01T19:00:00.000Z", found: 2, noMatch: false } };
  await press(words.blitzQueue.play);
  await shows(words.blitzQueue.finding(2, BLITZ_SEATS));
  expect(sent).toContain("POST");

  answer = OPEN;
  await press(words.blitzQueue.leave);
  await vi.waitFor(() => expect(text()).not.toContain(words.blitzQueue.finding(2, BLITZ_SEATS)));
  expect(sent).toContain("DELETE");
});

it("enters the match's game by itself once the match has its game, with no press", async () => {
  answer = { ...OPEN, match: { ...MATCH, gameId: null } };
  await render();
  await shows(words.blitzQueue.startsWhenAllIn);
  expect(location()).toBe("/");

  answer = { ...OPEN, match: { ...MATCH, gameId: 7 } };
  await act(() => client.refetchQueries());
  await vi.waitFor(() => expect(location()).toBe(buildEntryHref({ chainId: MATCH.chainId, gameId: 7 })));
});

it("says no match was found when the window closed, and Close leaves the queue", async () => {
  answer = { ...OPEN, place: { joinedAt: "2027-01-01T19:00:00.000Z", found: 3, noMatch: true } };
  await render();
  await shows(words.blitzQueue.noMatchLine(BLITZ_SEATS));
  answer = OPEN;
  await press(words.blitzQueue.close);
  await vi.waitFor(() => expect(sent).toContain("DELETE"));
});

it("shows no Blitz card where no window is open or scheduled", async () => {
  answer = { window: { open: false, opensAt: null, closesAt: null }, place: null, match: null };
  await render();
  await vi.waitFor(() => expect(client.getQueryCache().getAll()[0]?.state.data).toEqual(answer));
  expect(text()).not.toContain(words.blitzQueue.play);
  expect(text()).not.toContain(sharedWords.gameModeNames.blitz);
});
