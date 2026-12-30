import { useEffect } from "react";

import { isInstalledApp } from "./browser-capabilities";
import { type InstallPrompt, useInstallState } from "./install-state";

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
