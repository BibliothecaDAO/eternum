import { useEffect } from "react";

import { useRealtimeChatSelector } from "./use-realtime-chat";

export const useReconnectOnReturn = () => {
  const client = useRealtimeChatSelector((state) => state.client);
  useEffect(() => {
    const reconnect = () => {
      if (document.visibilityState === "visible") client?.reconnectNow();
    };
    document.addEventListener("visibilitychange", reconnect);
    window.addEventListener("online", reconnect);
    return () => {
      document.removeEventListener("visibilitychange", reconnect);
      window.removeEventListener("online", reconnect);
    };
  }, [client]);
};
