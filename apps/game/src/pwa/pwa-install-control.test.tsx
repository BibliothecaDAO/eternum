import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const app = vi.hoisted(() => ({ channel: "web" as "web" | "play" | "app-store" }));
vi.mock("@/runtime/distribution-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/distribution-channel")>()),
  distributionChannel: () => app.channel,
}));

import { useInstall, useInstallState } from "./install-state";
import { PwaInstallRuntime } from "./pwa-install-control";

const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0";
const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

afterEach(() => {
  vi.unstubAllGlobals();
  app.channel = "web";
  useInstallState.setState({ prompt: null, installed: false, steps: false });
  document.body.replaceChildren();
});

const Offer = () => {
  const { offered, install } = useInstall();
  return offered && <button data-offer onClick={() => void install()} />;
};
const offer = () => document.querySelector<HTMLButtonElement>("[data-offer]");

const promptEvent = (prompt = vi.fn().mockResolvedValue(undefined)) =>
  Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt,
    userChoice: Promise.resolve({ outcome: "accepted" }),
  });

async function mount(userAgent = FIREFOX) {
  vi.stubGlobal("navigator", { ...navigator, userAgent, platform: "Linux x86_64", maxTouchPoints: 0 });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <>
        <PwaInstallRuntime />
        <Offer />
      </>,
    ),
  );
  return { close: () => act(async () => root.unmount()) };
}

it("offers the install once the browser has its prompt, opens it on a press, and stops once installed", async () => {
  const ui = await mount();
  const prompt = vi.fn().mockResolvedValue(undefined);
  const event = promptEvent(prompt);
  try {
    expect(offer()).toBeNull();
    await act(async () => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(prompt).not.toHaveBeenCalled();
    await act(async () => offer()!.click());
    expect(prompt).toHaveBeenCalledOnce();
    await act(async () => {
      window.dispatchEvent(new Event("appinstalled"));
    });
    expect(offer()).toBeNull();
  } finally {
    await ui.close();
  }
});

it("offers the install on Safari, which has no prompt, and asks for its steps", async () => {
  const ui = await mount(IPHONE_SAFARI);
  try {
    await act(async () => offer()!.click());
    expect(useInstallState.getState().steps).toBe(true);
  } finally {
    await ui.close();
  }
});

it("offers no install where the browser cannot install the app", async () => {
  const ui = await mount();
  try {
    expect(offer()).toBeNull();
  } finally {
    await ui.close();
  }
});

it.each(["play", "app-store"] as const)(
  "offers no install inside the %s app, even when the browser would offer one",
  async (channel) => {
    app.channel = channel;
    const ui = await mount();
    try {
      await act(async () => {
        window.dispatchEvent(promptEvent());
      });
      expect(offer()).toBeNull();
    } finally {
      await ui.close();
    }
  },
);
