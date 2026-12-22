import { words } from "@/ui/design-system/kit/words";
import { Icon as SemanticIcon, type IconMeaning } from "@/ui/design-system/icon";
import {
  IdentityRequestError,
  isSameStarknetAddress,
  type NewPasskey,
  type SignInOptions,
} from "@realms-world/identity";
import { useQueryClient } from "@tanstack/react-query";
import { PAYOUT_WALLET_CHANGE_SECONDS } from "@realms-world/value-ledger/payout-wallet";
import { Suspense, useState } from "react";
import { lazyComponent } from "@/utils/lazy-component";

import { noteDefaultWallet, useDefaultWallet } from "@/hooks/context/default-wallet";
import { readWalletEscapeAgain } from "@/hooks/context/wallet-escape";
import { useCopy } from "@/hooks/use-copy";
import {
  identityClient,
  identityUsername,
  useIdentitySession,
  useIdentitySessionStore,
} from "@/hooks/context/identity-session";
import { shortAddress } from "@/ui/design-system/kit/address";
import { AppButton, AppChip, AppChoice, AppNotice } from "@/ui/design-system/kit/app-elements";

import { cn } from "@/ui/design-system/atoms/lib/utils";
import { failureSentence } from "@/ui/modules/identity/identity-failures";
import { createPasskey } from "@/ui/modules/identity/passkey";

import { opensThirdPartySignIn } from "@/runtime/distribution-channel";
import { IS_MOBILE } from "@/ui/config";
import { l2Provider } from "@/runtime/l2-rpc";

import { Loading } from "../loading";
import { EmailCodeBoxes, useEmailCode } from "./email-code";
import { invalidateWalletBalances } from "../value/token-balance";
import { WalletUnread } from "@/shell/value/wallet-unread";
import { RealmsWalletFunds } from "./realms-wallet-funds";
import { AddressHoldings } from "./wallet-holdings";
import { STARKNET_WALLET_NAMES, WALLET_TO_GET } from "@/ui/modules/identity/starknet-wallets";
import { RealmsWalletRecovery, RecoverStart } from "./realms-wallet-recovery";
import type { SeasonRewardState } from "../value/season-reward-context";
import { PayoutWalletRewardBanner } from "../value/season-reward-surfaces";

const WalletPicker = lazyComponent(() => import("@/shell/value/wallet-actions"), "WalletPicker");

/**
 * A wallet change waiting for its code: linking the wallet just proven, unlinking, making the account's default wallet
 * its payout wallet (a sign-in minutes old needs none: CreateWallet), or starting its recovery with a new passkey.
 */
type Change =
  | { kind: "link"; proof: SignInOptions }
  | { kind: "unlink" }
  /** The passkey just made, which the server keeps only once the code lets the wallet in; none when it has one. */
  | { kind: "default"; passkey: NewPasskey | undefined }
  | { kind: "recover"; passkey: NewPasskey };

type Step =
  | { kind: "linked" }
  | { kind: "choose" }
  | { kind: "pick" }
  | { kind: "recover" }
  | { kind: "code"; change: Change };

export const PayoutWalletPanel = ({
  wallet,
  email,
  reward = null,
  onChanged,
}: {
  /** The linked wallet's address; null when the account has none. */
  wallet: string | null;
  email: string;
  reward?: SeasonRewardState | null;
  onChanged: () => void;
}) => {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>(wallet === null ? { kind: "choose" } : { kind: "linked" });
  const { wallet: defaultWallet, failed: walletUnread, retry: readWalletAgain } = useDefaultWallet();
  const isDefault = wallet !== null && !!defaultWallet && isSameStarknetAddress(wallet, defaultWallet.address);
  const changed = () => {
    setStep({ kind: "linked" });
    void invalidateWalletBalances(queryClient);
    onChanged();
  };
  const recover = () => setStep({ kind: "recover" });
  // A recovery changes no payout wallet: it ends back on the wallet, which reads the escape it started from the chain.
  const backToWallet = () => {
    if (defaultWallet) void readWalletEscapeAgain(defaultWallet.address);
    setStep(wallet === null ? { kind: "choose" } : { kind: "linked" });
  };
  const body = () => {
    if (step.kind === "recover" && defaultWallet)
      return (
        <RecoverStart
          replacing={defaultWallet.credentialId}
          onPasskey={(passkey) => setStep({ kind: "code", change: { kind: "recover", passkey } })}
          onCancel={backToWallet}
        />
      );
    if (step.kind === "code" && step.change.kind === "recover")
      return <CodeStep change={step.change} email={email} onDone={backToWallet} />;
    if (step.kind === "linked" && wallet !== null)
      return (
        <Linked
          address={wallet}
          isDefault={isDefault}
          reward={reward}
          onReplace={() => setStep({ kind: "choose" })}
          onUnlink={() => setStep({ kind: "code", change: { kind: "unlink" } })}
          onRecover={recover}
        />
      );
    return <Linking step={step} email={email} onStep={setStep} onChanged={changed} />;
  };
  return (
    <div className="flex flex-col gap-4" data-payout-wallet={wallet === null ? "none" : "linked"}>
      {step.kind === "code" && step.change.kind === "unlink" && (
        <p className="text-app-heading text-app-ink">{words.wallet.unlinkTitle}</p>
      )}
      {walletUnread && <WalletUnread onRetry={readWalletAgain} />}
      {wallet === null && reward?.status === "waiting" && step.kind === "choose" && (
        <PayoutWalletRewardBanner reward={reward} />
      )}
      {body()}
      {defaultWallet && !isDefault && (step.kind === "linked" || step.kind === "choose") && (
        <RealmsWallet address={defaultWallet.address} onRecover={recover} />
      )}
    </div>
  );
};

/** The Realms wallet while payouts go elsewhere: it keeps what it holds, its Send and its recovery. */
const RealmsWallet = ({ address, onRecover }: { address: string; onRecover: () => void }) => (
  <>
    <WalletCard address={address} name={words.wallet.realmsWallet} chip={null} />
    <RealmsWalletFunds address={address} />
    <RealmsWalletRecovery address={address} onRecover={onRecover} />
  </>
);

const Linking = ({
  step,
  email,
  onStep,
  onChanged,
}: {
  step: Step;
  email: string;
  onStep: (step: Step) => void;
  onChanged: () => void;
}) => {
  const pick = (proof: SignInOptions) => onStep({ kind: "code", change: { kind: "link", proof } });
  switch (step.kind) {
    case "code":
      return <CodeStep change={step.change} email={email} onDone={onChanged} />;
    case "pick":
      return (
        <>
          <Track at={0} />
          <Suspense fallback={<Loading />}>
            <WalletPicker onProof={pick} />
          </Suspense>
        </>
      );
    default:
      return <Choose onStep={onStep} onChanged={onChanged} />;
  }
};

const Choose = ({ onStep, onChanged }: { onStep: (step: Step) => void; onChanged: () => void }) => (
  <>
    <PrizesGoHere />
    <CreateWallet
      onCreated={onChanged}
      onCodeNeeded={(passkey) => onStep({ kind: "code", change: { kind: "default", passkey } })}
    />
    {opensThirdPartySignIn() && (
      <>
        {!IS_MOBILE && (
          <AppChoice
            icon={WALLET_TO_GET.icon}
            title={words.wallet.getWallet(WALLET_TO_GET.name)}
            detail={words.wallet.brambleLine}
            onClick={() => window.open(WALLET_TO_GET.site, "_blank", "noopener,noreferrer")}
          />
        )}
        <AppChoice
          icon="backpack"
          title={words.wallet.haveOne}
          detail={STARKNET_WALLET_NAMES}
          onClick={() => onStep({ kind: "pick" })}
        />
      </>
    )}
  </>
);

/**
 * Create my wallet: a passkey made on this device (or the one the account made before), then the wallet written as the
 * payout wallet. A sign-in more than minutes old is asked for an emailed code first (`onCodeNeeded`), as any wallet
 * change is.
 */
const CreateWallet = ({
  onCreated,
  onCodeNeeded,
}: {
  onCreated: () => void;
  onCodeNeeded: (passkey: NewPasskey | undefined) => void;
}) => {
  const identity = useIdentitySession();
  const { wallet: existing } = useDefaultWallet();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (identity.status !== "signed-in") return null;
  const { session } = identity;
  // Until the account's wallet is known, no passkey is made: one that already has a wallet would get a useless one.
  const unknown = existing === undefined;
  const { realmsId, email } = session.user;
  const create = async () => {
    setBusy(true);
    setError(null);
    let passkey: NewPasskey | undefined;
    try {
      passkey = existing
        ? undefined
        : await createPasskey({ realmsId, email, name: identityUsername(session) ?? email });
      noteDefaultWallet(realmsId, await identityClient.createDefaultWallet({ passkey }));
      onCreated();
    } catch (cause) {
      if (cause instanceof IdentityRequestError && cause.code === "CODE_REQUIRED") onCodeNeeded(passkey);
      else setError(failureSentence("wallet", cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2.5">
      <AppButton
        kind="primary"
        icon="lock"
        disabled={unknown}
        busy={busy ? words.wallet.confirmPasskey : undefined}
        onClick={create}
      >
        {words.wallet.createWallet}
      </AppButton>
      <p className="text-app-body text-app-muted">{words.wallet.createLine}</p>
      {error && <p className="text-app-body text-app-bad">{error}</p>}
    </div>
  );
};

/** The recovery started with this code, held until its escape is on chain, so the wallet shows it under way at once. */
const startRecovery = async (code: string, passkey: NewPasskey) => {
  const started = await identityClient.startWalletRecovery({ passkey, code });
  await l2Provider().waitForTransaction(started, { retryInterval: 1_000 });
};

/** The account's default wallet written as its payout wallet with this code; every surface shows it at once. */
const writeDefaultWallet = async (code: string, passkey: NewPasskey | undefined) => {
  const wallet = await identityClient.createDefaultWallet({ passkey, code });
  const realmsId = useIdentitySessionStore.getState().session?.user.realmsId;
  if (realmsId) noteDefaultWallet(realmsId, wallet);
};

/** The emailed code (useEmailCode), spent on the change. A link then asks the wallet for its signature. */
const CodeStep = ({ change, email, onDone }: { change: Change; email: string; onDone: () => void }) => {
  const entry = useEmailCode(
    email,
    async (code) => {
      if (change.kind === "link") await identityClient.linkWallet({ ...change.proof, code });
      else if (change.kind === "unlink") await identityClient.unlinkWallet(code);
      else if (change.kind === "recover") await startRecovery(code, change.passkey);
      else await writeDefaultWallet(code, change.passkey);
      onDone();
    },
    (cause) => failureSentence(change.kind === "default" ? "wallet" : change.kind, cause),
  );
  return (
    <>
      {change.kind === "link" && <Track at={1} />}
      {change.kind === "link" && <WalletCard address={change.proof.address} chip={null} />}
      <EmailCodeBoxes entry={entry} />
      {entry.busy && change.kind === "link" && <AppNotice line={words.wallet.checkWallet} />}
      {change.kind === "unlink" && <AppNotice tone="warn" line={words.wallet.nothingPaysOut} />}
      {entry.error && <p className="text-app-body text-app-bad">{entry.error}</p>}
      <Step icon="refresh" word={words.wallet.newCode} onClick={entry.resend} />
    </>
  );
};

/** A linked wallet; Replace and Unlink each take a new code, and the wallet that follows waits out the hold. */
const Linked = ({
  address,
  isDefault,
  reward,
  onReplace,
  onUnlink,
  onRecover,
}: {
  address: string;
  /** The account's own default wallet, which the player knows by name rather than by address. */
  isDefault: boolean;
  reward: SeasonRewardState | null;
  onReplace: () => void;
  onUnlink: () => void;
  onRecover: () => void;
}) => {
  const [sending, setSending] = useState(false);
  const chipWord = reward?.status === "paid" ? words.seasonReward.paidChip : words.wallet.canReceive;
  return (
    <>
      {!isDefault && <Track at={STEPS.length} />}
      <WalletCard
        address={address}
        name={isDefault ? words.wallet.realmsWallet : undefined}
        chip={{ icon: "check", word: chipWord }}
      />
      <PrizesGoHere />
      {reward && (reward.status === "sending" || reward.status === "paid") && (
        <PayoutWalletRewardBanner reward={reward} />
      )}
      {isDefault ? (
        <RealmsWalletFunds address={address} onSending={setSending} />
      ) : (
        <AddressHoldings address={address} />
      )}
      {!sending && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <AppButton kind="secondary" icon="refresh" onClick={onReplace}>
              {words.wallet.replace}
            </AppButton>
            <AppButton kind="secondary" tone="bad" icon="lock" onClick={onUnlink}>
              {words.wallet.unlink}
            </AppButton>
          </div>
          {isDefault && <RealmsWalletRecovery address={address} onRecover={onRecover} />}
          <p className="flex items-center gap-2.5 text-app-body text-app-muted">
            <SemanticIcon name="clock" size={22} />
            {words.wallet.newWalletPaidAfter(PAYOUT_WALLET_CHANGE_SECONDS / 3600)}
          </p>
        </>
      )}
    </>
  );
};

const STEPS: { icon: IconMeaning; word: string }[] = [
  { icon: "backpack", word: words.wallet.stepWallet },
  { icon: "mail", word: words.wallet.stepCode },
];

/** Wallet, then email code: the step under way lit, those behind ticked, -1 for none begun, past the last for done. */
const Track = ({ at }: { at: number }) => (
  <ol className="flex items-start justify-between px-1">
    {STEPS.map(({ icon, word }, index) => (
      <li key={word} className="flex flex-1 items-start last:flex-none">
        <span
          className={cn(
            "flex w-[84px] flex-col items-center gap-1.5 text-app-label",
            index <= at ? "text-app-ink" : "text-app-muted",
          )}
        >
          <span
            className={cn(
              "relative flex size-[54px] items-center justify-center rounded-full border-2 bg-app-dark",
              index < at
                ? "border-app-good"
                : index === at
                  ? "border-app-gold"
                  : "border-dashed border-app-line-strong opacity-60",
            )}
          >
            <SemanticIcon name={icon} size={28} />
            {index < at && (
              <span className="absolute -bottom-1 -right-1.5 flex size-6 items-center justify-center rounded-full border border-app-good bg-app-dark">
                <SemanticIcon name="check" size={16} />
              </span>
            )}
          </span>
          {word}
        </span>
        {index < STEPS.length - 1 && (
          <span
            className={cn(
              "mt-[27px] h-0.5 flex-1",
              index < at ? "bg-app-good" : "border-t-2 border-dashed border-app-line-strong",
            )}
          />
        )}
      </li>
    ))}
  </ol>
);

const WalletCard = ({
  address,
  name,
  chip,
}: {
  address: string;
  name?: string;
  chip: { icon: IconMeaning; word: string } | null;
}) => {
  const { copy, copied, failed } = useCopy<"address">();
  const done = copied("address");
  return (
    <>
      <div className="flex min-h-[64px] items-center gap-3 rounded-xl border border-app-line-strong bg-app-well px-3.5">
        <SemanticIcon name="backpack" size={38} />
        <span className="flex flex-col">
          {name && <span className="text-app-strong text-app-ink">{name}</span>}
          <button
            type="button"
            data-copy-address
            aria-label={done ? words.shop.copied : words.wallet.copyAddress}
            title={done ? words.shop.copied : words.wallet.copyAddress}
            onClick={() => copy("address", address)}
            className={cn(
              "flex items-center gap-1 whitespace-nowrap",
              name ? "text-app-label text-app-muted" : "text-app-strong text-app-ink",
            )}
          >
            {shortAddress(address)}
            <SemanticIcon name={done ? "check" : "copy"} size={18} />
          </button>
        </span>
        {chip && (
          <span className="ml-auto">
            <AppChip tone="good" icon={chip.icon}>
              {chip.word}
            </AppChip>
          </span>
        )}
      </div>
      {failed && <p className="text-app-body text-app-bad">{words.wallet.copyAddressFailed}</p>}
    </>
  );
};

const PrizesGoHere = () => (
  <p className="flex items-center gap-2 text-app-body text-app-muted">
    <SemanticIcon name="lords" size={26} />
    <SemanticIcon name="reward-chest" size={26} />
    <SemanticIcon name="victory" size={26} />
    <span className="ml-1">{words.wallet.prizesGoHere}</span>
  </p>
);

/** A side step: another wallet, a new code, a wallet to get first. */
const Step = ({ icon, word, onClick }: { icon: IconMeaning; word: string; onClick: () => void }) => (
  <span>
    <AppButton kind="quiet" icon={icon} onClick={onClick}>
      {word}
    </AppButton>
  </span>
);
