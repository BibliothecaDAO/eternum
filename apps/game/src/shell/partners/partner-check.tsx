import { type ComponentType, Suspense, useEffect, useState } from "react";
import { lazyComponent } from "@/utils/lazy-component";
import { useQuery } from "@tanstack/react-query";
import type { Partner } from "@realms-world/identity";

import { identityClient, useIdentitySession } from "@/hooks/context/identity-session";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";
import { StandingPopup } from "@/ui/features/frontier/popups/standing-popup";
import type { StandingPopup as PopupContent } from "@/ui/features/frontier/popups/standing-popup-screen";

import { useStandingPrompt } from "../standing-prompts";

export const PARTNER_MARKS = { "clash-of-coins": "brand-clash-of-coins" } as const satisfies Record<
  Partner,
  IconMeaning
>;

const PartnerWalletProof = lazyComponent(() => import("./partner-wallet-proof"), "default");

export type PartnerCheckStep =
  | "ask"
  | "connecting"
  | "signing"
  | "checking"
  | "verified"
  | "notListed"
  | "taken"
  | "unproven"
  | "declined"
  | "failed";

const WAITING: readonly PartnerCheckStep[] = ["connecting", "signing", "checking"];

export const partnersKey = (owner: string) => ["accountPartners", owner] as const;

export const usePartners = (owner: string | null) => {
  const read = useQuery({
    queryKey: partnersKey(owner ?? ""),
    queryFn: () => identityClient.accountPartners(),
    enabled: owner !== null,
  });
  return read.data ?? { privyAppId: null, partners: [] };
};

export const PartnerMark = ({ partner, size }: { partner: Partner; size: number }) => (
  <Icon name={PARTNER_MARKS[partner]} size={size} />
);

interface CardView {
  title: string;
  line: string;
  medal: IconMeaning | "partner";
  action: string | null;
  dismiss: string;
}

const cardViewOf = (partner: Partner, step: PartnerCheckStep): CardView => {
  const say = words.partnerCheck;
  const asking = { title: say.title(partner), medal: "partner" as const, dismiss: say.notNow };
  switch (step) {
    case "ask":
      return { ...asking, line: say.line(partner), action: say.check };
    case "connecting":
      return { ...asking, line: say.connecting, action: say.check, dismiss: say.cancel };
    case "signing":
      return { ...asking, line: say.sign, medal: "edit", action: say.check, dismiss: say.cancel };
    case "checking":
      return { ...asking, line: say.checking(partner), medal: "search", action: say.check, dismiss: say.cancel };
    case "verified":
      return {
        title: say.verifiedTitle(partner),
        line: say.verifiedLine(partner),
        medal: "check",
        action: null,
        dismiss: say.ok,
      };
    case "notListed":
      return {
        title: say.notListedTitle,
        line: say.notListedLine(partner),
        medal: "warning",
        action: say.tryAnother,
        dismiss: say.close,
      };
    case "taken":
      return {
        title: say.takenTitle,
        line: say.takenLine,
        medal: "warning",
        action: say.tryAnother,
        dismiss: say.close,
      };
    case "unproven":
      return {
        title: say.unprovenTitle,
        line: say.unprovenLine,
        medal: "warning",
        action: say.tryAnother,
        dismiss: say.close,
      };
    case "declined":
      return { ...asking, line: say.declined, medal: "edit", action: say.tryAgain };
    case "failed":
      return { ...asking, line: say.failed, medal: "network-off", action: say.tryAgain };
  }
};

export const PartnerCheckCard = ({
  partner,
  step,
  onCheck,
  onClose,
  Card,
}: {
  Card: ComponentType<PopupContent>;
  partner: Partner;
  step: PartnerCheckStep;
  onCheck: () => void;
  onClose: () => void;
}) => {
  const view = cardViewOf(partner, step);
  const waiting = WAITING.includes(step);
  return (
    <Card
      prompt="partner-check"
      title={view.title}
      painting="season-citadel"
      focus={[0.5, 0.3]}
      medal={view.medal === "partner" ? PARTNER_MARKS[partner] : view.medal}
      close={onClose}
      dismiss={view.dismiss}
      lines={[{ text: view.line }]}
      action={
        view.action === null
          ? undefined
          : { label: view.action, busy: waiting ? view.action : undefined, press: onCheck }
      }
    />
  );
};

export const PartnerCheckFlow = ({
  partner,
  privyAppId,
  opening,
  onClose,
  Card,
}: {
  Card: ComponentType<PopupContent>;
  partner: Partner;
  privyAppId: string | null;
  opening: PartnerCheckStep;
  onClose: () => void;
}) => {
  const [step, setStep] = useState<PartnerCheckStep>(
    privyAppId === null && WAITING.includes(opening) ? "failed" : opening,
  );
  const [attempt, setAttempt] = useState(0);
  const check = () => {
    if (step === "verified") return onClose();
    setAttempt((count) => count + 1);
    setStep(privyAppId ? "connecting" : "failed");
  };
  return (
    <>
      <PartnerCheckCard Card={Card} partner={partner} step={step} onCheck={check} onClose={onClose} />
      {privyAppId && WAITING.includes(step) && (
        <Suspense fallback={null}>
          <PartnerWalletProof key={attempt} partner={partner} privyAppId={privyAppId} onStep={setStep} />
        </Suspense>
      )}
    </>
  );
};

export const PartnerCheckPopup = ({ clear }: { clear: boolean }) => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? identity.session.user.realmsId : null;
  const { privyAppId, partners } = usePartners(owner);
  const invited = partners.find((each) => each.invited && each.tag === null)?.partner;
  const [asked, setAsked] = useState<Partner | null>(null);
  const partner = asked ?? invited ?? null;
  const prompt = useStandingPrompt("partner-check", clear && partner !== null);
  useEffect(() => {
    if (prompt.open && partner !== null) setAsked(partner);
  }, [prompt.open, partner]);
  if (!prompt.open || partner === null) return null;
  return (
    <PartnerCheckFlow
      Card={StandingPopup}
      partner={partner}
      privyAppId={privyAppId}
      opening="ask"
      onClose={prompt.close}
    />
  );
};
