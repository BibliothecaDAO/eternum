import { useAlertSettings } from "./alert-settings";

export const useAlertsReminder = (): boolean => useAlertSettings().remind;
