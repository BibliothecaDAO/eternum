import { useLocation, useNavigate } from "react-router-dom";

import { ChatWindow } from "./chat-window";
import { NewsWindow } from "./news-window";
import { SettingsWindow } from "./settings-window";
import { windowAt } from "./window-address";

export const AddressedWindow = () => {
  const shown = windowAt(useLocation());
  const close = useLeaveWindow();
  switch (shown?.kind) {
    case "chat":
      return <ChatWindow onClose={close} />;
    case "news":
      return <NewsWindow onClose={close} />;
    case "settings":
      return <SettingsWindow key={shown.part} opensAt={shown.part} onClose={close} />;
    default:
      return null;
  }
};

const useLeaveWindow = () => {
  const navigate = useNavigate();
  return () => {
    if (windowAt(window.location) === null) return;
    if (hasStepBehind()) navigate(-1);
    else navigate("/", { replace: true });
  };
};

const hasStepBehind = (): boolean => {
  const { idx = 0, kitSheets = [] } = (window.history.state ?? {}) as { idx?: number; kitSheets?: string[] };
  return idx > 0 || kitSheets.length > 0;
};
