import { message } from "@bibliothecadao/types";
import { useEffect } from "react";
import {
  classifyTransactionError,
  TransactionFailedPayload,
  TransactionLifecycleMeta,
  TransactionType,
} from "@bibliothecadao/provider";
import { useGame } from "@/hooks/context/game-context";
import { toast } from "@/ui/features/event-feed/notify";
import { statusAfterFailure, type TransactionStatus, useTransactionStore } from "@/hooks/store/use-transaction-store";
import { recordAdmissionToVisible } from "@/observability/client-action-latency";
import { getTxMessage } from "@/ui/components/transaction-center/types";
import { playActionConfirmedHaptic } from "@/ui/motion/motion-settings";
import { extractReadableErrorMessage } from "@/utils/error-message";

interface TransactionSubmittedPayload extends TransactionLifecycleMeta {
  transactionHash: string;
  type: TransactionType;
}

interface TransactionPendingPayload extends TransactionLifecycleMeta {
  transactionHash: string;
  type: TransactionType;
}

interface TransactionCompletePayload extends TransactionLifecycleMeta {
  details: {
    transaction_hash: string;
    // Other fields from GetTransactionReceiptResponse
  };
  admissionToVisibleMs: number;
  type: TransactionType;
}

const notSent = () => message("notice.actionFailed");

/**
 * A refusal, by the game or before the send, is said on screen here, the one place every action's failure passes, so no
 * handler can leave one in the console. A handler that names it too in the same words shares its row. An outcome the
 * client is still checking is no refusal: it may yet apply.
 */
const isRefusal = (status: TransactionStatus): boolean => status === "reverted" || status === "not_sent";

export const useTransactionListener = () => {
  const {
    setup: {
      network: { provider },
    },
  } = useGame();

  const addTransaction = useTransactionStore((state) => state.addTransaction);
  const updateTransaction = useTransactionStore((state) => state.updateTransaction);

  useEffect(() => {
    // Called immediately when transaction is submitted to the network
    const handleTransactionSubmitted = (payload: TransactionSubmittedPayload) => {
      addTransaction({
        hash: payload.transactionHash,
        type: payload.type,
        status: "pending",
        description: getTxMessage(payload.type),
        transactionCount: payload.transactionCount,
      });
    };

    // Called if transaction is still pending after timeout (10s)
    // We already added it in handleTransactionSubmitted, so just ensure it exists
    const handleTransactionPending = (payload: TransactionPendingPayload) => {
      const existingTx = useTransactionStore.getState().transactions.find((t) => t.hash === payload.transactionHash);
      if (!existingTx) {
        addTransaction({
          hash: payload.transactionHash,
          type: payload.type,
          status: "pending",
          description: getTxMessage(payload.type),
          transactionCount: payload.transactionCount,
        });
      }
    };

    // Every action this client sends ends here once Herald confirms it applied: its one confirmation haptic.
    const handleTransactionComplete = (payload: TransactionCompletePayload) => {
      const hash = payload.details.transaction_hash;
      recordAdmissionToVisible(payload.admissionToVisibleMs);
      playActionConfirmedHaptic();

      // First try to update existing transaction
      const existingTx = useTransactionStore.getState().transactions.find((t) => t.hash === hash);

      if (existingTx) {
        updateTransaction(hash, {
          status: "success",
          confirmedAt: Date.now(),
        });
      } else {
        // If transaction wasn't tracked (completed quickly before pending event),
        // add it as a completed transaction
        addTransaction({
          hash,
          type: payload.type,
          status: "success",
          description: getTxMessage(payload.type),
          transactionCount: payload.transactionCount,
          confirmedAt: Date.now(),
        });
      }
    };

    const handleTransactionFailed = (payload: TransactionFailedPayload) => {
      // Payloads carry the original error since the provider attaches it; the
      // message string is the fallback for payloads emitted without one.
      const classified = classifyTransactionError("error" in payload ? payload.error : payload.message);
      const message =
        classified.reason ?? extractReadableErrorMessage(payload.revertReason ?? payload.message, "Transaction failed");

      const status = statusAfterFailure(payload);
      if (isRefusal(status)) toast.error(extractReadableErrorMessage(payload.error ?? payload.message, notSent()));
      if (payload.transactionHash) {
        // Try to update existing transaction
        const existingTx = useTransactionStore.getState().transactions.find((t) => t.hash === payload.transactionHash);

        if (existingTx) {
          updateTransaction(payload.transactionHash, {
            status,
            confirmedAt: Date.now(),
            errorMessage: message,
          });
        } else if (payload.type) {
          // Add as failed transaction if we have the type
          addTransaction({
            hash: payload.transactionHash,
            type: payload.type,
            status,
            description: getTxMessage(payload.type),
            transactionCount: payload.transactionCount,
            confirmedAt: Date.now(),
            errorMessage: message,
          });
        }
      }
    };

    // Neither in a block nor proven absent in time: the row says checking while the node is reconciled.
    const handleTransactionChecking = (payload: TransactionPendingPayload) =>
      updateTransaction(payload.transactionHash, { status: "checking" });

    provider.on("transactionSubmitted", handleTransactionSubmitted);
    provider.on("transactionChecking", handleTransactionChecking);
    provider.on("transactionPending", handleTransactionPending);
    provider.on("transactionComplete", handleTransactionComplete);
    provider.on("transactionFailed", handleTransactionFailed);

    return () => {
      provider.off("transactionSubmitted", handleTransactionSubmitted);
      provider.off("transactionChecking", handleTransactionChecking);
      provider.off("transactionPending", handleTransactionPending);
      provider.off("transactionComplete", handleTransactionComplete);
      provider.off("transactionFailed", handleTransactionFailed);
    };
  }, [provider, addTransaction, updateTransaction]);
};
