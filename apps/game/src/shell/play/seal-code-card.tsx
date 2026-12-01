import { useEffect, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";

import { Icon } from "@/ui/design-system/icon";
import { shopPackMeaning } from "@/ui/design-system/domain-icon-meaning";
import { AppButton, AppField, AppNotice } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { SEAL_CODE_WORDS } from "@/ui/design-system/kit/words";
import { RedeemedReveal } from "@/ui/features/frontier/shop/reward-reveal";
import type { RedeemCodeKind } from "@realms-world/identity";

import { useRedeemSealCode, useSealCode } from "./seal-code";

const prefilledCode = (search: string): string => new URLSearchParams(search).get("code")?.trim() ?? "";

export const SealCodeCard = ({
  owner,
  compact = false,
  embedded = false,
}: {
  owner: string | null;
  compact?: boolean;
  embedded?: boolean;
}) => {
  const { search } = useLocation();
  const initialCode = prefilledCode(search);
  const held = useSealCode(owner);
  const [granted, setGranted] = useState<RedeemCodeKind | null>(null);
  if (held.isError) return <ServiceFailure service="season" error={held.error} retry={() => void held.refetch()} />;
  if (!held.data) return null;
  const form = { owner, initialCode, onGranted: setGranted };
  return (
    <>
      {compact ? (
        <CompactSealDisclosure held={held.data.held} form={form} />
      ) : embedded ? (
        <EmbeddedSealCard held={held.data.held} form={form} />
      ) : (
        <section data-seal-code={held.data.held ? "held" : "open"} className="app-well w-full gap-3 p-4 text-left">
          <SealHeading held={held.data.held} />
          {!held.data.held && <RedeemForm {...form} />}
        </section>
      )}
      {granted && <RedeemedReveal granted={granted} onCollect={() => setGranted(null)} />}
    </>
  );
};

type RedeemFormProps = {
  owner: string | null;
  initialCode: string;
  onGranted: (kind: RedeemCodeKind) => void;
};

const EmbeddedSealCard = ({ held, form }: { held: boolean; form: RedeemFormProps }) => (
  <section data-seal-code={held ? "held" : "open"} className="app-well shop-code-well w-full gap-2.5 p-3.5 text-left">
    <span className="flex items-center gap-2.5">
      <Icon name="final-seal" size={28} />
      <span className="flex flex-col">
        <span className="text-app-strong text-app-ink">{held ? SEAL_CODE_WORDS.held : SEAL_CODE_WORDS.haveCode}</span>
        {held && <span className="text-app-label text-app-muted">{SEAL_CODE_WORDS.heldLine}</span>}
      </span>
    </span>
    {!held && <RedeemForm {...form} />}
  </section>
);

const CompactSealDisclosure = ({ held, form }: { held: boolean; form: RedeemFormProps }) => {
  const { initialCode } = form;
  const [expanded, setExpanded] = useState(initialCode !== "");
  useEffect(() => {
    if (initialCode !== "") setExpanded(true);
  }, [initialCode]);
  if (held)
    return (
      <div data-seal-code="held" className="seal-disclosure seal-disclosure--held">
        <Icon name="final-seal" size={24} />
        <div className="seal-disclosure__held-text">
          <span className="text-app-strong text-app-ink">{SEAL_CODE_WORDS.held}</span>
          <span className="text-app-label text-app-muted">{SEAL_CODE_WORDS.heldLine}</span>
        </div>
      </div>
    );
  return (
    <div data-seal-code="open" className="seal-disclosure">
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

const SealHeading = ({ held }: { held: boolean }) => (
  <span className="flex items-center gap-3">
    <Icon name="final-seal" size={48} />
    <span className="flex flex-col">
      <span className="text-app-heading text-app-ink">{held ? SEAL_CODE_WORDS.held : SEAL_CODE_WORDS.title}</span>
      <span className="text-app-label text-app-muted">{held ? SEAL_CODE_WORDS.heldLine : SEAL_CODE_WORDS.line}</span>
    </span>
  </span>
);

const RedeemForm = ({ owner, initialCode, onGranted }: RedeemFormProps) => {
  const [code, setCode] = useState(initialCode);
  const { redeem, refusalLine, grantedLine } = useRedeemSealCode(owner, onGranted);
  const { reset } = redeem;
  useEffect(() => {
    if (initialCode !== "") {
      setCode(initialCode);
      reset();
    }
  }, [initialCode, reset]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    redeem.mutate(code);
  };
  return (
    <form className="flex flex-col gap-2" onSubmit={submit}>
      <span className="flex items-end gap-2">
        <span className="min-w-0 flex-1">
          <AppField
            label={SEAL_CODE_WORDS.label}
            placeholder={SEAL_CODE_WORDS.placeholder}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            value={code}
            error={refusalLine}
            onChange={(event) => {
              setCode(event.target.value);
              reset();
            }}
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
      {grantedLine && <AppNotice tone="good" icon={shopPackMeaning("Welcome")} line={grantedLine} />}
      {redeem.isError && !refusalLine && (
        <ServiceFailure service="season" error={redeem.error} retry={() => redeem.mutate(code)} />
      )}
    </form>
  );
};
