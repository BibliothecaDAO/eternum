/// <reference types="vite-plugin-pwa/client" />

import { Buffer } from "buffer";
import React from "react";
import ReactDOM from "react-dom/client";
import { installTranslationResilience } from "translation-resilience";

import App from "./app";
import { openLanguage } from "./language";
import { loadGameRouteForPlayEntry } from "./game-entry-preload";
import { loadMatchBehindFirstScreen } from "./launcher/standing";
import { recoverChunkLoad } from "./utils/chunk-load-recovery";
import { dropPagesKeptBehind, pageOpenedAfter } from "./utils/page-navigation";
import { selectHasPendingTransactions, useTransactionStore } from "./hooks/store/use-transaction-store";
import { reportSlowTaps } from "./observability/slow-taps";
import { distributionChannel } from "./runtime/distribution-channel";
import { BootLoaderCrashFallback, markBootMilestone, setBootDocumentState } from "./ui/modules/boot-loader";

declare global {
  interface Window {
    Buffer: typeof Buffer;
  }
}

window.Buffer = Buffer;

installTranslationResilience();

// The launch's signs are read before anything can navigate away from its address.
distributionChannel();

window.addEventListener("vite:preloadError", (event) => {
  recoverChunkLoad(event, window, selectHasPendingTransactions(useTransactionStore.getState()));
});

pageOpenedAfter();
void dropPagesKeptBehind(window);
reportSlowTaps();
loadMatchBehindFirstScreen(loadGameRouteForPlayEntry);

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("React root not found");
}

interface BootCrashBoundaryProps {
  children: React.ReactNode;
  fallback: React.ReactNode;
}

interface BootCrashBoundaryState {
  hasError: boolean;
}

class BootCrashBoundary extends React.Component<BootCrashBoundaryProps, BootCrashBoundaryState> {
  public state: BootCrashBoundaryState = {
    hasError: false,
  };

  public static getDerivedStateFromError(): BootCrashBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("BootCrashBoundary caught an error:", error, errorInfo);
  }

  public render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

const root = ReactDOM.createRoot(rootElement as HTMLElement);

markBootMilestone("boot_react_mount_start");
setBootDocumentState("react-mounted");

void openLanguage()
  .catch((error) => console.error("language_load_failed", error))
  .then(() =>
    root.render(
      <React.StrictMode>
        <BootCrashBoundary fallback={<BootLoaderCrashFallback />}>
          <App />
        </BootCrashBoundary>
      </React.StrictMode>,
    ),
  );
