import "./referral-codes.css";

import { useCopy } from "@/hooks/use-copy";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { AppButton, AppNotice } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { SealCodeCard } from "../play/seal-code-card";
import { useInviteClaimOpen, useJoinedShare, useOwnInvite } from "../share/own-shares";

export const ReferralCodes = () => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? identity.session.user.realmsId : null;
  const { code } = useOwnInvite();
  const open = useInviteClaimOpen();
  const joined = useJoinedShare();
  const { copy, copied } = useCopy<"code">();
  return (
    <div className="flex flex-col gap-3" data-referral-codes>
      {code !== undefined && (
        <div className="referrals__code" data-referrals-code={code}>
          <span className="text-app-label text-app-muted">{words.referrals.yourCode}</span>
          <b className="text-app-strong text-app-ink">{code}</b>
          <AppButton kind="secondary" icon="copy" onClick={() => copy("code", code)}>
            {copied("code") ? words.shop.copied : words.shop.copyCode}
          </AppButton>
        </div>
      )}
      {open !== false && open !== undefined && (
        <div data-friend-code>
          <SealCodeCard owner={owner} friend />
        </div>
      )}
      {open === false && joined.status === "ready" && joined.joined !== null && (
        <AppNotice tone="good" icon="people" line={words.sealCode.joinedInvite(joined.joined.name)} />
      )}
    </div>
  );
};
