import type { RedeemCodeKind } from "@realms-world/identity";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";

import { heldLineOf, useRedeemSealCode, useSealCode } from "@/shell/play/seal-code";
import { prefilledCode } from "@/shell/play/seal-code-card";

import { useReportedFailure } from "../windows/service-failure";

export const useCodeEntry = (owner: string | null, onGranted?: (kind: RedeemCodeKind) => void) => {
  const linkedCode = prefilledCode(useLocation().search);
  const held = useSealCode(owner);
  const { redeem, code, typeCode, apply, refusalLine, notice } = useRedeemSealCode(owner, {
    initialCode: linkedCode,
    onGranted,
  });
  useEffect(() => {
    if (linkedCode !== "") typeCode(linkedCode);
  }, [linkedCode, typeCode]);
  useReportedFailure("season", held.error);
  useReportedFailure("season", refusalLine ? null : redeem.error);
  return {
    unread: held.isError ? () => void held.refetch() : null,
    heldLine: held.data ? heldLineOf(held.data) : null,
    entry: held.data
      ? {
          code,
          type: typeCode,
          apply,
          sending: redeem.isPending,
          refusal: refusalLine,
          notice,
          retry: redeem.isError && !refusalLine ? apply : null,
        }
      : null,
  };
};

export type CodeEntry = NonNullable<ReturnType<typeof useCodeEntry>["entry"]>;
