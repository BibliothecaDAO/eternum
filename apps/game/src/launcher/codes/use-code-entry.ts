import type { RedeemCodeKind } from "@realms-world/identity";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

import { heldLineOf, prefilledCode, useRedeemSealCode, useSealCode } from "@/shell/play/seal-code";

import { useReportedFailure } from "../windows/service-failure";

export const useCodeEntry = (owner: string | null) => {
  const [granted, setGranted] = useState<RedeemCodeKind | null>(null);
  const linkedCode = prefilledCode(useLocation().search);
  const held = useSealCode(owner);
  const { redeem, code, typeCode, apply, refusalLine, notice } = useRedeemSealCode(owner, {
    initialCode: linkedCode,
    onGranted: setGranted,
  });
  useEffect(() => {
    if (linkedCode !== "") typeCode(linkedCode);
  }, [linkedCode, typeCode]);
  useReportedFailure("season", held.error);
  useReportedFailure("season", refusalLine ? null : redeem.error);
  return {
    granted,
    collect: () => setGranted(null),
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

export type CodeReading = ReturnType<typeof useCodeEntry>;
export type CodeEntry = NonNullable<CodeReading["entry"]>;
