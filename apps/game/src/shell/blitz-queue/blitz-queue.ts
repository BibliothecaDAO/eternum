import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { fetchApi } from "@/runtime/app-api";

export type BlitzQueue = {
  window: { open: boolean; opensAt: string | null; closesAt: string | null };
  place: { joinedAt: string; found: number; noMatch: boolean } | null;
  match: { chainId: string; gameId: number | null; startsAt: string } | null;
};

const QUEUE_ROUTE = "/api/blitz/queue";
const QUEUE_KEY = ["blitzQueue"] as const;

export const secondsOf = (iso: string): number => Math.floor(Date.parse(iso) / 1000);

const readQueue = async (init: RequestInit = {}): Promise<BlitzQueue> => {
  const response = await fetchApi(QUEUE_ROUTE, init);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? `The Blitz queue answered ${response.status}`);
  return payload as BlitzQueue;
};

export const useBlitzQueue = (signedIn = true) =>
  useQuery({ queryKey: QUEUE_KEY, queryFn: () => readQueue(), refetchInterval: 5_000, enabled: signedIn });

export const useBlitzQueueAction = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: "join" | "leave") => readQueue({ method: action === "join" ? "POST" : "DELETE" }),
    onSuccess: (queue) => client.setQueryData(QUEUE_KEY, queue),
  });
};
