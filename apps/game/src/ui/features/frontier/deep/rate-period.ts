import { formatShortDuration } from "@bibliothecadao/types";

const MINUTE = 60;

export const ratePeriod = (seconds: number): string => (seconds === MINUTE ? "min" : formatShortDuration(seconds));
