import "./partner-check.css";

import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { AccountPartner, Partner } from "@realms-world/identity";

import { identityClient, useIdentitySession } from "@/hooks/context/identity-session";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { StandingPopupCard } from "@/ui/features/frontier/standing-popup-card";

import { useStandingPrompt } from "../standing-prompts";

const PARTNER_MARKS = { "clash-of-coins": null } as const satisfies Record<Partner, IconMeaning | null>;

const PartnerWalletProof = lazy(() => import("./partner-wallet-proof"));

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

const hasMark = (partner: AccountPartner) => PARTNER_MARKS[partner.partner] !== null;

export const usePartners = (owner: string | null) => {
  const read = useQuery({
    queryKey: partnersKey(owner ?? ""),
    queryFn: () => identityClient.accountPartners(),
    enabled: owner !== null,
  });
  return read.data
    ? { privyAppId: read.data.privyAppId, partners: read.data.partners.filter(hasMark) }
    : { privyAppId: null, partners: [] };
};

export const PartnerMark = ({ partner, size }: { partner: Partner; size: number }) => {
  const mark: IconMeaning | null = PARTNER_MARKS[partner];
  return mark ? (
    <Icon name={mark} size={size} />
  ) : (
    <span className="partner-mark-slot" style={{ width: size, height: size }} data-partner-mark-slot={partner} />
  );
};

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
}: {
  partner: Partner;
  step: PartnerCheckStep;
  onCheck: () => void;
  onClose: () => void;
}) => {
  const view = cardViewOf(partner, step);
  const waiting = WAITING.includes(step);
  return (
    <StandingPopupCard
      prompt="partner-check"
      title={view.title}
      painting="season-citadel"
      focus="center 30%"
      medal={view.medal === "partner" ? <PartnerMark partner={partner} size={52} /> : view.medal}
      close={onClose}
      dismiss={view.dismiss}
      lines={<span data-partner-check-line={step}>{view.line}</span>}
      action={
        view.action && (
          <HudButton kind="primary" busy={waiting ? view.action : undefined} onClick={onCheck}>
            {view.action}
          </HudButton>
        )
      }
    />
  );
};

export const PartnerCheckFlow = ({
  partner,
  privyAppId,
  opening,
  onClose,
}: {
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
      <PartnerCheckCard partner={partner} step={step} onCheck={check} onClose={onClose} />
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
  return <PartnerCheckFlow partner={partner} privyAppId={privyAppId} opening="ask" onClose={prompt.close} />;
};
