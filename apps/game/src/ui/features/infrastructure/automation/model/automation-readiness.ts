import { configManager, ResourceManager } from "@bibliothecadao/eternum";
import { RESOURCE_PRECISION, ResourcesIds, resourceName } from "@bibliothecadao/types";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import { AUTOMATION_RUNNER_WORDS } from "@/ui/design-system/kit/words";

export class AutomationUnavailable extends Data.TaggedError("AutomationUnavailable")<{
  message: string;
  cause?: unknown;
}> {}

export const readAutomationGameId = () =>
  Effect.runSync(
    Effect.result(
      Effect.try({
        try: () => {
          const season = configManager.getSeasonConfig();
          return `${season.startSettlingAt}-${season.startMainAt}-${season.endAt}`;
        },
        catch: (cause) => new AutomationUnavailable({ message: AUTOMATION_RUNNER_WORDS.configNotReady, cause }),
      }),
    ),
  );

export const requireAutomationGameId = (): string => {
  const game = readAutomationGameId();
  if (Result.isFailure(game)) throw game.failure;
  return game.success;
};

export const readAutomationBalance = (resources: ResourceManager, tick: number, resourceId: ResourcesIds): number => {
  const balance = resources.balanceWithProduction(tick, resourceId)?.balance;
  if (balance === undefined)
    throw new AutomationUnavailable({
      message: `${resourceName(resourceId, false)} balance is not synchronized.`,
    });
  return Number(balance) / RESOURCE_PRECISION;
};
