import { CloudRain } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { WeatherResult } from "@/types/domain";

export function WeatherChartCard({
  weather,
  busy,
  onFetch,
}: {
  weather: WeatherResult | null;
  busy: boolean;
  onFetch: () => void;
}) {
  return (
    <section className="card-elevated p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
            <CloudRain className="h-5 w-5 text-sky-700" />
            <span>7-Day Rainfall Evidence Chart (Open-Meteo)</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Real archived district rainfall around your incident date (yellow bar = reported loss date).
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onFetch}
          className="rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800 disabled:opacity-60"
        >
          {busy ? "Fetching…" : weather ? "Refresh Weather" : "Load Rainfall Chart"}
        </button>
      </div>

      {weather ? (
        <div className="mt-4 space-y-3">
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-950">
            <strong>{weather.status}:</strong> {weather.summary}
          </div>

          {weather.series && weather.series.length > 0 ? (
            <div className="h-56 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weather.series} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(v: string) => v.slice(5)}
                    tick={{ fontSize: 11, fill: "#475569" }}
                  />
                  <YAxis unit=" mm" tick={{ fontSize: 11, fill: "#475569" }} />
                  <Tooltip
                    formatter={(value) => [`${String(value ?? 0)} mm`, "Rainfall"]}
                    labelFormatter={(label) => `Date: ${String(label)}`}
                  />
                  <Bar dataKey="precipitation_mm" radius={[6, 6, 0, 0]}>
                    {weather.series.map((entry) => (
                      <Cell
                        key={entry.date}
                        fill={entry.is_incident_date ? "#d97706" : "#0284c7"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : null}

          <p className="text-[11px] italic text-slate-500">{weather.disclaimer}</p>
        </div>
      ) : (
        <p className="mt-3 text-xs text-slate-500">
          Click <strong>Load Rainfall Chart</strong> to pull live historical precipitation data from Open-Meteo for your claim's district and incident window.
        </p>
      )}
    </section>
  );
}
