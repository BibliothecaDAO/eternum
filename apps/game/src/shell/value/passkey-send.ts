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
  type WalletChangeProof,
  type WalletFee,
} from "@/ui/modules/identity/wallet-send";

export const useUncertainSend = (owner: string) => {
  const [state, setState] = useState<
    { kind: "checking" } | { kind: "clear"; lastFailed: boolean } | { kind: "pending"; send: UncertainSend }
  >(() => (uncertainSendOf(owner) ? { kind: "checking" } : { kind: "clear", lastFailed: false }));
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
  const check = useCallback(() => {
    setState({ kind: "checking" });
    return ask();
  }, [ask]);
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
  const ownerSignature = send && !send.once ? send.ownerSignature : null;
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

const PREPARED_FOR_MS = 60_000;

type Priced =
  | { kind: "pricing" }
  | { kind: "priced"; fee: WalletFee | null }
  | { kind: "short"; fee: WalletFee }
  | { kind: "unpriced"; line: string };

export interface SendHold {
  readonly isTaken: boolean;
  readonly during: <T>(send: (kept: () => void) => Promise<T>) => Promise<T | null>;
}

export const UNHELD: SendHold = { isTaken: false, during: (send) => send(() => {}) };

export interface PasskeySendAsk {
  wallet: DefaultWallet;
  calls: Call[];
  onLanded: () => void;
  onSent?: (hash: string) => void;
  onUnconfirmed: () => void;
  hold?: SendHold;
  lordsBought?: bigint;
  change?: WalletChangeProof;
}

export const usePasskeySend = ({
  wallet,
  calls,
  onLanded,
  onSent,
  onUnconfirmed,
  hold = UNHELD,
  lordsBought = 0n,
  change,
}: PasskeySendAsk) => {
  const prepared = useRef<{ send: Promise<PreparedSend>; at: number } | null>(null);
  const panelClosed = usePanelClosed();
  const [priced, setPriced] = useState<Priced>({ kind: "pricing" });
  const [state, setState] = useState<{ kind: "ready" | "signing" | "confirming" } | { kind: "failed"; line: string }>({
    kind: "ready",
  });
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
      const sent = await hold.during((kept) =>
        sendFromDefaultWallet(
          wallet,
          ready.execution,
          l2Provider(),
          (hash) => {
            setState({ kind: "confirming" });
            onSent?.(hash);
            kept();
          },
          closed,
          change,
        ),
      );
      if (sent === null) return setState({ kind: "ready" });
      if (sent.kind === "abandoned") return;
      if (sent.kind === "landed") return onLanded();
      if (sent.kind === "unconfirmed") return onUnconfirmed();
      setState({ kind: "failed", line: sent.kind === "refused" ? sent.reason : words.value.refused });
    } catch (cause) {
      setState(
        cause instanceof FeeRoomShortError
          ? { kind: "ready" }
          : { kind: "failed", line: failureSentence(change ? "wallet-change" : "send", cause) },
      );
    }
    prepared.current = null;
  };
  const confirm = () => {
    if (priced.kind === "priced" && !hold.isTaken && state.kind !== "signing" && state.kind !== "confirming")
      void send(priced.fee);
  };
  return { priced, state, isHeld: hold.isTaken, confirm, priceAgain };
};

export const usePanelClosed = () => {
  const panel = useRef<AbortController | null>(null);
  useEffect(() => {
    const mounted = new AbortController();
    panel.current = mounted;
    return () => mounted.abort();
  }, []);
  return () => panel.current!.signal;
};

const whyNotPrepared = (cause: unknown): Priced =>
  cause instanceof FeeRoomShortError
    ? { kind: "short", fee: cause.fee }
    : { kind: "unpriced", line: failureSentence("send", cause) };

const feeRose = (shown: WalletFee | null, built: WalletFee | null) =>
  built !== null && (shown === null || built.max > shown.max);
