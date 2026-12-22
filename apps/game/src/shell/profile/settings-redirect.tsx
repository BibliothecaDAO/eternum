import { Navigate, useLocation } from "react-router-dom";

import { nextOf } from "../return-path";
import { SETTINGS_HASH, WALLET_HASH } from "./settings-route";

export const SettingsRedirect = () => {
  const { pathname, search, hash } = useLocation();
  const targetHash = hash || (nextOf(search) !== null ? WALLET_HASH : SETTINGS_HASH);
  return <Navigate to={{ pathname: pathname.replace(/\/settings\/?$/, ""), search, hash: targetHash }} replace />;
};
