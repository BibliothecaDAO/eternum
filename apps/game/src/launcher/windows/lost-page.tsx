import { useNavigate } from "react-router-dom";

import { words } from "@/ui/design-system/kit/words";

import { PlacePage } from "../place-page";
import { MessageCard } from "./message-card";

export const LostPage = () => (
  <>
    <PlacePage name="home" />
    <LostCard />
  </>
);

export const LostCard = () => {
  const navigate = useNavigate();
  const goHome = () => navigate("/", { replace: true });
  return (
    <MessageCard
      name="lost"
      title={words.appState.nothingHere}
      painting="frontier-mist"
      focus={[0.5, 0.62]}
      medal="search"
      lines={[{ text: words.appState.nothingHereLine }]}
      action={{ label: words.app.play, press: goHome }}
      dismiss={words.close}
      close={goHome}
    />
  );
};
