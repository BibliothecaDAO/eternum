import { useQuery } from "@tanstack/react-query";
import { IdentityRequestError, isShareChannel, type OpenedShare } from "@realms-world/identity";
import { useParams, useSearchParams } from "react-router-dom";

import { identityClient } from "@/hooks/context/identity-session";
import { keepOpenedShareCode, useClaimCarriedShareCode } from "@/shell/share/own-shares";

const SHARE_CODE = /^[A-Za-z0-9]{8}$/;

type OpenedLink =
  | { status: "none" | "loading" | "unknown" }
  | { status: "failed"; retry: () => void }
  | { status: "open"; shared: OpenedShare };

const isUnknownLink = (error: unknown) =>
  error instanceof IdentityRequestError && error.status >= 400 && error.status < 500;

export const useOpenedLink = (): OpenedLink => {
  const { code } = useParams();
  const [search] = useSearchParams();
  const via = search.get("via");
  const isCode = code !== undefined && SHARE_CODE.test(code);
  const opened = useQuery({
    queryKey: ["sharedLink", code],
    queryFn: async () => {
      const shared = await identityClient.openShare(code!, isShareChannel(via) ? via : null);
      keepOpenedShareCode(code!);
      return shared;
    },
    enabled: isCode,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    retryOnMount: false,
  });
  useClaimCarriedShareCode(opened.data);
  if (code === undefined) return { status: "none" };
  if (!isCode) return { status: "unknown" };
  if (opened.isSuccess) return { status: "open", shared: opened.data };
  if (!opened.isError) return { status: "loading" };
  return isUnknownLink(opened.error) ? { status: "unknown" } : { status: "failed", retry: () => void opened.refetch() };
};
