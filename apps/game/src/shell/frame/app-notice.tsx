import type { ReactNode } from "react";

import { useOnline } from "@/hooks/use-online";
import { appQueryClient } from "@/runtime/query-client";
import { AppButton, AppNotice } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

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
