import { useNavigate } from "react-router-dom";

import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { REFERRALS_WORDS } from "@/ui/design-system/kit/words";

export const InviteFriends = () => {
  const navigate = useNavigate();
  return (
    <section aria-label={REFERRALS_WORDS.invite} className="flex flex-col gap-2">
      <span className="text-hud-label text-hud-gold">{REFERRALS_WORDS.reward}</span>
      <HudButton kind="secondary" size="sm" icon="people" onClick={() => navigate(REFERRALS_PATH)}>
        {REFERRALS_WORDS.invite}
      </HudButton>
    </section>
  );
};
