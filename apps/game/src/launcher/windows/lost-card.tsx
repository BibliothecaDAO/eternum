import { useNavigate } from "react-router-dom";

import { words } from "@/ui/design-system/kit/words";

import { MessageCard } from "./message-card";

export const LostCard = () => {
  const navigate = useNavigate();
  const goHome = () => navigate("/", { replace: true });
  return (
    <MessageCard
      name="lost"
      title={words.appState.nothingHere}
      lines={[{ text: words.appState.nothingHereLine }]}
      action={{ label: words.app.play, press: goHome }}
      dismiss={words.close}
      close={goHome}
    />
  );
};
