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
  return () => (hasPageBehind() ? navigate(-1) : navigate("/", { replace: true }));
};

const hasPageBehind = (): boolean => ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;
