import { matchPath } from "react-router-dom";

import { SHELL_ROUTE_PATHS, type ShellRouteKey } from "./shell-routes";

export const LEGAL_PAGES = [
  "terms",
  "privacy",
  "credits",
  "account-delete",
  "preregistration-rules",
] as const satisfies readonly ShellRouteKey[];

export type LegalPage = (typeof LEGAL_PAGES)[number];

export const legalPageAt = (pathname: string): LegalPage | null =>
  LEGAL_PAGES.find((page) => matchPath(SHELL_ROUTE_PATHS[page], pathname) !== null) ?? null;
