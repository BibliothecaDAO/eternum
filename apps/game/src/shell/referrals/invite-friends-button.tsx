import { AppButton } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { REFERRALS_PATH } from "./referrals-route";

export const InviteFriendsButton = ({ className }: { className?: string }) => (
  <AppButton kind="secondary" size="md" icon="people" to={REFERRALS_PATH} className={className}>
    {words.referrals.invite}
  </AppButton>
);
