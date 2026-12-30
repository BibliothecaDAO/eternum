export const toShownMinute = <Seconds extends number | undefined>(seconds: Seconds): Seconds =>
  (seconds === undefined ? undefined : Math.ceil(seconds / 60) * 60) as Seconds;
