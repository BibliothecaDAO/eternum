import { useEffect, useMemo } from "react";

import { useArchivedRecords, usePlayerRecord, type SeasonRecord } from "@/shell/season-tab/season-records";
import { seeLine, useOpeningStore } from "@/ui/features/frontier/opening/opening-store";

import { useReportedFailure } from "../windows/service-failure";
import { freshLines, type HallRecord, hallRecordOf, type HallTrophy } from "./hall-record";

export type HallRecordView =
  | { state: "reading" }
  | { state: "failed"; retry: () => void }
  | { state: "read"; record: HallRecord };

const NONE_ARCHIVED: readonly SeasonRecord[] = [];

const useSeenLines = (): ReadonlySet<string> | null =>
  useOpeningStore(({ seen, status }) => (status === "ready" ? seen : null));

export const useOwnHallRecord = (account: string, realmsId: string): HallRecordView => {
  const played = usePlayerRecord(account);
  const archived = useArchivedRecords(realmsId);
  const seen = useSeenLines();
  const error = played.error ?? archived.error;
  useReportedFailure("results", error);
  const read = useMemo(
    () => played.data && archived.data && hallRecordOf(played.data, archived.data, seen),
    [played.data, archived.data, seen],
  );
  if (read) return { state: "read", record: read };
  if (!error) return { state: "reading" };
  return { state: "failed", retry: () => void Promise.all([played.refetch(), archived.refetch()]) };
};

export const useOtherHallRecord = (account: string): HallRecordView => {
  const { data, error, refetch } = usePlayerRecord(account);
  useReportedFailure("results", error);
  const read = useMemo(() => data && hallRecordOf(data, NONE_ARCHIVED, null), [data]);
  if (read) return { state: "read", record: read };
  return error ? { state: "failed", retry: () => void refetch() } : { state: "reading" };
};

export const useSeenOnceLeft = (trophy: HallTrophy | null): void => {
  const lines = trophy ? freshLines(trophy).join() : "";
  useEffect(() => {
    if (lines === "") return;
    return () => lines.split(",").forEach((line) => void seeLine(line));
  }, [lines]);
};
