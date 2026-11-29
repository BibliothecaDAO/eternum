import { pageNavigation } from "@/utils/page-navigation";
import { useEffect } from "react";
import { create } from "zustand";

import { registerGameServiceWorker } from "./register-service-worker";

/** A new version waiting to take over; the app's update notice reads it. */
const usePwaUpdateState = create<{ takeOver: (() => void) | null }>(() => ({ takeOver: null }));

/** Registers the service worker at the app root, so an update is known on any route. */
export function PwaUpdateRuntime() {
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    return registerGameServiceWorker(import.meta.env.VITE_PUBLIC_GAME_VERSION || "development", (takeOver) =>
      usePwaUpdateState.setState({ takeOver }),
    );
  }, []);
  return null;
}

export const usePwaUpdate = () => {
  const ready = usePwaUpdateState((state) => state.takeOver !== null);
  const update = () => {
    usePwaUpdateState.getState().takeOver?.();
    pageNavigation.reload();
  };
  return { ready, update, later: () => usePwaUpdateState.setState({ takeOver: null }) };
};
