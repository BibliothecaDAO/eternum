import type { DefaultWallet } from "@realms-world/identity";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Call } from "starknet";

import { l2Provider } from "@/runtime/l2-rpc";
import { words } from "@/ui/design-system/kit/words";
import { failureSentence } from "@/ui/modules/identity/identity-failures";
import {
  forgetUncertain,
  standingOf,
  uncertainSendOf,
  type UncertainSend,
} from "@/ui/modules/identity/uncertain-sends";
import {
  FeeRoomShortError,
  prepareDefaultWalletSend,
  sendFromDefaultWallet,
  submitSigned,
  type PreparedSend,
  type WalletFee,
} from "@/ui/modules/identity/wallet-send";

/**
 * The wallet's uncertain send (uncertain-sends.ts), if any, asked of the chain before anything new is sent from it:
 * landed (the same send: done), failed or never sendable (forgotten, a new send may go), or still pending.
 */
export const useUncertainSend = (owner: string) => {
  const [state, setState] = useState<
    { kind: "checking" } | { kind: "clear"; lastFailed: boolean } | { kind: "pending"; send: UncertainSend }
  >(() => (uncertainSendOf(owner) ? { kind: "checking" } : { kind: "clear", lastFailed: false }));
  /** Asks the chain where the send stands, and shows its answer once it comes. */
  const ask = useCallback(() => {
    const send = uncertainSendOf(owner);
    return (send ? standingOf(l2Provider(), send) : Promise.resolve(null)).then(
      (standing) => {
        if (!send || !standing) return setState({ kind: "clear", lastFailed: false });
        if (standing.kind === "pending") return setState({ kind: "pending", send });
        forgetUncertain(owner);
        setState({ kind: "clear", lastFailed: standing.kind === "failed" });
      },
      (error: unknown) => {
        console.error("uncertain_send_check_failed", error);
        setState(send ? { kind: "pending", send } : { kind: "clear", lastFailed: false });
      },
    );
  }, [owner]);
  /** Check again: the wait shows, then the chain's answer. */
  const check = useCallback(() => {
    setState({ kind: "checking" });
    return ask();
  }, [ask]);
  // The first check on open: the state already starts as checking when there is a send to ask about.
  useEffect(() => {
    if (uncertainSendOf(owner)) void ask();
  }, [ask, owner]);
  return { state, check };
};

export const useSendAgain = (
  uncertain: ReturnType<typeof useUncertainSend>,
  onLanded: () => void,
  onSent?: (hash: string) => void,
) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = uncertain.state.kind === "pending" ? uncertain.state.send : null;
  const ownerSignature = send?.ownerSignature ?? null;
  const submit = async () => {
    if (!send || !ownerSignature) return;
    setBusy(true);
    setError(null);
    try {
      const sent = await submitSigned({ ...send, ownerSignature }, l2Provider(), (hash) => onSent?.(hash), "again");
      if (sent.kind === "landed") return onLanded();
    } catch (cause) {
      setError(failureSentence("send", cause));
    } finally {
      setBusy(false);
    }
    await uncertain.check();
  };
  return { busy, error, again: ownerSignature ? () => void submit() : null };
};

/** A prepared send is prepared again once it is this old, before the paymaster's time window can close on it. */
const PREPARED_FOR_MS = 60_000;

/**
 * What the player sees before confirming: the send being prepared and priced, its fee, more than the wallet holds with
 * that fee (and what it could send beside it), or why it could not be.
 */
type Priced =
  | { kind: "pricing" }
  | { kind: "priced"; fee: WalletFee | null }
  | { kind: "short"; fee: WalletFee }
  | { kind: "unpriced"; line: string };

export interface PasskeySendAsk {
  wallet: DefaultWallet;
  calls: Call[];
  onLanded: () => void;
  onSent?: (hash: string) => void;
  onUnconfirmed: () => void;
  lordsBought?: bigint;
}

export const usePasskeySend = ({
  wallet,
  calls,
  onLanded,
  onSent,
  onUnconfirmed,
  lordsBought = 0n,
}: PasskeySendAsk) => {
  const prepared = useRef<{ send: Promise<PreparedSend>; at: number } | null>(null);
  const panelClosed = usePanelClosed();
  const [priced, setPriced] = useState<Priced>({ kind: "pricing" });
  const [state, setState] = useState<{ kind: "ready" | "signing" | "confirming" } | { kind: "failed"; line: string }>({
    kind: "ready",
  });
  // Callers build their calls on each render; the send is prepared again only when what they ask for changes.
  const asked = JSON.stringify(calls);
  const prepare = useCallback(() => {
    const send = prepareDefaultWalletSend(wallet.address, JSON.parse(asked) as Call[], l2Provider(), lordsBought);
    prepared.current = { send, at: Date.now() };
    send.then(
      ({ fee }) => prepared.current?.send === send && setPriced({ kind: "priced", fee }),
      (cause: unknown) => prepared.current?.send === send && setPriced(whyNotPrepared(cause)),
    );
    return send;
  }, [wallet.address, asked, lordsBought]);
  useEffect(() => {
    void prepare().catch(() => {});
  }, [prepare]);
  const priceAgain = () => {
    setState({ kind: "ready" });
    setPriced({ kind: "pricing" });
    void prepare().catch(() => {});
  };
  const send = async (shown: WalletFee | null) => {
    const stale = !prepared.current || Date.now() - prepared.current.at > PREPARED_FOR_MS;
    const closed = panelClosed();
    setState({ kind: "signing" });
    try {
      const ready = await (stale ? prepare() : prepared.current!.send);
      if (feeRose(shown, ready.fee)) return setState({ kind: "failed", line: words.wallet.feeRose });
      const sent = await sendFromDefaultWallet(
        wallet,
        ready.execution,
        l2Provider(),
        (hash) => {
          setState({ kind: "confirming" });
          onSent?.(hash);
        },
        closed,
      );
      if (sent.kind === "abandoned") return;
      if (sent.kind === "landed") return onLanded();
      if (sent.kind === "unconfirmed") return onUnconfirmed();
      setState({ kind: "failed", line: sent.kind === "refused" ? sent.reason : words.value.refused });
    } catch (cause) {
      // Prepared again and short: the fee's line replaces Confirm, nothing was signed.
      setState(
        cause instanceof FeeRoomShortError
          ? { kind: "ready" }
          : { kind: "failed", line: failureSentence("send", cause) },
      );
    }
    prepared.current = null;
  };
  const confirm = () => {
    if (priced.kind === "priced" && state.kind !== "signing" && state.kind !== "confirming") void send(priced.fee);
  };
  return { priced, state, confirm, priceAgain };
};

/**
 * The signal a send carries for the panel that shows it, aborted once that panel closes: a send still being priced
 * then asks no wallet or passkey (wallet-send.ts). Made on each mount, so the development build's replayed effects
 * leave the mounted panel's signal live.
 */
export const usePanelClosed = () => {
  const panel = useRef<AbortController | null>(null);
  useEffect(() => {
    const mounted = new AbortController();
    panel.current = mounted;
    return () => mounted.abort();
  }, []);
  return () => panel.current!.signal;
};

/** A send that could not be prepared: short of LORDS for it and its fee, or the failure's sentence. */
const whyNotPrepared = (cause: unknown): Priced =>
  cause instanceof FeeRoomShortError
    ? { kind: "short", fee: cause.fee }
    : { kind: "unpriced", line: failureSentence("send", cause) };

/** A fee built after the one shown that may take more than the player saw. */
const feeRose = (shown: WalletFee | null, built: WalletFee | null) =>
  built !== null && (shown === null || built.max > shown.max);
