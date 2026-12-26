import { Fragment } from "react";

import { useAccountsLeft } from "@/hooks/context/identity-session";

import { useIsHeldAtTheGate } from "../gate/crossing";
import { isPlaceAddress } from "../places-route";
import { AboutOverPlaces } from "./about-window";
import { AddressedWindow } from "./addressed-window";
import { useInboxClosedOffPlaces } from "./inbox-open";
import { InboxOverPlaces } from "./inbox-window";
import { LauncherChat } from "./launcher-chat";
import { usePageBeneath } from "./page-beneath";
import { WalletAlert } from "./wallet-alert";

const OverPlaces = () => {
  const isHeld = useIsHeldAtTheGate();
  const isPlace = isPlaceAddress(usePageBeneath().pathname) || isHeld;
  useInboxClosedOffPlaces(isPlace);
  return (
    isPlace && (
      <>
        <LauncherChat />
        <AboutOverPlaces />
        <InboxOverPlaces />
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
