import { useNavigate } from "react-router-dom";

import { type InvitePopupAsk, useInvitePopup } from "@/shell/referrals/invite-ask";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { words } from "@/ui/design-system/kit/words";

import { MessageCard } from "@/launcher/windows/message-card";

export const InvitePopup = ({ clear }: { clear: boolean }) => {
  const ask = useInvitePopup(clear);
  return ask && <InvitePopupCard ask={ask} />;
};

export const InvitePopupCard = ({ ask }: { ask: InvitePopupAsk }) => {
  const navigate = useNavigate();
  return (
    <MessageCard
      name="invite-popup"
      title={words.invitePopupTitle}
      painting="season-citadel"
      focus={[0.5, 0.3]}
      medal="fragment"
      close={ask.close}
      lines={[{ text: words.referrals.reward }]}
      action={{
        label: words.referrals.invite,
        icon: "people",
        press: () => {
          ask.close();
          navigate(REFERRALS_PATH);
        },
      }}
    />
  );
};
