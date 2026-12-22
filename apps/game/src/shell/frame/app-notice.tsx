import { type ReactNode, useState, useSyncExternalStore } from "react";

import { usePwaUpdate } from "@/pwa/pwa-update-prompt";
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
  const update = usePwaUpdate();
  const [updating, setUpdating] = useState(false);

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
  if (own) return own;
  if (update.ready)
    return (
      <AppNotice
        icon="refresh"
        line={words.appState.updateReady}
        actions={
          <>
            <AppButton kind="quiet" onClick={update.later}>
              {words.later}
            </AppButton>
            <AppButton
              kind="secondary"
              busy={updating ? words.appState.updating : undefined}
              onClick={() => {
                setUpdating(true);
                update.update();
              }}
            >
              {words.appState.update}
            </AppButton>
          </>
        }
      />
    );
  return null;
};
