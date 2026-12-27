import { PHASE_END_ERROR, type SeasonPhase } from "../../apps/launch-service/src/calendar";
import { FRONTIER_SEASON, frontierSeasonAt } from "../../config/source/frontier/season";
import { seconds } from "./dates";
import { PublicError } from "./errors";
import type { Deployment } from "./main";
import type { Step } from "./run";
import type { Inputs } from "./settings";
import { chainIdOf } from "./season-change/steps";

export type Season = Omit<Deployment, "revision">;
type Site = Pick<Season, "target" | "apply" | "secrets">;

async function service<T>(context: Site, path: string, method = "GET", body?: unknown): Promise<T> {
  if (!context.apply && method !== "GET") throw new PublicError("Dry run cannot write a service");
  const response = await fetch(`${context.target.origin}${path}`, {
    method,
    redirect: "error",
    headers: {
      "User-Agent": "realms-deployment/1",
      "Content-Type": "application/json",
      ...(context.secrets ? { Authorization: `Bearer ${context.secrets.operator}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    const answer = (await response.json().catch(() => null)) as { error?: unknown } | null;
    const said = typeof answer?.error === "string" ? answer.error : "no reason given";
    const code = /^[a-z][a-z0-9_]{0,79}$/.test(said) ? said : "service_refused";
    throw new PublicError(`Service ${path}: HTTP ${response.status}; ${said.slice(0, 200)}.`, response.status, code);
  }
  return response.json() as Promise<T>;
}
const readCalendar = async (site: Site) =>
  (await service<{ phases: SeasonPhase[] }>(site, "/api/factory/calendar")).phases;
async function currentCalendar(context: Season) {
  const now = Date.now();
  return (await readCalendar(context)).filter((phase) => Date.parse(phase.endsAt) > now);
}
const thisSeasonIn = (phases: readonly SeasonPhase[]) =>
  phases.find(({ phase, season }) => phase === "frontier" && season === FRONTIER_SEASON);
const holdsSavedDates = (phase: SeasonPhase | undefined, inputs: Inputs) =>
  phase !== undefined &&
  Date.parse(phase.startsAt) === Date.parse(inputs.frontierStart) &&
  Date.parse(phase.endsAt) === Date.parse(inputs.frontierEnd);
const hasOpened = (phase: SeasonPhase | undefined) => phase !== undefined && Date.parse(phase.startsAt) <= Date.now();
export async function requireOpenedSeason(target: Season["target"]) {
  const season = thisSeasonIn(await readCalendar({ target, apply: false }));
  if (hasOpened(season)) return;
  const opening = season ? `opens ${season.startsAt}` : "has no opening in the calendar yet";
  throw new PublicError(
    `Season ${FRONTIER_SEASON} ${opening}: a game before it would let its players pass the opening's joining line`,
  );
}
async function requireListedChain(context: Season) {
  const { chainName, origin } = context.target;
  const { shard } = await service<{ shard: { chainId: string } | null }>(context, "/api/directory");
  if (shard?.chainId !== chainIdOf(chainName))
    throw new PublicError(
      `${origin} does not list ${chainName} yet: these dates would open the season on another chain`,
    );
}
export function seasonSteps(context: Season): Step[] {
  const wait = (detail: string) => ({ done: false, waiting: detail, detail });
  return [
    {
      name: "Season calendar",
      payer: "operator token",
      cost: "0 STRK",
      inspect: async () => {
        if (!context.assets) return wait("Deployed services needed");
        const phases = await currentCalendar(context);
        return {
          done: holdsSavedDates(thisSeasonIn(phases), context.inputs!),
          detail: phases.length
            ? phases
                .map((phase) => `${phase.phase} season ${phase.season} ${phase.startsAt} to ${phase.endsAt}`)
                .join("; ")
            : `set season ${FRONTIER_SEASON} from saved dates`,
        };
      },
      apply: async () => {
        const entered = thisSeasonIn(await currentCalendar(context));
        if (holdsSavedDates(entered, context.inputs!)) return;
        if (hasOpened(entered)) throw new PublicError(`Season ${FRONTIER_SEASON} has opened: its dates are fixed`);
        const begins = seconds(context.inputs!.frontierStart);
        const ends = seconds(context.inputs!.frontierEnd);
        if (!(ends > Date.now() / 1000)) throw new PublicError(PHASE_END_ERROR);
        if (frontierSeasonAt(begins * 1000) !== FRONTIER_SEASON)
          throw new PublicError(`The saved dates are not season ${FRONTIER_SEASON}'s`);
        await requireListedChain(context);
        context.output(
          `Setting frontier calendar: ${new Date(begins * 1000).toISOString()} to ${new Date(ends * 1000).toISOString()}.`,
        );
        await service(context, "/api/factory/calendar/frontier", "PUT", {
          startsAt: new Date(begins * 1000).toISOString(),
          endsAt: new Date(ends * 1000).toISOString(),
        });
      },
    },
  ];
}
