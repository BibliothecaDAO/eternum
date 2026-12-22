import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { TransactionType } from "@bibliothecadao/provider";

import { useTransactionStore } from "@/hooks/store/use-transaction-store";
import { PwaUpdateRuntime } from "@/pwa/pwa-update-prompt";
import { words } from "@/ui/design-system/kit/words";
import { releaseWaiting, withdrawRelease, workerServing } from "@/testing/waiting-release";
import { pageNavigation } from "@/utils/page-navigation";

import { useAppNotice } from "./app-notice";

const Host = ({ own }: { own?: ReactNode }): ReactNode => useAppNotice(own);

const render = async (page: ReactNode = <Host />) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(page));
  return { container, unmount: () => act(async () => root.unmount()) };
};

afterEach(() => {
  vi.unstubAllGlobals();
  withdrawRelease();
  vi.restoreAllMocks();
  useTransactionStore.getState().clearAllTransactions();
});

it("shows Offline with Try again when the connection drops, before anything else", async () => {
  vi.stubGlobal("navigator", { ...navigator, onLine: false });
  const ui = await render(<Host own="Page notice" />);
  try {
    expect(ui.container.textContent).toBe("OfflineTry again");
  } finally {
    await ui.unmount();
  }
});

it("opens the new version on Update, with an action in flight and the offered worker since replaced", async () => {
  const registration = releaseWaiting();
  const reload = vi.spyOn(pageNavigation, "reload").mockImplementation(() => {});
  useTransactionStore
    .getState()
    .addTransaction({ hash: "0x1", type: TransactionType.EXPLORE, status: "checking", description: "Explore" });
  const ui = await render(
    <>
      <PwaUpdateRuntime />
      <Host />
      <output>
        <Host own="Page notice" />
      </output>
    </>,
  );
  try {
    await vi.waitFor(() => expect(ui.container.textContent).toContain(words.appState.updateReady));
    expect(ui.container.querySelector("output")!.textContent).toBe("Page notice");
    const replacement = workerServing("release-c");
    registration.waiting = replacement;
    const update = [...ui.container.querySelectorAll("button")].find(
      (button) => button.textContent === words.appState.update,
    );
    await act(async () => update!.click());
    expect(replacement.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(reload).toHaveBeenCalledOnce();
  } finally {
    await ui.unmount();
  }
});
