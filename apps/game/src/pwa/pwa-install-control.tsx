import { words } from "@/ui/design-system/kit/words";
import { useEffect } from "react";

import { AppIconButton } from "@/ui/design-system/kit/app-elements";

import { isInstalledApp } from "./browser-capabilities";
import { type InstallPrompt, useInstall, useInstallState } from "./install-state";

export const InstallButton = () => {
  const { offered, install } = useInstall();
  if (!offered) return null;
  return <AppIconButton icon="download" label={words.appState.install} onClick={() => void install()} />;
};

/** Listen at the app root so a later Install cannot miss Chrome's install event. */
export function PwaInstallRuntime() {
  useEffect(() => {
    useInstallState.setState({ installed: isInstalledApp() });
    const ready = (event: Event) => {
      if (typeof (event as InstallPrompt).prompt !== "function") return;
      event.preventDefault();
      useInstallState.setState({ prompt: event as InstallPrompt });
    };
    const installed = () => useInstallState.setState({ installed: true, prompt: null, steps: false });
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  return null;
}
