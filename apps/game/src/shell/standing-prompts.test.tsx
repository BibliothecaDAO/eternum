import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { STANDING_PROMPTS, type Session } from "@realms-world/identity";

import { useAnnouncedBanner, useStandingPrompt } from "./standing-prompts";
import { accountAnswers, ClearPlace, leaveThePage } from "./standing-prompts-fixture";

const PLAYER = "0x7";
const SESSION = {
  session: { id: "s", expiresAt: "2026-12-01T00:00:00Z", userId: PLAYER },
  user: { id: PLAYER, realmsId: PLAYER, name: "Player", email: "player@mail.test" },
} satisfies Session;

type Prompt = Parameters<typeof useStandingPrompt>[0];

const Popup = ({ prompt, due }: { prompt: Prompt; due: boolean }) => {
  const standing = useStandingPrompt(prompt, due);
  return standing.open ? <button onClick={standing.close}>{prompt}</button> : null;
};

const Banner = ({ id }: { id: string | null }) => (useAnnouncedBanner(id) ? <b>{id}</b> : null);

const shown = () => [...container.querySelectorAll("button, b")].map((node) => node.textContent);

let service = accountAnswers();
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  service = accountAnswers();
  vi.spyOn(identityClient, "getSession").mockResolvedValue(SESSION);
  vi.spyOn(identityClient, "addOpeningProgress").mockImplementation((additions) => service.add(additions));
  useIdentitySessionStore.getState().applySession(SESSION);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  await leaveThePage("another");
  vi.restoreAllMocks();
});

const draw = async (due: { invite: boolean; news: boolean }) => {
  await act(async () =>
    root.render(
      <>
        <ClearPlace place="home" />
        <Popup prompt="invite-popup" due={due.invite} />
        <Popup prompt="whats-new" due={due.news} />
      </>,
    ),
  );
  await act(async () => {});
  await act(async () => {});
  return [...container.querySelectorAll("button")].map((button) => button.textContent);
};

const close = async (prompt: Prompt) => {
  const button = [...container.querySelectorAll("button")].find((candidate) => candidate.textContent === prompt);
  await act(async () => button!.click());
  await act(async () => {});
  return [...container.querySelectorAll("button")].map((shown) => shown.textContent);
};

it("opens one standing popup at a time: the second due waits for the first to close", async () => {
  expect(await draw({ invite: true, news: true })).toEqual(["invite-popup"]);
  expect([...service.seen]).toEqual(["invite-popup"]);
  expect(await close("invite-popup")).toEqual(["whats-new"]);
  expect([...service.seen]).toEqual(["invite-popup", "whats-new"]);
  expect(await close("whats-new")).toEqual([]);
});

it("lets a popup due later open once the one standing is no longer due", async () => {
  expect(await draw({ invite: true, news: false })).toEqual(["invite-popup"]);
  expect(await draw({ invite: true, news: true })).toEqual(["invite-popup"]);
  expect(await draw({ invite: false, news: true })).toEqual(["whats-new"]);
});

it("opens the prompts waiting on a banner in their written order, whichever was drawn first", async () => {
  const draw = async (banner: string | null) => {
    await act(async () =>
      root.render(
        <>
          <ClearPlace place="home" />
          <Banner id={banner} />
          <Popup prompt="whats-new" due />
          <Popup prompt="invite-popup" due />
        </>,
      ),
    );
    await act(async () => {});
    await act(async () => {});
    return shown();
  };
  expect(await draw("stage")).toEqual(["stage"]);
  expect(await draw(null)).toEqual(["invite-popup"]);
});

it("keeps a prompt waiting while an Aspect's banner stands, and a banner waiting while a prompt is open", async () => {
  const draw = async (banner: string | null, invite: boolean) => {
    await act(async () =>
      root.render(
        <>
          <ClearPlace place="home" />
          <Banner id={banner} />
          <Popup prompt="invite-popup" due={invite} />
        </>,
      ),
    );
    await act(async () => {});
    await act(async () => {});
    return shown();
  };
  expect(await draw("stage", false)).toEqual(["stage"]);
  expect(await draw("stage", true)).toEqual(["stage"]);
  expect(await draw(null, true)).toEqual(["invite-popup"]);
  expect(await draw("next stage", true)).toEqual(["invite-popup"]);
  await close("invite-popup");
  expect(shown()).toEqual(["next stage"]);
});

it("lets a gift alone open by itself in the match, and holds it while the match is not clear", async () => {
  const drawAll = async (isClear: boolean) => {
    await act(async () =>
      root.render(
        <>
          <ClearPlace place="match" isClear={isClear} />
          {STANDING_PROMPTS.filter((prompt) => prompt !== "backup-offer").map((prompt) => (
            <Popup key={prompt} prompt={prompt} due />
          ))}
        </>,
      ),
    );
    await act(async () => {});
    await act(async () => {});
    return shown();
  };
  expect(await drawAll(false)).toEqual([]);
  expect(await drawAll(true)).toEqual(["gift-reveal"]);
  expect(await close("gift-reveal")).toEqual([]);
  expect([...service.seen]).toEqual(["gift-reveal"]);
});
