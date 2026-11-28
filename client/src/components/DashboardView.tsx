import React from "react";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  DollarSign,
  FlaskConical,
  Scale,
  Sparkles,
  Sprout,
  Thermometer,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { BootstrapData, NavTab } from "../types";

interface Props {
  data: BootstrapData;
  isDark?: boolean;
  onNavigate: (tab: NavTab) => void;
  onOpenAi: () => void;
}

export function DashboardView({ data, isDark = false, onNavigate, onOpenAi }: Props) {
  const strainMap = new Map(data.strains.map((s) => [s.id, s]));

  // Aggregate harvest kg by species
  const harvestBySpeciesMap = new Map<string, number>();
  for (const h of data.harvests) {
    const name = strainMap.get(h.strain_id)?.common_name || "Other";
    harvestBySpeciesMap.set(name, Number(((harvestBySpeciesMap.get(name) || 0) + h.weight_kg).toFixed(2)));
  }
  const harvestChart = Array.from(harvestBySpeciesMap.entries())
    .map(([name, kg]) => ({ name, kg }))
    .sort((a, b) => b.kg - a.kg);

  // Aggregate sales AUD by channel
  const channelLabels: Record<string, string> = {
    farmers_market: "Farmers Market",
    wholesale_chef: "Wholesale Chefs",
    online_shop: "Online Shop",
    farm_gate: "Farm Gate",
    csa_box: "CSA Boxes",
  };
  const salesByChannelMap = new Map<string, number>();
  for (const s of data.sales) {
    const label = channelLabels[s.channel] || s.channel;
    salesByChannelMap.set(label, Number(((salesByChannelMap.get(label) || 0) + s.total_aud).toFixed(2)));
  }
  const salesChart = Array.from(salesByChannelMap.entries()).map(([channel, aud]) => ({ channel, aud }));

  const activeFruiting = data.batches.filter((b) => b.stage === "fruiting").slice(0, 6);
  const latestRooms = new Map<string, (typeof data.environmentLogs)[0]>();
  for (const log of data.environmentLogs) {
    if (!latestRooms.has(log.room_name)) latestRooms.set(log.room_name, log);
  }

  const gridStroke = isDark ? "#24362d" : "#efe8da";
  const axisTickColor = isDark ? "#9eb0a3" : "#5a564e";
  const barPrimaryFill = isDark ? "#5ea981" : "#1f3a2e";
  const barOchreFill = isDark ? "#e2a94c" : "#c8892f";

  return (
    <div className="space-y-6">
      {/* Quick Hero Action Strip */}
      <div className="ftf-card p-5 bg-gradient-to-r from-[#1f3a2e] to-[#2c4e3e] dark:from-[#162b21] dark:to-[#1f3f31] text-[#fbf8f2] flex flex-col md:flex-row md:items-center justify-between gap-4 border-[#1f3a2e] dark:border-[#2c4d3e]">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-[#e2b46b]">
            Field to Forest Farm · Koonorigan NSW
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold mt-0.5">Mushroom Operations Dashboard</h1>
          <p className="text-sm text-[#d6e1d7] mt-1">
            Agar-to-customer lot traceability, live recipe scaling, biological efficiency, and AI voice/text farm logging.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={onOpenAi} className="ftf-btn ftf-btn-ochre">
            <Sparkles className="w-4 h-4" /> AI Quick-Log
          </button>
          <button onClick={() => onNavigate("batches")} className="ftf-btn bg-white/15 text-white hover:bg-white/25">
            + New Batch
          </button>
          <button onClick={() => onNavigate("harvests")} className="ftf-btn bg-white/15 text-white hover:bg-white/25">
            + Log Harvest
          </button>
        </div>
      </div>

      {/* Operational Alerts */}
      {data.alerts.length > 0 ? (
        <div className="space-y-2">
          {data.alerts.map((a, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onNavigate(a.tab as NavTab)}
              className={`w-full text-left rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 transition ${
                a.level === "warn"
                  ? "bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40 text-amber-950 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-500/20"
                  : "bg-[#f5efe3] dark:bg-[#1a2821] border-[#e2d6be] dark:border-[#2b3f35] text-[#1f3a2e] dark:text-[#dce7de] hover:bg-[#efe6d4] dark:hover:bg-[#22342b]"
              }`}
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-[#c8892f] dark:text-[#e2a94c]" />
                {a.message}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0 opacity-60" />
            </button>
          ))}
        </div>
      ) : null}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
        <div className="ftf-card p-4">
          <div className="text-xs font-medium text-[#6e6a60] dark:text-[#9eb0a3] flex items-center gap-1.5">
            <Sprout className="w-3.5 h-3.5 text-[#1f3a2e] dark:text-[#7ec39a]" /> Fruiting Blocks
          </div>
          <div className="text-2xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">{data.kpis.activeFruitingBlocks}</div>
          <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">Active in grow rooms</div>
        </div>

        <div className="ftf-card p-4">
          <div className="text-xs font-medium text-[#6e6a60] dark:text-[#9eb0a3] flex items-center gap-1.5">
            <FlaskConical className="w-3.5 h-3.5 text-[#1f3a2e] dark:text-[#7ec39a]" /> Incubating Units
          </div>
          <div className="text-2xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">{data.kpis.activeIncubatingUnits}</div>
          <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">Grain + bulk bags</div>
        </div>

        <div className="ftf-card p-4">
          <div className="text-xs font-medium text-[#6e6a60] dark:text-[#9eb0a3] flex items-center gap-1.5">
            <Scale className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> 30d Harvest
          </div>
          <div className="text-2xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">{data.kpis.harvest30Kg} kg</div>
          <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">Fresh weight logged</div>
        </div>

        <div className="ftf-card p-4">
          <div className="text-xs font-medium text-[#6e6a60] dark:text-[#9eb0a3]">Avg Bio Efficiency</div>
          <div className="text-2xl font-display font-bold text-[#c8892f] dark:text-[#e2a94c] mt-1">
            {data.kpis.avgBePct !== null ? `${data.kpis.avgBePct}%` : "—"}
          </div>
          <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">Wet yield / dry sub</div>
        </div>

        <div className="ftf-card p-4">
          <div className="text-xs font-medium text-[#6e6a60] dark:text-[#9eb0a3]">Contam Rate</div>
          <div
            className={`text-2xl font-display font-bold mt-1 ${
              data.kpis.contamRatePct > 8 ? "text-red-700 dark:text-red-400" : "text-[#1f3a2e] dark:text-[#eef3ec]"
            }`}
          >
            {data.kpis.contamRatePct}%
          </div>
          <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">Across all batches</div>
        </div>

        <div className="ftf-card p-4">
          <div className="text-xs font-medium text-[#6e6a60] dark:text-[#9eb0a3] flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5 text-[#c8892f] dark:text-[#e2a94c]" /> 30d Revenue
          </div>
          <div className="text-2xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">
            ${data.kpis.revenue30Aud.toLocaleString("en-AU", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
          </div>
          <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">{data.kpis.activeStockPacks} packs in stock</div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="ftf-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Harvest Weight by Species (kg)</h3>
            <button onClick={() => onNavigate("harvests")} className="text-xs font-semibold text-[#c8892f] dark:text-[#e2a94c] hover:underline">
              View harvests →
            </button>
          </div>
          {harvestChart.length > 0 ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={harvestChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: axisTickColor }} />
                  <YAxis tick={{ fontSize: 11, fill: axisTickColor }} />
                  <Tooltip />
                  <Bar dataKey="kg" fill={barPrimaryFill} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-44 flex flex-col items-center justify-center text-center text-sm text-[#7c7669] dark:text-[#9eb0a3] bg-[#fbf8f2] dark:bg-[#1a2821] rounded-xl p-4">
              <Scale className="w-6 h-6 mb-2 text-[#c8892f]" />
              No harvests logged yet — use <strong>AI Quick-Log</strong> or <strong>+ Log Harvest</strong> to start tracking yields &amp; BE%.
            </div>
          )}
        </div>

        <div className="ftf-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Revenue by Sales Channel (AUD)</h3>
            <button onClick={() => onNavigate("sales")} className="text-xs font-semibold text-[#c8892f] dark:text-[#e2a94c] hover:underline">
              View sales →
            </button>
          </div>
          {salesChart.length > 0 ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={salesChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis dataKey="channel" tick={{ fontSize: 11, fill: axisTickColor }} />
                  <YAxis tick={{ fontSize: 11, fill: axisTickColor }} />
                  <Tooltip />
                  <Bar dataKey="aud" fill={barOchreFill} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-44 flex flex-col items-center justify-center text-center text-sm text-[#7c7669] dark:text-[#9eb0a3] bg-[#fbf8f2] dark:bg-[#1a2821] rounded-xl p-4">
              <DollarSign className="w-6 h-6 mb-2 text-[#c8892f]" />
              No sales logged yet — record farmers market, chef wholesale, or farm gate sales to see channel totals.
            </div>
          )}
        </div>
      </div>

      {/* Active Fruiting & Latest Room Climate */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="ftf-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <Boxes className="w-4 h-4 text-[#c8892f]" /> Active Fruiting Batches
            </h3>
            <button onClick={() => onNavigate("batches")} className="text-xs font-semibold text-[#1f3a2e] dark:text-[#a8d8ba] hover:underline">
              Full Pipeline →
            </button>
          </div>
          {activeFruiting.length > 0 ? (
            <div className="space-y-2.5">
              {activeFruiting.map((b) => {
                const s = strainMap.get(b.strain_id);
                return (
                  <div key={b.id} className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#eae1cf] dark:border-[#2a3e34] p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-mono-code text-xs font-semibold text-[#c8892f] dark:text-[#e2a94c]">{b.lot_code}</div>
                      <div className="font-semibold text-sm text-[#1f3a2e] dark:text-[#eef3ec]">
                        {s?.common_name || b.strain_id} · {b.unit_count} × {b.unit_weight_kg}kg
                      </div>
                      <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">{b.location} · Started fruiting {b.fruiting_start_date || b.inoculation_date}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-[#1f3a2e] dark:text-[#eef3ec]">{b.harvested_kg} kg</div>
                      <div className="text-[11px] text-emerald-800 dark:text-emerald-400 font-semibold">
                        {b.biological_efficiency_pct !== null ? `${b.biological_efficiency_pct}% BE` : "Awaiting 1st flush"}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-[#7c7669] dark:text-[#9eb0a3] bg-[#fbf8f2] dark:bg-[#1a2821] rounded-xl p-4">
              No batches currently in fruiting stage. Advance an incubating batch or create one in <strong>Production</strong>.
            </p>
          )}
        </div>

        <div className="ftf-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <Thermometer className="w-4 h-4 text-[#c8892f]" /> Latest Room Conditions
            </h3>
            <button onClick={() => onNavigate("environment")} className="text-xs font-semibold text-[#1f3a2e] dark:text-[#a8d8ba] hover:underline">
              Climate Log →
            </button>
          </div>
          {latestRooms.size > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {Array.from(latestRooms.values()).map((r) => (
                <div key={r.id} className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#eae1cf] dark:border-[#2a3e34] p-3">
                  <div className="font-semibold text-sm text-[#1f3a2e] dark:text-[#eef3ec]">{r.room_name}</div>
                  <div className="text-[11px] text-[#7c7669] dark:text-[#84998b] font-mono-code mb-2">{r.logged_at}</div>
                  <div className="flex flex-wrap gap-2 text-xs font-semibold">
                    {r.temp_c != null ? <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#141f1a] border border-[#e2d8c5] dark:border-[#2f453a]">{r.temp_c}°C</span> : null}
                    {r.humidity_pct != null ? <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#141f1a] border border-[#e2d8c5] dark:border-[#2f453a]">{r.humidity_pct}% RH</span> : null}
                    {r.co2_ppm != null ? <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#141f1a] border border-[#e2d8c5] dark:border-[#2f453a]">{r.co2_ppm} ppm CO₂</span> : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#7c7669] dark:text-[#9eb0a3] bg-[#fbf8f2] dark:bg-[#1a2821] rounded-xl p-4">
              No room climate readings logged yet — log Temp, Humidity %, and CO₂ ppm manually or by voice via <strong>AI Quick-Log</strong>.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
