import { Fragment } from "react";

import { useAccountsLeft } from "@/hooks/context/identity-session";

import { isPlaceAddress } from "../places-route";
import { AboutOverPlaces } from "./about-window";
import { AddressedWindow } from "./addressed-window";
import { useInboxClosedOffPlaces } from "./inbox-open";
import { LauncherChat } from "./launcher-chat";
import { usePageBeneath } from "./page-beneath";
import { WalletAlert } from "./wallet-alert";

const OverPlaces = () => {
  const isPlace = isPlaceAddress(usePageBeneath().pathname);
  useInboxClosedOffPlaces(isPlace);
  return (
    isPlace && (
      <>
        <LauncherChat />
        <AboutOverPlaces />
      </>
    )
  );
};

export const AccountWindows = () => (
  <Fragment key={useAccountsLeft()}>
    <OverPlaces />
    <AddressedWindow />
    <WalletAlert />
  </Fragment>
);
