import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { TransactionType } from "@bibliothecadao/provider";

import { useTransactionStore } from "@/hooks/store/use-transaction-store";
import { PwaUpdateRuntime } from "@/pwa/pwa-update-prompt";
import { APP_STATE_WORDS } from "@/ui/design-system/kit/words";
import { pageNavigation } from "@/utils/page-navigation";

import { useAppNotice } from "./app-notice";

const Host = (): ReactNode => useAppNotice();

const render = async (page: ReactNode = <Host />) => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(page));
  return { container, unmount: () => act(async () => root.unmount()) };
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  useTransactionStore.getState().clearAllTransactions();
});

const workerServing = (release: string) =>
  Object.assign(new EventTarget(), {
    state: "installed",
    postMessage: vi.fn((message: { type: string }, ports?: MessagePort[]) => {
      if (message.type === "RELEASE") ports![0].postMessage(release);
    }),
  });

it("shows Offline with Try again when the connection drops, before anything else", async () => {
  vi.stubGlobal("navigator", { ...navigator, onLine: false });
  const ui = await render();
  try {
    expect(ui.container.textContent).toBe("OfflineTry again");
  } finally {
    await ui.unmount();
  }
});

it("opens the new version on Update, with an action in flight and the offered worker since replaced", async () => {
  vi.stubEnv("PROD", true);
  const registration = Object.assign(new EventTarget(), {
    active: {},
    waiting: workerServing("release-b"),
    installing: null,
    update: vi.fn().mockResolvedValue(undefined),
  });
  vi.stubGlobal("navigator", {
    userAgent: navigator.userAgent,
    onLine: true,
    serviceWorker: { register: vi.fn().mockResolvedValue(registration) },
  });
  const reload = vi.spyOn(pageNavigation, "reload").mockImplementation(() => {});
  useTransactionStore
    .getState()
    .addTransaction({ hash: "0x1", type: TransactionType.EXPLORE, status: "checking", description: "Explore" });
  const ui = await render(
    <>
      <PwaUpdateRuntime />
      <Host />
    </>,
  );
  try {
    await vi.waitFor(() => expect(ui.container.textContent).toContain(APP_STATE_WORDS.updateReady));
    const replacement = workerServing("release-c");
    registration.waiting = replacement;
    const update = [...ui.container.querySelectorAll("button")].find(
      (button) => button.textContent === APP_STATE_WORDS.update,
    );
    await act(async () => update!.click());
    expect(replacement.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(reload).toHaveBeenCalledOnce();
  } finally {
    await ui.unmount();
  }
});
