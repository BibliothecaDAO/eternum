import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useRequestSignIn } from "@/shell/sign-in/connect";

import { AddressedChat } from "./launcher-chat";
import { NewsWindow } from "./news-window";
import { PrizeWalletWindow } from "./prize-wallet-window";
import { SettingsWindow } from "./settings-window";
import { windowAt } from "./window-address";

export const AddressedWindow = () => {
  const shown = windowAt(useLocation());
  const close = useLeaveWindow();
  switch (shown?.kind) {
    case "chat":
      return <AddressedChat onClose={close} />;
    case "news":
      return <NewsWindow onClose={close} />;
    case "settings":
      return <SettingsWindow key={shown.part} opensAt={shown.part} onClose={close} />;
    case "prizes":
      return <AskedPrizes next={shown.next} onClose={close} />;
    default:
      return null;
  }
};

const AskedPrizes = ({ next, onClose }: { next: string; onClose: () => void }) => {
  const navigate = useNavigate();
  const { status } = useIdentitySession();
  const requestSignIn = useRequestSignIn();
  useEffect(() => {
    if (status === "anonymous") requestSignIn();
  }, [status, requestSignIn]);
  return <PrizeWalletWindow onLinked={() => navigate(next, { replace: true })} onClose={onClose} />;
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
