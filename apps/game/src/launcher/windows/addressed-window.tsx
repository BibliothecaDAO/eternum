import { Suspense, useEffect } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { lazyComponent } from "@/utils/lazy-component";

import { readNewestNote } from "./inbox-open";
import { AddressedChat } from "./launcher-chat";
import { useLeaveWindow } from "./leave-window";
import { PrizeWalletWindow } from "./prize-wallet-window";
import { windowAt } from "./window-address";

const ReadingWindow = lazyComponent(() => import("./reading-window"), "ReadingWindow");
const SettingsWindow = lazyComponent(() => import("./settings-window"), "SettingsWindow");

export const AddressedWindow = () => {
  const shown = windowAt(useLocation());
  const close = useLeaveWindow();
  switch (shown?.kind) {
    case "chat":
      return <AddressedChat onClose={close} />;
    case "news":
      return <OpensNews />;
    case "reading":
      return (
        <Suspense fallback={null}>
          <ReadingWindow key={shown.page} opensAt={shown.page} onClose={close} />
        </Suspense>
      );
    case "settings":
      return (
        <Suspense fallback={null}>
          <SettingsWindow key={shown.fold} opensAt={shown.fold} onClose={close} />
        </Suspense>
      );
    case "prizes":
      return <AskedPrizes next={shown.next} onClose={close} />;
    default:
      return null;
  }
};

const OpensNews = () => {
  useEffect(readNewestNote, []);
  return <Navigate to="/" replace />;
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
