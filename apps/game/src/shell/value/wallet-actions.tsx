import { words } from "@/ui/design-system/kit/words";
import { Icon as SemanticIcon } from "@/ui/design-system/icon";
import { StarknetProvider } from "@/hooks/context/starknet-provider";
import { AppButton, AppNotice } from "@/ui/design-system/kit/app-elements";

import { isSameStarknetAddress } from "@realms-world/identity";
import { useConnect } from "@starknet-react/core";
import type { Connector } from "@starknet-react/core";
import { useEffect, useRef, useState } from "react";
import { useLatest } from "@/hooks/use-latest";
import { useOwnWallet } from "@/hooks/context/default-wallet";
import type { Call } from "starknet";

import { Loading } from "@/shell/loading";
import { lordsCentsTextOf } from "@/shell/value/ledger";
import { NoStrkLine } from "@/shell/value/no-strk-line";
import { WalletUnread } from "@/shell/value/wallet-unread";

import { type OnAccount, useWalletAction } from "@/shell/value/use-wallet-action";
import {
  type PasskeySendAsk,
  usePanelClosed,
  usePasskeySend,
  useSendAgain,
  useUncertainSend,
} from "@/shell/value/passkey-send";
import { connectorHolding } from "@/ui/modules/identity/wallet-holder";
import { STARKNET_WALLETS } from "@/ui/modules/identity/starknet-wallets";
import {
  sendFromWallet,
  type WalletFee,
  type WalletSendOutcome,
  WrongWalletError,
} from "@/ui/modules/identity/wallet-send";

export const WalletSign = (props: {
  owner: string;
  calls: Call[];
  action?: string;
  onLanded: () => void;
  onSent?: (hash: string) => void;
  onAsking?: (nonce: string) => (() => void) | void;
  lordsBought?: bigint;
}) => {
  const { wallet: defaultWallet, failed, retry } = useOwnWallet();
  const uncertain = useUncertainSend(props.owner);
  if (defaultWallet === undefined) return failed ? <WalletUnread onRetry={retry} /> : <Loading />;
  if (uncertain.state.kind === "checking") return <Loading />;
  if (uncertain.state.kind === "pending")
    return <OnItsWay uncertain={uncertain} onLanded={props.onLanded} onSent={props.onSent} />;
  const lastFailed = uncertain.state.lastFailed;
  const send =
    defaultWallet && isSameStarknetAddress(defaultWallet.address, props.owner) ? (
      <PasskeySend
        wallet={defaultWallet}
        calls={props.calls}
        onLanded={props.onLanded}
        onSent={props.onSent}
        onUnconfirmed={uncertain.check}
        lordsBought={props.lordsBought}
        action={props.action}
      />
    ) : (
      <StarknetProvider>
        <OwnerSend {...props} onUnconfirmed={uncertain.check} />
      </StarknetProvider>
    );
  return (
    <>
      {lastFailed && <span className="text-app-label text-app-bad">{words.value.lastSendFailed}</span>}
      {send}
    </>
  );
};

/**
 * The last send's answer was lost, or its passkey was still asked when its panel closed: Check again asks the chain; a
 * default wallet's signed execution can be sent again as it is (its nonce lets it run once), and nothing new is offered
 * until it is settled.
 */
const OnItsWay = ({
  uncertain,
  onLanded,
  onSent,
}: {
  uncertain: ReturnType<typeof useUncertainSend>;
  onLanded: () => void;
  onSent?: (hash: string) => void;
}) => {
  const { busy, error, again } = useSendAgain(uncertain, onLanded, onSent);
  return (
    <div className="flex w-full flex-col gap-2.5">
      <AppNotice line={words.value.onItsWay} />
      {error && <span className="text-app-label text-app-bad">{error}</span>}
      <AppButton kind="secondary" icon="refresh" disabled={busy} onClick={() => void uncertain.check()}>
        {words.value.checkAgain}
      </AppButton>
      {again && (
        <AppButton kind="quiet" icon="lock" busy={busy ? words.value.confirming : undefined} onClick={again}>
          {words.value.sendAgain}
        </AppButton>
      )}
    </div>
  );
};

/**
 * The default wallet's send: prepared and priced as it opens (the paymaster builds it, this page checks it), its
 * network fee shown, then one tap on Confirm opens the passkey and sends. Nothing is signed before its fee was shown: a
 * press after the preparation went stale prepares again, and stops to show the new fee if it is over the one shown.
 */
const PasskeySend = ({ action, ...asked }: PasskeySendAsk & { action?: string }) => {
  const { priced, state, confirm, priceAgain } = usePasskeySend(asked);
  if (priced.kind === "short")
    return (
      <div className="flex w-full flex-col gap-2.5">
        <span className="text-app-label text-app-bad">
          {words.wallet.leaveForFee(lordsCentsTextOf(priced.fee.max, "up"))}
        </span>
        <AppButton kind="primary" icon="refresh" onClick={priceAgain}>
          {words.wallet.tryAgain}
        </AppButton>
      </div>
    );
  if (priced.kind === "unpriced")
    return (
      <div className="flex w-full flex-col gap-2.5">
        <span className="text-app-label text-app-bad">{priced.line}</span>
        <AppButton kind="primary" icon="refresh" onClick={priceAgain}>
          {words.wallet.tryAgain}
        </AppButton>
      </div>
    );
  return (
    <div className="flex w-full flex-col gap-2.5">
      {state.kind === "failed" && <span className="text-app-label text-app-bad">{state.line}</span>}
      {priced.kind === "priced" && <FeeLine fee={priced.fee} />}
      <AppButton
        kind="primary"
        icon="lock"
        busy={
          priced.kind === "pricing"
            ? words.wallet.pricing
            : state.kind === "signing"
              ? words.wallet.confirmPasskey
              : state.kind === "confirming"
                ? words.value.confirming
                : undefined
        }
        data-wallet-action={action === undefined ? undefined : ""}
        onClick={confirm}
      >
        {action ?? words.wallet.confirmPasskey}
      </AppButton>
    </div>
  );
};

/** The network fee the default wallet pays itself: about its estimate, never more than its max. */
const FeeLine = ({ fee }: { fee: WalletFee | null }) => (
  <span className="text-app-label text-app-muted" data-network-fee={fee ? "paid" : "sponsored"}>
    {fee
      ? words.wallet.networkFee(lordsCentsTextOf(fee.estimated, "up"), lordsCentsTextOf(fee.max, "up"))
      : words.wallet.feeSponsored}
  </span>
);

const OwnerSend = ({
  owner,
  calls,
  action,
  onLanded,
  onSent,
  onAsking,
  onUnconfirmed,
}: {
  owner: string;
  calls: Call[];
  action?: string;
  onLanded: () => void;
  onSent?: (hash: string) => void;
  onAsking?: (nonce: string) => (() => void) | void;
  onUnconfirmed: () => void;
}) => {
  const { connectors } = useConnect();
  const [outcome, setOutcome] = useState<Exclude<WalletSendOutcome, { kind: "landed" }> | { kind: "confirming" }>();
  /** The connector holding `owner`: undefined while it is looked for, null when this browser has never opened it. */
  const [holder, setHolder] = useState<Connector | null>();
  const panelClosed = usePanelClosed();
  const send: OnAccount = async (account, _connectorId, provider) => {
    setOutcome(undefined);
    const sent = await sendFromWallet(
      account,
      owner,
      calls,
      provider,
      (hash) => {
        setOutcome({ kind: "confirming" });
        onSent?.(hash);
      },
      panelClosed(),
      onAsking,
    );
    if (sent.kind === "abandoned") return;
    if (sent.kind === "landed") onLanded();
    else if (sent.kind === "unconfirmed") onUnconfirmed();
    else setOutcome(sent);
  };
  const wallet = useWalletAction("pay", send);
  // Asked once, for the wallet this send was opened for.
  const [pressed, setPressed] = useState(action === undefined);
  const opening = useLatest({ owner, connectors, wallet, pressed });
  const asked = useRef(false);
  useEffect(() => {
    // Development replays effects on mount: the wallet is still prompted once.
    if (asked.current) return;
    asked.current = true;
    const opened = opening.current;
    void connectorHolding(opened.owner, opened.connectors).then((found) => {
      setHolder(found ?? null);
      if (found && opened.pressed) void opened.wallet.open(found);
    });
  }, [opening]);

  if (holder === undefined) return <Loading />;
  if (holder && !pressed)
    return (
      <AppButton
        kind="primary"
        size="lg"
        data-wallet-action=""
        onClick={() => {
          setPressed(true);
          void wallet.open(holder);
        }}
      >
        {action}
      </AppButton>
    );
  const confirming = outcome?.kind === "confirming";
  return (
    <div className="flex w-full flex-col gap-2.5">
      {outcome?.kind === "no-strk" && <NoStrkLine />}
      {outcome?.kind === "refused" && <span className="text-app-label text-app-bad">{outcome.reason}</span>}
      {holder === null && !confirming ? (
        <>
          <span className="text-app-label text-app-muted">{words.wallet.chooseWallet}</span>
          <WalletRows wallet={wallet} />
        </>
      ) : (
        <>
          {wallet.error && <span className="text-app-label text-app-bad">{wallet.error}</span>}
          {wallet.pending !== null && !wallet.signing && (
            <span className="text-app-label text-app-muted">{words.wallet.checkWallet}</span>
          )}
          <AppButton
            kind="secondary"
            icon="refresh"
            busy={confirming ? words.value.confirming : wallet.signing ? words.wallet.checkWallet : undefined}
            onClick={() => holder && void wallet.open(holder)}
          >
            {words.wallet.tryAgain}
          </AppButton>
        </>
      )}
    </div>
  );
};

const WalletRows = ({ wallet }: { wallet: ReturnType<typeof useWalletAction> }) => {
  const { connectors } = useConnect();
  const rows = STARKNET_WALLETS.flatMap((choice) => {
    const connector = connectors.find((candidate) => candidate.id === choice.id);
    return connector?.available() ? [{ choice, connector }] : [];
  });
  return (
    <div className="flex w-full flex-col gap-2.5">
      {rows.map(({ choice, connector }) => (
        <button
          key={choice.id}
          type="button"
          disabled={wallet.signing}
          onClick={() => void wallet.open(connector)}
          className="flex h-[62px] items-center gap-3 rounded-xl border border-app-line-strong bg-app-well px-3.5 text-left transition-colors hover:border-app-gold disabled:opacity-60"
        >
          <SemanticIcon name={choice.icon} size={34} />
          <span className="text-app-heading text-app-ink">{choice.name}</span>
          {choice.note && <span className="text-app-label text-app-muted">{choice.note}</span>}
          {wallet.pending === choice.id && (
            <span className="ml-auto text-app-label text-app-muted">{words.wallet.opening}</span>
          )}
        </button>
      ))}
      {rows.length === 0 && <span className="text-app-body text-app-muted">{words.wallet.noneHere}</span>}
      {wallet.pending !== null && !wallet.signing && (
        <span className="text-app-label text-app-muted">{words.wallet.nothingOpened}</span>
      )}
      {wallet.error && <span className="text-app-label text-app-bad">{wallet.error}</span>}
    </div>
  );
};
