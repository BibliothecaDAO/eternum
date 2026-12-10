import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import type { Session } from "@realms-world/identity";

import { useAnnouncedBanner, useStandingPrompt } from "./standing-prompts";
import { accountAnswers, leaveThePage } from "./standing-prompts-fixture";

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

const draw = async (due: { alerts: boolean; invite: boolean }) => {
  await act(async () =>
    root.render(
      <>
        <Popup prompt="alerts-popup" due={due.alerts} />
        <Popup prompt="invite-popup" due={due.invite} />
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
  expect(await draw({ alerts: true, invite: true })).toEqual(["alerts-popup"]);
  expect([...service.seen]).toEqual(["alerts-popup"]);
  expect(await close("alerts-popup")).toEqual(["invite-popup"]);
  expect([...service.seen]).toEqual(["alerts-popup", "invite-popup"]);
  expect(await close("invite-popup")).toEqual([]);
});

it("lets a popup due later open once the one standing is no longer due", async () => {
  expect(await draw({ alerts: true, invite: false })).toEqual(["alerts-popup"]);
  expect(await draw({ alerts: true, invite: true })).toEqual(["alerts-popup"]);
  expect(await draw({ alerts: false, invite: true })).toEqual(["invite-popup"]);
});

it("opens the prompts waiting on a banner in their written order, whichever was drawn first", async () => {
  const draw = async (banner: string | null) => {
    await act(async () =>
      root.render(
        <>
          <Banner id={banner} />
          <Popup prompt="invite-popup" due />
          <Popup prompt="alerts-popup" due />
        </>,
      ),
    );
    await act(async () => {});
    await act(async () => {});
    return shown();
  };
  expect(await draw("stage")).toEqual(["stage"]);
  expect(await draw(null)).toEqual(["alerts-popup"]);
});

it("keeps a prompt waiting while an Aspect's banner stands, and a banner waiting while a prompt is open", async () => {
  const draw = async (banner: string | null, alerts: boolean) => {
    await act(async () =>
      root.render(
        <>
          <Banner id={banner} />
          <Popup prompt="alerts-popup" due={alerts} />
        </>,
      ),
    );
    await act(async () => {});
    await act(async () => {});
    return shown();
  };
  expect(await draw("stage", false)).toEqual(["stage"]);
  expect(await draw("stage", true)).toEqual(["stage"]);
  expect(await draw(null, true)).toEqual(["alerts-popup"]);
  expect(await draw("next stage", true)).toEqual(["alerts-popup"]);
  await close("alerts-popup");
  expect(shown()).toEqual(["next stage"]);
});
