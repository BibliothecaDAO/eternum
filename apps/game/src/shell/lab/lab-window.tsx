import { type ReactNode, useCallback, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { mountGalleryStage } from "@/lab/three-kit/gallery-stage";
import { ChatWindow } from "@/launcher/windows/chat-window";
import { SettingsWindow } from "@/launcher/windows/settings-window";
import type { SmallWindow } from "@/launcher/windows/small-window";
import { WindowSlot } from "@/launcher/windows/window-slot";
import { TONE } from "@/three/ui/ui-kit";
import { stack } from "@/three/ui/ui-node";
import { overPage } from "@/three/ui/ui-window";

import { useLayout } from "../frame/layout";
import { InterfaceStage } from "../three-page/interface-stage";
import { type StageMounting, useInterfaceStage } from "../three-page/use-interface-stage";

const mount = (mounting: StageMounting) => mountGalleryStage({ ...mounting, ground: TONE.raised });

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

export const WindowStage = ({ children }: { children: ReactNode }) => {
  const phone = useLayout() === "phone";
  const [window, show] = useState<SmallWindow | null>(null);
  const build = useCallback(
    (width: number, height: number) => {
      const size = { width, height, phone };
      return stack([window && overPage(size, window.dialog(size), window.close)], { width, height });
    },
    [window, phone],
  );
  const { stage: _stage, ...shown } = useInterfaceStage(build, mount);
  return (
    <div className="fixed inset-0">
      <InterfaceStage {...shown} />
      <WindowSlot value={show}>{children}</WindowSlot>
    </div>
  );
};
