import { useState } from "react";

import { usePwaUpdate } from "@/pwa/pwa-update-prompt";
import { words } from "@/ui/design-system/kit/words";

import { MessageCard } from "./message-card";
import { useCardOverPlace } from "./open-windows";

export const UpdateCard = () => {
  const { ready, update, later } = usePwaUpdate();
  const [updating, setUpdating] = useState(false);
  const takeUpdate = () => {
    setUpdating(true);
    update();
  };
  if (!useCardOverPlace("update", ready)) return null;
  return (
    <MessageCard
      name="update"
      title={words.appState.updateReady}
      painting="brooding-plains"
      focus={[0.5, 0.4]}
      medal="download"
      lines={[]}
      action={{
        label: words.appState.update,
        busy: updating ? words.appState.updating : undefined,
        press: takeUpdate,
      }}
      dismiss={words.later}
      close={later}
    />
  );
};
