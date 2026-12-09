import { useNavigate } from "react-router-dom";

import { type InvitePopupAsk, useInvitePopup } from "@/shell/referrals/invite-ask";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

import { StandingPopupCard } from "./standing-popup-card";

export const InvitePopup = ({ clear }: { clear: boolean }) => {
  const ask = useInvitePopup(clear);
  return ask && <InvitePopupCard ask={ask} />;
};

export const InvitePopupCard = ({ ask }: { ask: InvitePopupAsk }) => {
  const navigate = useNavigate();
  return (
    <StandingPopupCard
      prompt="invite-popup"
      title={words.invitePopupTitle}
      painting="season-citadel"
      focus="center 30%"
      medal="fragment"
      notNow={ask.close}
      lines={<span>{words.referrals.reward}</span>}
      action={
        <HudButton
          kind="primary"
          icon="people"
          onClick={() => {
            ask.close();
            navigate(REFERRALS_PATH);
          }}
        >
          {words.referrals.invite}
        </HudButton>
      }
    />
  );
};
