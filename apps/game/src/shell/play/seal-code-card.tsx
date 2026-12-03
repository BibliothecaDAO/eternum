import { useEffect, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";

import { Icon } from "@/ui/design-system/icon";
import { AppButton, AppField, AppNotice } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { REFERRALS_WORDS, SEAL_CODE_WORDS } from "@/ui/design-system/kit/words";
import { RedeemedReveal } from "@/ui/features/frontier/shop/reward-reveal";
import type { RedeemCodeKind } from "@realms-world/identity";

import { useDirectory } from "../herald";
import { questBonusOf } from "../season";
import { chooseSeason } from "../season-pick";
import { heldLineOf, useRedeemSealCode, useSealCode } from "./seal-code";

const prefilledCode = (search: string): string => new URLSearchParams(search).get("code")?.trim() ?? "";

export const SealCodeCard = ({
  owner,
  compact = false,
  embedded = false,
  friend = false,
}: {
  owner: string | null;
  compact?: boolean;
  embedded?: boolean;
  friend?: boolean;
}) => {
  const { search } = useLocation();
  const initialCode = prefilledCode(search);
  const held = useSealCode(owner);
  const [granted, setGranted] = useState<RedeemCodeKind | null>(null);
  const questBonus = questBonusOf(chooseSeason(useDirectory().data?.games ?? [], true))?.full ?? null;
  if (held.isError) return <ServiceFailure service="season" error={held.error} retry={() => void held.refetch()} />;
  if (!held.data) return null;
  const heldLine = heldLineOf(held.data);
  const form = { owner, initialCode, onGranted: setGranted };
  return (
    <>
      {friend ? (
        <RedeemForm {...form} label={REFERRALS_WORDS.friendCode} />
      ) : compact ? (
        <CompactSealDisclosure heldLine={heldLine} form={form} />
      ) : embedded ? (
        <EmbeddedSealCard heldLine={heldLine} form={form} />
      ) : (
        <section data-seal-code={heldLine ? "held" : "open"} className="app-well w-full gap-3 p-4 text-left">
          <SealHeading heldLine={heldLine} />
          <RedeemForm {...form} />
        </section>
      )}
      {granted && (
        <RedeemedReveal granted={granted} questBonusPercent={questBonus} onCollect={() => setGranted(null)} />
      )}
    </>
  );
};

type RedeemFormProps = {
  owner: string | null;
  initialCode: string;
  onGranted: (kind: RedeemCodeKind) => void;
  label?: string;
};

const EmbeddedSealCard = ({ heldLine, form }: { heldLine: string | null; form: RedeemFormProps }) => (
  <section
    data-seal-code={heldLine ? "held" : "open"}
    className="app-well shop-code-well w-full gap-2.5 p-3.5 text-left"
  >
    <span className="flex items-center gap-2.5">
      <Icon name="final-seal" size={28} />
      <span className="flex flex-col">
        <span className="text-app-strong text-app-ink">
          {heldLine ? SEAL_CODE_WORDS.held : SEAL_CODE_WORDS.haveCode}
        </span>
        {heldLine && <span className="text-app-label text-app-muted">{heldLine}</span>}
      </span>
    </span>
    <RedeemForm {...form} />
  </section>
);

const CompactSealDisclosure = ({ heldLine, form }: { heldLine: string | null; form: RedeemFormProps }) => {
  const { initialCode } = form;
  const [expanded, setExpanded] = useState(initialCode !== "");
  useEffect(() => {
    if (initialCode !== "") setExpanded(true);
  }, [initialCode]);
  return (
    <div data-seal-code={heldLine ? "held" : "open"} className="seal-disclosure">
      {heldLine && (
        <div className="seal-disclosure__held">
          <Icon name="final-seal" size={24} />
          <div className="seal-disclosure__held-text">
            <span className="text-app-strong text-app-ink">{SEAL_CODE_WORDS.held}</span>
            <span className="text-app-label text-app-muted">{heldLine}</span>
          </div>
        </div>
      )}
      <button
        type="button"
        className="seal-disclosure__toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((open) => !open)}
      >
        <span className="seal-disclosure__lead">
          <Icon name="final-seal" size={22} />
          <span className="text-app-label text-app-ink">{SEAL_CODE_WORDS.haveCode}</span>
        </span>
        <span className="seal-disclosure__action">{SEAL_CODE_WORDS.redeem}</span>
      </button>
      {expanded && (
        <div className="seal-disclosure__body">
          <p className="text-app-label text-app-muted">{SEAL_CODE_WORDS.line}</p>
          <RedeemForm {...form} />
        </div>
      )}
    </div>
  );
};

const SealHeading = ({ heldLine }: { heldLine: string | null }) => (
  <span className="flex items-center gap-3">
    <Icon name="final-seal" size={48} />
    <span className="flex flex-col">
      <span className="text-app-heading text-app-ink">{heldLine ? SEAL_CODE_WORDS.held : SEAL_CODE_WORDS.title}</span>
      <span className="text-app-label text-app-muted">{heldLine ?? SEAL_CODE_WORDS.line}</span>
    </span>
  </span>
);

const RedeemForm = ({ owner, initialCode, onGranted, label = SEAL_CODE_WORDS.label }: RedeemFormProps) => {
  const { redeem, code, typeCode, apply, refusalLine, notice } = useRedeemSealCode(owner, { initialCode, onGranted });
  useEffect(() => {
    if (initialCode !== "") typeCode(initialCode);
  }, [initialCode, typeCode]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    apply();
  };
  return (
    <form className="flex flex-col gap-2" onSubmit={submit}>
      <span className="flex items-end gap-2">
        <span className="min-w-0 flex-1">
          <AppField
            label={label}
            placeholder={SEAL_CODE_WORDS.placeholder}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            value={code}
            error={refusalLine}
            onChange={(event) => typeCode(event.target.value)}
          />
        </span>
        <AppButton
          kind="secondary"
          type="submit"
          disabled={code.trim() === ""}
          busy={redeem.isPending ? SEAL_CODE_WORDS.redeeming : undefined}
        >
          {SEAL_CODE_WORDS.redeem}
        </AppButton>
      </span>
      {notice && <AppNotice tone="good" icon={notice.icon} line={notice.line} />}
      {redeem.isError && !refusalLine && <ServiceFailure service="season" error={redeem.error} retry={apply} />}
    </form>
  );
};
