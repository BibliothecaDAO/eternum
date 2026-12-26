import { type AspectId, ordersOfAspect } from "@bibliothecadao/types";
import { IdentityRequestError, type OrderIntent } from "@realms-world/identity";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { identityClient } from "@/hooks/context/identity-session";
import { orderIntentKey, registeredPlayers, useOrderIntent } from "@/shell/play/order-intent";
import { useJoinedShare } from "@/shell/share/own-shares";
import { type AspectOffer, aspectOffer, aspectOfOrder } from "@/ui/features/game-entry/aspect-offer";

const isAspectAlreadyChosen = (error: unknown) =>
  error instanceof IdentityRequestError && error.status === 409 && error.code === "aspect_chosen";

const membersOfAspect = (members: OrderIntent["members"]) => (aspect: AspectId) =>
  ordersOfAspect(aspect).reduce((sum, { orderId }) => sum + (members[orderId] ?? 0), 0);

const anyOrderOf = (aspect: AspectId): number => {
  const orders = ordersOfAspect(aspect);
  return orders[Math.floor(Math.random() * orders.length)]!.orderId;
};

export const useKeptOrder = (signIn: (() => void) | null, linked: AspectOffer | null) => {
  const { owner, intent } = useOrderIntent();
  const joined = useJoinedShare();
  const client = useQueryClient();
  const [picked, setPicked] = useState<AspectId | null>(null);
  const keep = useMutation({
    mutationFn: (order: number) => identityClient.chooseOrder(order),
    onSuccess: (saved) => {
      client.setQueryData(orderIntentKey(owner), saved);
      setPicked(null);
    },
    onError: (error) => {
      if (!isAspectAlreadyChosen(error)) return;
      void client.invalidateQueries({ queryKey: orderIntentKey(owner) });
      setPicked(null);
    },
  });
  const order = intent.data?.order ?? null;
  const members = intent.data?.members ?? null;
  const offered =
    owner !== null && joined.status === "ready" ? aspectOffer(joined.joined, null) : owner === null ? linked : null;
  const own = order === null ? null : aspectOfOrder(order);
  const chosen = picked ?? own ?? offered?.aspect ?? null;
  const isReady = chosen !== null && members !== null && !keep.isPending;
  const join = isReady ? () => keep.mutate(anyOrderOf(chosen)) : null;
  const notKept = keep.isError && !isAspectAlreadyChosen(keep.error) && join;
  return {
    chosen,
    own,
    offered: own === null ? offered : null,
    membersOf: members && membersOfAspect(members),
    registered: members && registeredPlayers(members),
    pick: (aspect: AspectId) => {
      if (keep.isPending) return;
      keep.reset();
      setPicked(aspect);
    },
    join: signIn ?? join,
    retry: notKept || (intent.isError ? () => void intent.refetch() : null),
    inviteRetry: joined.status === "failed" ? joined.retry : null,
  };
};
