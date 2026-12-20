import {
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { METRICS, type ScoredWork, SERIES_COLORS } from "../../../shared/scoring.ts";

/** `compact` uses the short criterion names, for small charts where the full labels get clipped. */
export function PaperRadar({
  items,
  height = 280,
  showLegend = false,
  compact = false,
}: {
  items: ScoredWork[];
  height?: number;
  showLegend?: boolean;
  compact?: boolean;
}) {
  const data = METRICS.map((m) => {
    const row: Record<string, string | number | null> = { metric: compact ? m.short : m.label };
    // A missing criterion is drawn at the centre; the tables label it "not measured".
    for (const [i, it] of items.entries()) row[`s${i}`] = it.metrics[m.key] ?? 0;
    return row;
  });
  return (
    <ResponsiveContainer width="100%" height={height}>
      <RadarChart data={data} outerRadius={compact ? "62%" : "72%"}>
        <PolarGrid stroke="var(--border)" />
        <PolarAngleAxis dataKey="metric" tick={{ fontSize: compact ? 10 : 11, fill: "var(--muted-foreground)" }} />
        <PolarRadiusAxis
          angle={90}
          domain={[0, 10]}
          tickCount={6}
          tick={{ fontSize: 9, fill: "var(--muted-foreground)" }}
          axisLine={false}
        />
        {items.map((it, i) => (
          <Radar
            key={it.work.id}
            name={shortTitle(it.work.display_name)}
            dataKey={`s${i}`}
            stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
            fill={SERIES_COLORS[i % SERIES_COLORS.length]}
            fillOpacity={items.length > 1 ? 0.12 : 0.3}
            strokeWidth={2}
            dot={{ r: 2.5 }}
          />
        ))}
        <Tooltip
          contentStyle={{
            borderRadius: 8,
            fontSize: 12,
            background: "var(--popover)",
            color: "var(--popover-foreground)",
            border: "1px solid var(--border)",
          }}
        />
        {showLegend && <Legend wrapperStyle={{ fontSize: 12 }} />}
      </RadarChart>
    </ResponsiveContainer>
  );
}

export function shortTitle(t: string, n = 38) {
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
}
