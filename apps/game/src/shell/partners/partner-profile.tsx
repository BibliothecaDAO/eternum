import { useState } from "react";
import type { AccountPartner, Partner } from "@realms-world/identity";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { shortAddress } from "@/ui/design-system/kit/address";
import { AppButton, AppChip, AppPanel, AppRow } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";
import { StandingPopupCard } from "@/ui/features/frontier/standing-popup-card";

import { PartnerCheckFlow, PartnerMark, usePartners } from "./partner-check";

const PartnerPlayer = ({ partner }: { partner: Partner }) => (
  <span className="inline-flex items-center gap-1.5">
    <PartnerMark partner={partner} size={18} />
    {words.partnerCheck.player}
  </span>
);

export const PartnerBadges = ({ partners }: { partners: readonly AccountPartner[] }) => {
  const tagged = partners.filter((each) => each.tag !== null);
  if (tagged.length === 0) return null;
  return (
    <span className="flex flex-wrap justify-center gap-1.5" data-partner-badges>
      {tagged.map(({ partner }) => (
        <AppChip key={partner} tone="gold">
          <PartnerPlayer partner={partner} />
        </AppChip>
      ))}
    </span>
  );
};

export const PartnerRows = ({
  partners,
  onCheck,
}: {
  partners: readonly AccountPartner[];
  onCheck: (partner: Partner) => void;
}) =>
  partners.length === 0 ? null : (
    <AppPanel flush>
      {partners.map(({ partner, tag }) => (
        <AppRow
          key={partner}
          lead={<PartnerMark partner={partner} size={32} />}
          title={<span className="capitalize">{words.partnerCheck.player}</span>}
          detail={
            tag ? (
              words.partnerCheck.verified(shortAddress(tag.wallet))
            ) : (
              <PartnerRowCheck partner={partner} onCheck={onCheck} />
            )
          }
        />
      ))}
    </AppPanel>
  );

const PartnerRowCheck = ({ partner, onCheck }: { partner: Partner; onCheck: (partner: Partner) => void }) => (
  <span className="flex flex-col items-start gap-2">
    {words.partnerCheck.line(partner)}
    <span data-partner-check={partner}>
      <AppButton kind="secondary" onClick={() => onCheck(partner)}>
        {words.partnerCheck.check}
      </AppButton>
    </span>
  </span>
);

export const ProfilePartnerRows = ({ owner }: { owner: string }) => {
  const { privyAppId, partners } = usePartners(owner);
  const [checking, setChecking] = useState<Partner | null>(null);
  return (
    <>
      <PartnerRows partners={partners} onCheck={setChecking} />
      {checking && (
        <PartnerCheckFlow
          Card={StandingPopupCard}
          partner={checking}
          privyAppId={privyAppId}
          opening="connecting"
          onClose={() => setChecking(null)}
        />
      )}
    </>
  );
};

export const OwnPartnerBadges = () => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? identity.session.user.realmsId : null;
  return <PartnerBadges partners={usePartners(owner).partners} />;
};
