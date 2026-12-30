import {
  SLOW_TAP_BYTES,
  SLOW_TAP_PATH,
  SlowTap,
  VISIT_REPORT_BYTES,
  VISIT_REPORT_PATH,
  VisitReport,
} from "@realms-world/identity";
import { Schema } from "effect";

import { json, readBody } from "./http";

const CLIENT_REPORTS = [
  { path: SLOW_TAP_PATH, event: "slow_tap", bytes: SLOW_TAP_BYTES, decode: Schema.decodeUnknownSync(SlowTap) },
  { path: VISIT_REPORT_PATH, event: "visit", bytes: VISIT_REPORT_BYTES, decode: Schema.decodeUnknownSync(VisitReport) },
] as const;
type ClientReport = (typeof CLIENT_REPORTS)[number];

export const clientReportAt = (pathname: string): ClientReport | undefined =>
  CLIENT_REPORTS.find(({ path }) => path === pathname);

const readReport = async (request: Request, { bytes, decode }: ClientReport): Promise<SlowTap | VisitReport | null> => {
  try {
    return decode(JSON.parse(await readBody(request, bytes)));
  } catch {
    return null;
  }
};

export const logClientReport = async (request: Request, kind: ClientReport): Promise<Response> => {
  const report = await readReport(request, kind);
  if (!report) return json({ error: "invalid_report" }, 400);
  console.info(JSON.stringify({ event: kind.event, ...report }));
  return new Response(null, { status: 204 });
};
