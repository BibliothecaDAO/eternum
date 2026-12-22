import { Navigate, useLocation } from "react-router-dom";

import { nextOf } from "../return-path";
import { PROFILE_TAB_HASH } from "./settings-route";

export const SettingsRedirect = () => {
  const { pathname, search, hash } = useLocation();
  const targetHash = hash || (nextOf(search) !== null ? PROFILE_TAB_HASH.wallet : PROFILE_TAB_HASH.settings);
  return <Navigate to={{ pathname: pathname.replace(/\/settings\/?$/, ""), search, hash: targetHash }} replace />;
};
