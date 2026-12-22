import type { ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { PlacePage } from "@/launcher/place-page";
import { ChatWindow } from "@/launcher/windows/chat-window";
import { SettingsWindow } from "@/launcher/windows/settings-window";

export const LabWindow = () => {
  const { name } = useParams();
  const navigate = useNavigate();
  const close = () => navigate("..", { relative: "path" });
  return (
    <WindowStage>
      {name === "settings" && <SettingsWindow onClose={close} />}
      {name === "chat" && <ChatWindow onClose={close} />}
    </WindowStage>
  );
};

export const WindowStage = ({ children }: { children: ReactNode }) => (
  <>
    <PlacePage name="home" />
    {children}
  </>
);
