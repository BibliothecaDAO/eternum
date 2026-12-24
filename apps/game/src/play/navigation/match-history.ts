import { useEffect } from "react";

import { useQuery } from "@/hooks/helpers/use-query";
import { SHELL_ROUTE_PATHS } from "@/shell/shell-routes";
import { toggleMapHexView } from "@/three/utils/navigation";
import { closeGroundOnSystemBack, holdPage, stepBackOffClosedSheets } from "@/utils/page-layers";

import { parsePlayRoute } from "./play-route";

const isInMatch = (): boolean => parsePlayRoute(window.location) !== null;

export const MatchHistory = ({ isOpen }: { isOpen: boolean }) => {
  const { isRealmView } = useQuery();
  useEffect(() => {
    if (isOpen) return holdPage({ behind: SHELL_ROUTE_PATHS.play, isOnPage: isInMatch });
  }, [isOpen]);
  useEffect(() => {
    if (isOpen && isRealmView) return closeGroundOnSystemBack("realm", () => toggleMapHexView);
  }, [isOpen, isRealmView]);
  useEffect(() => {
    if (isOpen) stepBackOffClosedSheets();
  }, [isOpen]);
  return null;
};
