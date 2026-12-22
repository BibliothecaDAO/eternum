import { type ReactNode, useSyncExternalStore } from "react";

import { appQueryClient } from "@/runtime/query-client";
import { AppButton, AppNotice } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

const subscribeOnline = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};

const useOnline = () =>
  useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

export const useAppNotice = (own?: ReactNode): ReactNode => {
  const online = useOnline();

  if (!online)
    return (
      <AppNotice
        tone="bad"
        icon="network-off"
        line={words.offline}
        actions={
          <AppButton kind="secondary" onClick={() => void appQueryClient.refetchQueries()}>
            {words.tryAgain}
          </AppButton>
        }
      />
    );
  return own;
};
