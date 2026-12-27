import { pageNavigation } from "@/utils/page-navigation";
import React, { Component, type CSSProperties, type ReactNode } from "react";
import { selectHasPendingTransactions, useTransactionStore } from "@/hooks/store/use-transaction-store";
import { claimNewVersionReload } from "@/utils/chunk-load-recovery";
import { isDynamicImportChunkError } from "./error-boundary.dynamic-import-recovery";
import { words } from "@/ui/design-system/kit/words";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    const isDynamicImportError = isDynamicImportChunkError(error);
    const shouldAutoReload =
      isDynamicImportError &&
      claimNewVersionReload(window, selectHasPendingTransactions(useTransactionStore.getState()));

    console.error("ErrorBoundary caught an error:", error, errorInfo);

    if (shouldAutoReload) {
      console.warn("[ErrorBoundary] Recovering from dynamic import error via page reload.");
      pageNavigation.reload("new-version");
    }
  }

  public render() {
    if (!this.state.hasError) return this.props.children;
    const { errorScreen } = words;
    const [title, verb] = isDynamicImportChunkError(this.state.error)
      ? [errorScreen.updateTitle, errorScreen.reloadAssets]
      : [errorScreen.failedTitle, errorScreen.reloadGame];
    return (
      <div role="alert" style={PAGE}>
        <h1 style={TITLE}>{title}</h1>
        <button type="button" style={VERB} onClick={() => pageNavigation.reload()}>
          {verb}
        </button>
      </div>
    );
  }
}

const PAGE: CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 2147483647,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: 24,
  padding: 24,
  background: "var(--mist-sky)",
  color: "var(--cream)",
  textAlign: "center",
};
const TITLE: CSSProperties = { font: "400 32px/1.2 var(--face-display)" };
const VERB: CSSProperties = {
  padding: "14px 28px",
  background: "var(--gold)",
  color: "var(--ink)",
  font: "700 18px/1.2 var(--face-body)",
  cursor: "pointer",
};
