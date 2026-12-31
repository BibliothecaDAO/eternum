import type { ChartConfig } from "@/components/ui/chart";
import { useMemo, useState } from "react";
import LordsIcon from "@/components/icons/lords.svg?react";
import { Card, CardHeader } from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Label } from "@/components/ui/label";
import { getVelordsSourceLabel } from "@/lib/velords-sources";
import { formatAddress } from "@/utils/utils";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Bar, BarChart, CartesianGrid, Line, XAxis, YAxis } from "recharts";
import { formatUnits } from "viem";

type ThemeColors = Record<"light" | "dark", string>;

const sourceColors: Partial<Record<string, ThemeColors>> = {
  "0x045c587318c9ebcf2fbe21febf288ee2e3597a21cd48676005a5770a50d433c5": {
    light: "oklch(0.63 0.14 150)",
    dark: "hsl(120 88.9% 85.9%)",
  },
  "0x047230028629128ac5bfbb384d32f925e70e329b624fc5d82e9c60f5746795cd": {
    light: "oklch(0.48 0.1 45)",
    dark: "hsl(36 88.9% 85.9%)",
  },
};

/** Each at least 3:1 against the card, and apart from the others, the named sources and the APY line, also to a colour-blind reader. */
const fallbackSourceColors: ThemeColors[] = [
  { light: "oklch(0.45 0.22 270)", dark: "oklch(0.77 0.22 135)" },
  { light: "oklch(0.66 0.22 315)", dark: "oklch(0.53 0.22 270)" },
  { light: "oklch(0.33 0.06 0)", dark: "oklch(0.65 0.1 120)" },
  { light: "oklch(0.57 0.06 300)", dark: "oklch(0.53 0.22 345)" },
  { light: "oklch(0.33 0.14 270)", dark: "oklch(0.5 0.1 90)" },
];

/** A named source has its own colour; the others take the fallbacks in turn. */
export function sourceSeries(senders: string[]) {
  const unnamed = senders.filter((sender) => !sourceColors[sender]);
  return Object.fromEntries(
    senders.map((sender) => [
      sender,
      {
        label: getVelordsSourceLabel(sender),
        theme: sourceColors[sender] ?? fallbackSourceColors[unnamed.indexOf(sender) % fallbackSourceColors.length],
      },
    ]),
  );
}

const chartConfig = {
  total_amount: {
    label: "Lords",
    color: "hsl(36 88.9% 85.9%)",
    icon: LordsIcon,
  },
  apy: {
    label: "APY %",
    color: "hsl(338.33 100% 78.82%)",
  },
} satisfies ChartConfig;

export function VeLordsRewardsChart({
  data,
  totalSupplyRaw,
  selectedPeriod,
  onTimePeriodChange,
  isLoading = false,
  errorMessage,
}: {
  data?: {
    sender: string;
    amount: string;
    transaction_hash: string;
    timestamp: Date;
  }[];
  totalSupplyRaw?: bigint;
  selectedPeriod?: "3m" | "6m" | "1y";
  onTimePeriodChange?: (period: "3m" | "6m" | "1y") => void;
  isLoading?: boolean;
  errorMessage?: string;
}) {
  const [localSelectedPeriod, setLocalSelectedPeriod] = useState<"3m" | "6m" | "1y">("3m");
  const currentSelectedPeriod = selectedPeriod ?? localSelectedPeriod;

  const handlePeriodChange = (value: string) => {
    const period = value as "3m" | "6m" | "1y";
    setLocalSelectedPeriod(period);
    onTimePeriodChange?.(period);
  };

  const parsedData = useMemo(() => {
    if (!data || data.length === 0) return [];
    const totalSupply = totalSupplyRaw ? Number(formatUnits(totalSupplyRaw, 18)) : undefined;

    // Find the date range
    const timestamps = data
      .map((item) => (typeof item.timestamp === "number" ? item.timestamp : new Date(item.timestamp).getTime() / 1000))
      .filter((timestamp): timestamp is number => Number.isFinite(timestamp));
    if (timestamps.length === 0) return [];
    const minTimestamp = Math.min(...timestamps);
    const maxTimestamp = Math.max(...timestamps);

    interface WeeklyRewardRow {
      week: string;
      amounts: Record<string, number>;
      total_amount: number;
      apy: number;
    }

    // Generate all weeks in the range
    const allWeeks: Partial<Record<string, WeeklyRewardRow>> = {};

    // Pre-populate all weeks with zero values
    for (let timestamp = minTimestamp; timestamp <= maxTimestamp; timestamp += 604800) {
      const weekStart = Math.floor(timestamp / 604800) * 604800;
      const week = new Date(weekStart * 1000).toISOString().split("T")[0];
      allWeeks[week] = {
        week,
        amounts: {},
        total_amount: 0,
        apy: 0,
      };
    }

    // Fill in the actual data
    data.forEach((item) => {
      const timestamp = typeof item.timestamp === "number" ? item.timestamp : new Date(item.timestamp).getTime() / 1000;
      if (!Number.isFinite(timestamp)) return;

      const weekStart = Math.floor(timestamp / 604800) * 604800;
      const week = new Date(weekStart * 1000).toISOString().split("T")[0];
      allWeeks[week] ??= {
        week,
        amounts: {},
        total_amount: 0,
        apy: 0,
      };

      const formattedAmount = Number(formatUnits(BigInt(item.amount), 18));
      const sender = formatAddress(item.sender);

      const weekData = allWeeks[week];
      weekData.amounts[sender] = (weekData.amounts[sender] || 0) + formattedAmount;
      weekData.total_amount += formattedAmount;
      weekData.apy = totalSupply && totalSupply > 0 ? ((weekData.total_amount * 52) / totalSupply) * 100 : 0;
    });

    return Object.values(allWeeks)
      .filter((row): row is WeeklyRewardRow => row !== undefined)
      .sort((a, b) => a.week.localeCompare(b.week))
      .map(({ amounts, ...week }) => ({ ...week, ...amounts }));
  }, [data, totalSupplyRaw]);

  const allSenders = useMemo(() => Array.from(new Set(data?.map((item) => formatAddress(item.sender)) ?? [])), [data]);

  const seriesConfig: ChartConfig = { ...chartConfig, ...sourceSeries(allSenders) };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div>Lords Rewards per Week</div>
        <div className="flex items-center space-x-4">
          <Label htmlFor="time-period" className="text-sm font-medium">
            Time Period:
          </Label>
          <RadioGroup value={currentSelectedPeriod} onValueChange={handlePeriodChange} className="flex space-x-2">
            <div className="flex items-center space-x-1">
              <RadioGroupItem value="3m" id="3m" />
              <Label htmlFor="3m" className="text-sm">
                3m
              </Label>
            </div>
            <div className="flex items-center space-x-1">
              <RadioGroupItem value="6m" id="6m" />
              <Label htmlFor="6m" className="text-sm">
                6m
              </Label>
            </div>
            <div className="flex items-center space-x-1">
              <RadioGroupItem value="1y" id="1y" />
              <Label htmlFor="1y" className="text-sm">
                1y
              </Label>
            </div>
          </RadioGroup>
        </div>
      </CardHeader>

      <ChartContainer
        config={seriesConfig}
        className="max-h-[800px] min-h-[400px] sm:min-h-[260px] w-full overflow-x-auto"
      >
        {errorMessage ? (
          <div className="text-destructive p-6 text-sm">{errorMessage}</div>
        ) : isLoading ? (
          <div className="p-6 text-sm text-muted-foreground">Loading chart data...</div>
        ) : parsedData.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">No rewards data is available for this period.</div>
        ) : (
          <BarChart data={parsedData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              dataKey="week"
              label={{
                value: "Week Starting",
                position: "insideBottomLeft",
                offset: -5,
              }}
            />
            <YAxis
              yAxisId="amount"
              label={{
                value: "Total Lords Rewards",
                angle: -90,
                position: "insideLeft",
                offset: 6,
                style: { textAnchor: "middle" },
              }}
            />
            <YAxis
              yAxisId="apy"
              orientation="right"
              dataKey="apy"
              label={{
                value: "% APY (4 year lock)",
                angle: -90,
                position: "outside",
                offset: 25,
              }}
            />
            <ChartTooltip content={<ChartTooltipContent className="max-sm:max-w-52 [&_.font-mono]:pl-2" />} />
            <ChartLegend itemSorter={null} content={<ChartLegendContent className="flex-wrap gap-y-1" />} />

            {/* Stacked bars for each source */}
            {allSenders.map((sender, index) => (
              <Bar
                key={sender}
                dataKey={sender}
                stackId="rewards"
                yAxisId="amount"
                fill={`var(--color-${sender})`}
                stroke={`var(--color-${sender})`}
                radius={index === allSenders.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
              />
            ))}

            <Line
              dataKey="apy"
              type="monotone"
              yAxisId="apy"
              stroke="var(--color-apy)"
              fill="var(--color-apy)"
              activeDot={{ r: 8 }}
            />
          </BarChart>
        )}
      </ChartContainer>
    </Card>
  );
}
