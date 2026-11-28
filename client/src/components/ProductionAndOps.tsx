import React, { useState } from "react";
import {
  AlertOctagon,
  Boxes,
  CheckCircle2,
  Download,
  GitBranch,
  Package,
  Plus,
  Scale,
  ShoppingBag,
  Thermometer,
  Trash2,
  Wind,
  Droplets,
  X,
} from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api";
import type { BootstrapData, ProductionBatch, SaleOrder } from "../types";

interface Props {
  data: BootstrapData;
  isDark?: boolean;
  onChanged: (msg: string) => Promise<void>;
}

const STAGE_STYLES: Record<ProductionBatch["stage"], string> = {
  prep: "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300",
  sterilising: "bg-orange-100 dark:bg-orange-500/20 text-orange-900 dark:text-orange-300",
  inoculated: "bg-indigo-100 dark:bg-indigo-500/20 text-indigo-900 dark:text-indigo-300",
  incubating: "bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300",
  colonised: "bg-teal-100 dark:bg-teal-500/20 text-teal-900 dark:text-teal-300",
  fruiting: "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300",
  resting: "bg-sky-100 dark:bg-sky-500/20 text-sky-900 dark:text-sky-300",
  completed: "bg-neutral-200 dark:bg-neutral-700/60 text-neutral-700 dark:text-neutral-300",
  contaminated: "bg-red-100 dark:bg-red-500/20 text-red-900 dark:text-red-300",
  spent_compost: "bg-stone-200 dark:bg-stone-700/60 text-stone-700 dark:text-stone-300",
};

// ============================================================================
// 1. PRODUCTION PIPELINE (GRAIN SPAWN + BULK SUBSTRATE + INCUBATION + FRUITING)
// ============================================================================
export function ProductionBatchesView({ data, onChanged }: Props) {
  const [filter, setFilter] = useState<"active" | "grain_spawn" | "bulk_substrate" | "fruiting" | "all">("active");
  const [showForm, setShowForm] = useState(false);
  const [traceBatch, setTraceBatch] = useState<ProductionBatch | null>(null);
  const [contamTarget, setContamTarget] = useState<ProductionBatch | null>(null);
  const [contamCount, setContamCount] = useState("1");
  const [contamType, setContamType] = useState("Trichoderma (Green Mold)");
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    batch_type: "bulk_substrate" as ProductionBatch["batch_type"],
    strain_id: data.strains[0]?.id || "",
    recipe_id: data.recipes.find((r) => r.category === "bulk_substrate")?.id || "",
    parent_culture_id: "",
    parent_batch_id: "",
    unit_count: "12",
    unit_weight_kg: "2.5",
    dry_substrate_weight_kg: "",
    spawn_rate_pct: "10",
    vessel_type: "Unicorn 14A 5lb Filter Bag",
    sterilisation_method: "autoclave_15psi",
    sterilisation_minutes: "150",
    inoculation_date: data.today,
    stage: "incubating" as ProductionBatch["stage"],
    location: "Incubation Room",
    notes: "",
  });

  const strainMap = new Map(data.strains.map((s) => [s.id, s]));
  const recipeMap = new Map(data.recipes.map((r) => [r.id, r]));
  const cultureMap = new Map(data.cultures.map((c) => [c.id, c]));
  const batchMap = new Map(data.batches.map((b) => [b.id, b]));

  const filtered = data.batches.filter((b) => {
    if (filter === "active") return !["completed", "spent_compost"].includes(b.stage);
    if (filter === "fruiting") return b.stage === "fruiting";
    if (filter === "grain_spawn" || filter === "bulk_substrate") return b.batch_type === filter;
    return true;
  });

  const submitBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.saveBatch({
        ...form,
        recipe_id: form.recipe_id || null,
        parent_culture_id: form.parent_culture_id || null,
        parent_batch_id: form.parent_batch_id || null,
        unit_count: Number(form.unit_count),
        unit_weight_kg: Number(form.unit_weight_kg),
        dry_substrate_weight_kg: form.dry_substrate_weight_kg ? Number(form.dry_substrate_weight_kg) : null,
        spawn_rate_pct: form.spawn_rate_pct ? Number(form.spawn_rate_pct) : null,
        sterilisation_minutes: form.sterilisation_minutes ? Number(form.sterilisation_minutes) : null,
      });
      setShowForm(false);
      await onChanged(`Batch ${res.lot_code} created!`);
    } finally {
      setSaving(false);
    }
  };

  const advanceStage = async (b: ProductionBatch, patch: Record<string, unknown>, label: string) => {
    await api.updateBatchStage(b.id, patch);
    await onChanged(`${b.lot_code}: ${label}`);
  };

  const submitContam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contamTarget) return;
    const nextContam = Math.min(contamTarget.unit_count, (contamTarget.contaminated_units || 0) + Number(contamCount || 1));
    const allLost = nextContam >= contamTarget.unit_count;
    await api.updateBatchStage(contamTarget.id, {
      stage: allLost ? "contaminated" : contamTarget.stage,
      contaminated_units: nextContam,
      contamination_type: contamType,
      append_note: `Reported ${contamCount} contaminated unit(s): ${contamType}`,
    });
    setContamTarget(null);
    await onChanged(`Updated contamination log for ${contamTarget.lot_code}.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Production Pipeline</h2>
          <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
            Track grain spawn inoculation, bulk substrate blocks, incubation, shake dates, fruiting, contamination %, and BE%.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={api.csvExportUrl("production_batches")} className="ftf-btn ftf-btn-outline">
            <Download className="w-4 h-4" /> CSV
          </a>
          <button
            onClick={() => {
              setForm((f) => ({
                ...f,
                batch_type: "grain_spawn",
                recipe_id: data.recipes.find((r) => r.category === "grain_spawn")?.id || "",
                unit_weight_kg: "2.0",
                vessel_type: "Unicorn 3T Spawn Bag",
              }));
              setShowForm(true);
            }}
            className="ftf-btn ftf-btn-outline"
          >
            + Grain Spawn
          </button>
          <button
            onClick={() => {
              setForm((f) => ({
                ...f,
                batch_type: "bulk_substrate",
                recipe_id: data.recipes.find((r) => r.category === "bulk_substrate")?.id || "",
                unit_weight_kg: "2.5",
                vessel_type: "Unicorn 14A 5lb Block",
              }));
              setShowForm(true);
            }}
            className="ftf-btn ftf-btn-primary"
          >
            <Plus className="w-4 h-4" /> Bulk Substrate Batch
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["active", "All Active"],
            ["grain_spawn", "Grain Spawn"],
            ["bulk_substrate", "Bulk Substrate"],
            ["fruiting", "In Fruiting Now"],
            ["all", "All History"],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            onClick={() => setFilter(k)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
              filter === k ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white" : "bg-white dark:bg-[#141f1a] border border-[#e0d7c5] dark:border-[#2a3f34] text-[#1f3a2e] dark:text-[#d5e1d7]"
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {showForm ? (
        <form onSubmit={submitBatch} className="ftf-card p-5 space-y-4 border-2 border-[#1f3a2e]/25 dark:border-[#3c604e]">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <Boxes className="w-4 h-4 text-[#c8892f]" />
              New {form.batch_type === "grain_spawn" ? "Grain Spawn" : "Bulk Substrate"} Batch
            </h3>
            <button type="button" onClick={() => setShowForm(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Batch Type</label>
              <select
                className="ftf-input"
                value={form.batch_type}
                onChange={(e) => setForm({ ...form, batch_type: e.target.value as ProductionBatch["batch_type"] })}
              >
                <option value="grain_spawn">Grain Spawn</option>
                <option value="bulk_substrate">Bulk Substrate Blocks / Bags</option>
                <option value="fruiting_log">Outdoor Log / Bed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Species / Strain *</label>
              <select className="ftf-input" required value={form.strain_id} onChange={(e) => setForm({ ...form, strain_id: e.target.value })}>
                {data.strains.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.common_name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Recipe Used</label>
              <select className="ftf-input" value={form.recipe_id} onChange={(e) => setForm({ ...form, recipe_id: e.target.value })}>
                <option value="">— Optional —</option>
                {data.recipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            {form.batch_type === "grain_spawn" ? (
              <div>
                <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Inoculated From Culture</label>
                <select className="ftf-input" value={form.parent_culture_id} onChange={(e) => setForm({ ...form, parent_culture_id: e.target.value })}>
                  <option value="">— Select LC / Agar —</option>
                  {data.cultures.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.lot_code} ({c.culture_type})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Parent Grain Spawn Lot</label>
                <select className="ftf-input" value={form.parent_batch_id} onChange={(e) => setForm({ ...form, parent_batch_id: e.target.value })}>
                  <option value="">— Select Grain Spawn —</option>
                  {data.batches
                    .filter((b) => b.batch_type === "grain_spawn")
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.lot_code} ({strainMap.get(b.strain_id)?.common_name})
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Unit Count (Bags / Blocks)</label>
              <input type="number" min="1" className="ftf-input" value={form.unit_count} onChange={(e) => setForm({ ...form, unit_count: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Weight per Unit (kg wet)</label>
              <input type="number" step="0.1" className="ftf-input" value={form.unit_weight_kg} onChange={(e) => setForm({ ...form, unit_weight_kg: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Dry Substrate Total (kg, for BE%)</label>
              <input
                type="number"
                step="0.1"
                className="ftf-input"
                placeholder="Auto 40% of wet"
                value={form.dry_substrate_weight_kg}
                onChange={(e) => setForm({ ...form, dry_substrate_weight_kg: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Spawn Rate (%)</label>
              <input type="number" step="0.5" className="ftf-input" value={form.spawn_rate_pct} onChange={(e) => setForm({ ...form, spawn_rate_pct: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Inoculation Date</label>
              <input type="date" className="ftf-input" value={form.inoculation_date} onChange={(e) => setForm({ ...form, inoculation_date: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Starting Stage</label>
              <select className="ftf-input" value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value as ProductionBatch["stage"] })}>
                <option value="prep">Prep</option>
                <option value="sterilising">Sterilising</option>
                <option value="inoculated">Inoculated</option>
                <option value="incubating">Incubating</option>
                <option value="colonised">Colonised</option>
                <option value="fruiting">Fruiting</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Location / Rack</label>
              <input className="ftf-input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Bag / Vessel Type</label>
              <input className="ftf-input" value={form.vessel_type} onChange={(e) => setForm({ ...form, vessel_type: e.target.value })} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Notes</label>
            <input className="ftf-input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Autoclave run details, substrate moisture feel, cleanroom notes..." />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="ftf-btn ftf-btn-outline">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="ftf-btn ftf-btn-primary">
              Create Batch
            </button>
          </div>
        </form>
      ) : null}

      {contamTarget ? (
        <form onSubmit={submitContam} className="ftf-card p-4 border-2 border-red-300 dark:border-red-500/50 bg-red-50/40 dark:bg-red-950/35 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-red-900 dark:text-red-300 flex items-center gap-1.5">
              <AlertOctagon className="w-4 h-4" /> Log Contamination on {contamTarget.lot_code}
            </h4>
            <button type="button" onClick={() => setContamTarget(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-red-900 dark:text-red-300 mb-1">Affected Units</label>
              <input type="number" min="1" max={contamTarget.unit_count} className="ftf-input" value={contamCount} onChange={(e) => setContamCount(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-red-900 dark:text-red-300 mb-1">Contamination Type</label>
              <input className="ftf-input" value={contamType} onChange={(e) => setContamType(e.target.value)} placeholder="Trichoderma, Wet spot / Bacillus, Cobweb, Neurospora..." />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setContamTarget(null)} className="ftf-btn ftf-btn-outline">
              Cancel
            </button>
            <button type="submit" className="ftf-btn bg-red-700 text-white hover:bg-red-800">
              Record Contamination
            </button>
          </div>
        </form>
      ) : null}

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="ftf-card p-8 text-center text-sm text-[#7c7669] dark:text-[#9eb0a3]">
            No batches in this view yet. Add a <strong>Grain Spawn</strong> or <strong>Bulk Substrate</strong> batch above, or speak it into <strong>AI Quick-Log</strong>.
          </div>
        ) : (
          filtered.map((b) => {
            const s = strainMap.get(b.strain_id);
            const r = b.recipe_id ? recipeMap.get(b.recipe_id) : null;
            const pCul = b.parent_culture_id ? cultureMap.get(b.parent_culture_id) : null;
            const pBat = b.parent_batch_id ? batchMap.get(b.parent_batch_id) : null;
            return (
              <div key={b.id} className="ftf-card p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono-code text-xs font-bold text-[#c8892f] dark:text-[#e2a94c]">{b.lot_code}</span>
                      <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full uppercase ${STAGE_STYLES[b.stage]}`}>
                        {b.stage.replace("_", " ")}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#f5efe3] dark:bg-[#1e3128] text-[#1f3a2e] dark:text-[#a8d8ba]">
                        {b.batch_type === "grain_spawn" ? "Grain Spawn" : b.batch_type === "fruiting_log" ? "Log / Bed" : "Bulk Substrate"}
                      </span>
                      {b.contaminated_units > 0 ? (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-500/20 text-red-900 dark:text-red-300">
                          {b.contaminated_units}/{b.unit_count} contam ({b.contamination_pct}%)
                        </span>
                      ) : null}
                    </div>
                    <h4 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] text-base mt-1">
                      {s?.common_name || b.strain_id} — {b.unit_count} × {b.unit_weight_kg} kg ({b.total_wet_weight_kg} kg wet)
                    </h4>
                  </div>

                  <div className="flex items-center gap-2">
                    <button onClick={() => setTraceBatch(b)} className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#f5efe3] dark:bg-[#1e3128] text-[#1f3a2e] dark:text-[#a8d8ba] hover:bg-[#ebe1cd] dark:hover:bg-[#274034] inline-flex items-center gap-1">
                      <GitBranch className="w-3.5 h-3.5" /> Trace
                    </button>
                    <button
                      onClick={async () => {
                        if (confirm(`Delete batch ${b.lot_code}?`)) {
                          await api.deleteBatch(b.id);
                          await onChanged(`Deleted ${b.lot_code}.`);
                        }
                      }}
                      className="text-neutral-400 hover:text-red-600 dark:hover:text-red-400 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-xs bg-[#fbf8f2] dark:bg-[#1a2821] rounded-xl p-2.5 border border-[#eee5d4] dark:border-[#2a3e34]">
                  <div>
                    <span className="text-[#7c7669] dark:text-[#9eb0a3] block">Location</span>
                    <strong>{b.location || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[#7c7669] dark:text-[#9eb0a3] block">Inoculated</span>
                    <strong>{b.inoculation_date || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[#7c7669] dark:text-[#9eb0a3] block">Recipe</span>
                    <strong className="truncate block">{r?.name || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[#7c7669] dark:text-[#9eb0a3] block">Parent Lot</span>
                    <strong className="font-mono-code">{pBat?.lot_code || pCul?.lot_code || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[#7c7669] dark:text-[#9eb0a3] block">Harvested</span>
                    <strong>{b.harvested_kg} kg ({b.flushes_logged} fl.)</strong>
                  </div>
                  <div>
                    <span className="text-[#7c7669] dark:text-[#9eb0a3] block">Bio Efficiency</span>
                    <strong className="text-[#c8892f] dark:text-[#e2a94c]">
                      {b.biological_efficiency_pct !== null ? `${b.biological_efficiency_pct}%` : b.dry_substrate_weight_kg ? `0% (${b.dry_substrate_weight_kg}kg dry)` : "—"}
                    </strong>
                  </div>
                </div>

                {b.notes ? <p className="text-xs text-[#4f4b43] dark:text-[#c4cfc5] whitespace-pre-wrap">{b.notes}</p> : null}

                {/* One-Tap Stage Actions */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {b.batch_type === "grain_spawn" && !b.shake_date ? (
                    <button
                      onClick={() => advanceStage(b, { shake_date: data.today, append_note: "Break & shake performed" }, "Shake logged")}
                      className="text-xs font-semibold px-3 py-1 rounded-full border border-[#d6cbb5] dark:border-[#30473c] text-[#1f3a2e] dark:text-[#d5e1d7] hover:bg-[#f5efe3] dark:hover:bg-[#22342b]"
                    >
                      Log Break &amp; Shake
                    </button>
                  ) : null}
                  {["prep", "sterilising", "inoculated"].includes(b.stage) ? (
                    <button
                      onClick={() => advanceStage(b, { stage: "incubating", location: "Incubation Room" }, "Moved to Incubating")}
                      className="text-xs font-semibold px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-500/30"
                    >
                      → Incubating
                    </button>
                  ) : null}
                  {["inoculated", "incubating"].includes(b.stage) ? (
                    <button
                      onClick={() => advanceStage(b, { stage: "colonised" }, "Marked 100% Colonised")}
                      className="text-xs font-semibold px-3 py-1 rounded-full bg-teal-100 dark:bg-teal-500/20 text-teal-900 dark:text-teal-300 hover:bg-teal-200 dark:hover:bg-teal-500/30"
                    >
                      → Colonised
                    </button>
                  ) : null}
                  {b.batch_type !== "grain_spawn" && ["incubating", "colonised", "resting"].includes(b.stage) ? (
                    <button
                      onClick={() => advanceStage(b, { stage: "fruiting", location: "Fruiting Room 1" }, "Moved to Fruiting Room")}
                      className="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-700 dark:bg-emerald-600 text-white hover:bg-emerald-800 dark:hover:bg-emerald-500"
                    >
                      → Move to Fruiting
                    </button>
                  ) : null}
                  {b.stage === "fruiting" ? (
                    <button
                      onClick={() => advanceStage(b, { stage: "spent_compost", location: "Rainforest Mulch / Compost" }, "Retired to Spent Compost")}
                      className="text-xs font-semibold px-3 py-1 rounded-full border border-[#d6cbb5] dark:border-[#30473c] text-[#5e5a52] dark:text-[#b6c6ba] hover:bg-[#f5efe3] dark:hover:bg-[#22342b]"
                    >
                      Retire → Rainforest Mulch
                    </button>
                  ) : null}
                  <button
                    onClick={() => {
                      setContamTarget(b);
                      setContamCount("1");
                    }}
                    className="text-xs font-semibold px-3 py-1 rounded-full border border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/15"
                  >
                    Report Contam
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Lot Traceability Modal */}
      {traceBatch ? (
        <div className="fixed inset-0 z-50 bg-black/50 dark:bg-black/75 flex items-center justify-center p-4" onClick={() => setTraceBatch(null)}>
          <div className="ftf-card max-w-lg w-full p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-[#c8892f]" /> Seed-to-Sale Trace: {traceBatch.lot_code}
              </h3>
              <button onClick={() => setTraceBatch(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-sm">
              {(() => {
                const parentBatch = traceBatch.parent_batch_id ? batchMap.get(traceBatch.parent_batch_id) : null;
                const parentCulture = traceBatch.parent_culture_id
                  ? cultureMap.get(traceBatch.parent_culture_id)
                  : parentBatch?.parent_culture_id
                    ? cultureMap.get(parentBatch.parent_culture_id)
                    : null;
                const childBatches = data.batches.filter((x) => x.parent_batch_id === traceBatch.id);
                const linkedHarvests = data.harvests.filter((h) => h.batch_id === traceBatch.id);
                return (
                  <>
                    <div className="p-3 rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#eae1cf] dark:border-[#2a3e34]">
                      <div className="text-[11px] font-bold uppercase text-[#7c7669] dark:text-[#9eb0a3]">1. Lab Genetics / Culture</div>
                      <div className="font-mono-code font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">
                        {parentCulture ? `${parentCulture.lot_code} (${parentCulture.culture_type} · ${parentCulture.generation})` : "Direct / unlinked culture"}
                      </div>
                    </div>
                    {parentBatch ? (
                      <div className="p-3 rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#eae1cf] dark:border-[#2a3e34]">
                        <div className="text-[11px] font-bold uppercase text-[#7c7669] dark:text-[#9eb0a3]">2. Parent Grain Spawn</div>
                        <div className="font-mono-code font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">
                          {parentBatch.lot_code} · Inoculated {parentBatch.inoculation_date}
                        </div>
                      </div>
                    ) : null}
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/40">
                      <div className="text-[11px] font-bold uppercase text-emerald-900 dark:text-emerald-300">Selected Batch</div>
                      <div className="font-mono-code font-bold text-[#1f3a2e] dark:text-[#eef3ec]">{traceBatch.lot_code}</div>
                      <div className="text-xs text-[#4f4b43] dark:text-[#c4cfc5] mt-0.5">
                        {traceBatch.unit_count} × {traceBatch.unit_weight_kg}kg · Stage: {traceBatch.stage} · Harvested: {traceBatch.harvested_kg}kg
                        {traceBatch.biological_efficiency_pct !== null ? ` (${traceBatch.biological_efficiency_pct}% BE)` : ""}
                      </div>
                    </div>
                    {childBatches.length > 0 ? (
                      <div className="p-3 rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#eae1cf] dark:border-[#2a3e34]">
                        <div className="text-[11px] font-bold uppercase text-[#7c7669] dark:text-[#9eb0a3]">Downstream Substrate Batches ({childBatches.length})</div>
                        {childBatches.map((cb) => (
                          <div key={cb.id} className="font-mono-code text-xs text-[#1f3a2e] dark:text-[#eef3ec]">
                            → {cb.lot_code} ({cb.unit_count} blocks · {cb.stage})
                          </div>
                        ))}
                      </div>
                    ) : null}
                    <div className="p-3 rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#eae1cf] dark:border-[#2a3e34]">
                      <div className="text-[11px] font-bold uppercase text-[#7c7669] dark:text-[#9eb0a3]">Harvest Flushes Logged ({linkedHarvests.length})</div>
                      {linkedHarvests.length > 0 ? (
                        linkedHarvests.map((h) => (
                          <div key={h.id} className="text-xs text-[#1f3a2e] dark:text-[#eef3ec]">
                            {h.harvest_date} · Flush #{h.flush_number} · <strong>{h.weight_kg} kg</strong> ({h.grade.replace("_", " ")})
                          </div>
                        ))
                      ) : (
                        <div className="text-xs text-[#7c7669] dark:text-[#9eb0a3]">No harvests recorded yet.</div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ============================================================================
// 2. GROWING CONDITIONS / ROOM ENVIRONMENT
// ============================================================================
export function EnvironmentView({ data, isDark = false, onChanged }: Props) {
  const [showForm, setShowForm] = useState(false);
  const [roomFilter, setRoomFilter] = useState("all");
  const [form, setForm] = useState({
    logged_at: `${data.today} ${new Date().toTimeString().slice(0, 5)}`,
    room_name: "Fruiting Room 1",
    temp_c: "18.5",
    humidity_pct: "88",
    co2_ppm: "650",
    fae_cycles_per_hr: "6",
    light_hours: "12",
    substrate_temp_c: "",
    observations: "",
    action_taken: "",
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.saveEnvironment(form);
    setShowForm(false);
    setForm((f) => ({ ...f, observations: "", action_taken: "" }));
    await onChanged(`Climate reading logged for ${form.room_name}.`);
  };

  const rooms = Array.from(new Set(data.environmentLogs.map((l) => l.room_name)));
  const filtered = data.environmentLogs.filter((l) => roomFilter === "all" || l.room_name === roomFilter);
  const chartData = [...filtered]
    .slice(0, 24)
    .reverse()
    .map((l) => ({
      time: l.logged_at.slice(5, 16),
      Temp: l.temp_c,
      RH: l.humidity_pct,
      CO2_x10: l.co2_ppm != null ? Number((l.co2_ppm / 10).toFixed(1)) : null,
    }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Growing Conditions &amp; Climate Log</h2>
          <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">Monitor temperature, humidity, CO₂, fresh air exchange, and lighting across lab, incubation, and fruiting rooms.</p>
        </div>
        <div className="flex gap-2">
          <a href={api.csvExportUrl("environment_logs")} className="ftf-btn ftf-btn-outline">
            <Download className="w-4 h-4" /> CSV
          </a>
          <button onClick={() => setShowForm(true)} className="ftf-btn ftf-btn-primary">
            <Plus className="w-4 h-4" /> Log Reading
          </button>
        </div>
      </div>

      {showForm ? (
        <form onSubmit={submit} className="ftf-card p-5 space-y-4 border-2 border-[#1f3a2e]/25 dark:border-[#3c604e]">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Log Room Climate Reading</h3>
            <button type="button" onClick={() => setShowForm(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Room</label>
              <select className="ftf-input" value={form.room_name} onChange={(e) => setForm({ ...form, room_name: e.target.value })}>
                <option>Fruiting Room 1</option>
                <option>Fruiting Room 2</option>
                <option>Incubation Room</option>
                <option>Lab / Flow Hood</option>
                <option>Cold Room</option>
                <option>Outdoor Shadehouse</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Date &amp; Time</label>
              <input className="ftf-input" value={form.logged_at} onChange={(e) => setForm({ ...form, logged_at: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Air Temp (°C)</label>
              <input type="number" step="0.1" className="ftf-input" value={form.temp_c} onChange={(e) => setForm({ ...form, temp_c: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Humidity (% RH)</label>
              <input type="number" step="0.5" className="ftf-input" value={form.humidity_pct} onChange={(e) => setForm({ ...form, humidity_pct: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">CO₂ (ppm)</label>
              <input type="number" className="ftf-input" value={form.co2_ppm} onChange={(e) => setForm({ ...form, co2_ppm: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">FAE Cycles / hr</label>
              <input type="number" step="0.5" className="ftf-input" value={form.fae_cycles_per_hr} onChange={(e) => setForm({ ...form, fae_cycles_per_hr: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Light (hrs/day)</label>
              <input type="number" step="0.5" className="ftf-input" value={form.light_hours} onChange={(e) => setForm({ ...form, light_hours: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Substrate Core (°C)</label>
              <input type="number" step="0.1" className="ftf-input" value={form.substrate_temp_c} onChange={(e) => setForm({ ...form, substrate_temp_c: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Observations</label>
              <input className="ftf-input" value={form.observations} onChange={(e) => setForm({ ...form, observations: e.target.value })} placeholder="Pinning density, cap colour, condensation..." />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Action Taken</label>
              <input className="ftf-input" value={form.action_taken} onChange={(e) => setForm({ ...form, action_taken: e.target.value })} placeholder="Increased exhaust fan timer, topped up ultrasonic fogger..." />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="ftf-btn ftf-btn-outline">
              Cancel
            </button>
            <button type="submit" className="ftf-btn ftf-btn-primary">
              Save Reading
            </button>
          </div>
        </form>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setRoomFilter("all")}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${roomFilter === "all" ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white" : "bg-white dark:bg-[#141f1a] border border-[#e0d7c5] dark:border-[#2a3f34] text-[#1f3a2e] dark:text-[#d5e1d7]"}`}
        >
          All Rooms
        </button>
        {rooms.map((r) => (
          <button
            key={r}
            onClick={() => setRoomFilter(r)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${roomFilter === r ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white" : "bg-white dark:bg-[#141f1a] border border-[#e0d7c5] dark:border-[#2a3f34] text-[#1f3a2e] dark:text-[#d5e1d7]"}`}
          >
            {r}
          </button>
        ))}
      </div>

      {chartData.length > 1 ? (
        <div className="ftf-card p-5">
          <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] mb-3 text-sm">Climate Trend (Temp °C · RH % · CO₂ ÷ 10)</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#24362d" : "#efe8da"} />
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: isDark ? "#9eb0a3" : "#5a564e" }} />
                <YAxis tick={{ fontSize: 11, fill: isDark ? "#9eb0a3" : "#5a564e" }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="Temp" stroke={isDark ? "#e2a94c" : "#c8892f"} strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="RH" stroke={isDark ? "#5ea981" : "#1f3a2e"} strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="CO2_x10" name="CO2 (÷10 ppm)" stroke={isDark ? "#94a3b8" : "#64748b"} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : null}

      <div className="ftf-card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#f5efe3] dark:bg-[#1a2821] text-[#1f3a2e] dark:text-[#c7d9cc] text-xs uppercase">
            <tr>
              <th className="p-3">Time</th>
              <th className="p-3">Room</th>
              <th className="p-3">Temp</th>
              <th className="p-3">RH %</th>
              <th className="p-3">CO₂</th>
              <th className="p-3">Notes / Action</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eee6d8] dark:divide-[#24362d]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-[#7c7669] dark:text-[#9eb0a3]">
                  No climate readings logged yet.
                </td>
              </tr>
            ) : (
              filtered.map((l) => (
                <tr key={l.id} className="hover:bg-[#fbf8f2] dark:hover:bg-[#1a2821]/70">
                  <td className="p-3 font-mono-code text-xs whitespace-nowrap">{l.logged_at}</td>
                  <td className="p-3 font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">{l.room_name}</td>
                  <td className="p-3 whitespace-nowrap">
                    {l.temp_c != null ? (
                      <span className="inline-flex items-center gap-1">
                        <Thermometer className="w-3.5 h-3.5 text-[#c8892f]" /> {l.temp_c}°C
                      </span>
                    ) : "—"}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    {l.humidity_pct != null ? (
                      <span className="inline-flex items-center gap-1">
                        <Droplets className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" /> {l.humidity_pct}%
                      </span>
                    ) : "—"}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    {l.co2_ppm != null ? (
                      <span className="inline-flex items-center gap-1">
                        <Wind className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" /> {l.co2_ppm} ppm
                      </span>
                    ) : "—"}
                  </td>
                  <td className="p-3 text-xs text-[#4f4b43] dark:text-[#c4cfc5]">
                    {l.observations}
                    {l.action_taken ? <div className="text-[#1f3a2e] dark:text-[#a8d8ba] font-medium">Action: {l.action_taken}</div> : null}
                  </td>
                  <td className="p-3 text-right">
                    <button
                      onClick={async () => {
                        await api.deleteEnvironment(l.id);
                        await onChanged("Deleted reading.");
                      }}
                      className="text-neutral-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// 3. HARVESTS
// ============================================================================
export function HarvestsView({ data, onChanged }: Props) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    harvest_date: data.today,
    batch_id: data.batches.find((b) => b.stage === "fruiting")?.id || "",
    strain_id: data.strains[0]?.id || "",
    flush_number: "1",
    weight_kg: "",
    dry_weight_kg: "",
    grade: "A_premium",
    harvester: "Luke",
    notes: "",
  });

  const strainMap = new Map(data.strains.map((s) => [s.id, s]));
  const batchMap = new Map(data.batches.map((b) => [b.id, b]));
  const totalKg = data.harvests.reduce((a, h) => a + h.weight_kg, 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.saveHarvest({
      ...form,
      batch_id: form.batch_id || null,
      flush_number: Number(form.flush_number || 1),
      weight_kg: Number(form.weight_kg),
      dry_weight_kg: form.dry_weight_kg ? Number(form.dry_weight_kg) : null,
    });
    setShowForm(false);
    setForm((f) => ({ ...f, weight_kg: "", dry_weight_kg: "", notes: "" }));
    await onChanged("Harvest recorded and Biological Efficiency updated!");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Harvest Yields</h2>
          <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
            Total logged: <strong>{totalKg.toFixed(2)} kg</strong> across {data.harvests.length} picks. Links directly to batches for automatic BE%.
          </p>
        </div>
        <div className="flex gap-2">
          <a href={api.csvExportUrl("harvests")} className="ftf-btn ftf-btn-outline">
            <Download className="w-4 h-4" /> CSV
          </a>
          <button onClick={() => setShowForm(true)} className="ftf-btn ftf-btn-primary">
            <Plus className="w-4 h-4" /> Log Harvest
          </button>
        </div>
      </div>

      {showForm ? (
        <form onSubmit={submit} className="ftf-card p-5 space-y-4 border-2 border-[#1f3a2e]/25 dark:border-[#3c604e]">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#c8892f]" /> Record Mushroom Harvest
            </h3>
            <button type="button" onClick={() => setShowForm(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Harvest Date</label>
              <input type="date" className="ftf-input" value={form.harvest_date} onChange={(e) => setForm({ ...form, harvest_date: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Source Batch (auto-selects strain)</label>
              <select
                className="ftf-input"
                value={form.batch_id}
                onChange={(e) => {
                  const bid = e.target.value;
                  const b = batchMap.get(bid);
                  setForm({ ...form, batch_id: bid, strain_id: b ? b.strain_id : form.strain_id });
                }}
              >
                <option value="">— Unlinked / Mixed —</option>
                {data.batches
                  .filter((b) => b.batch_type !== "grain_spawn")
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.lot_code} · {strainMap.get(b.strain_id)?.common_name} ({b.stage})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Species / Strain *</label>
              <select className="ftf-input" required value={form.strain_id} onChange={(e) => setForm({ ...form, strain_id: e.target.value })}>
                {data.strains.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.common_name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Flush #</label>
              <input type="number" min="1" className="ftf-input" value={form.flush_number} onChange={(e) => setForm({ ...form, flush_number: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Fresh Weight (kg) *</label>
              <input type="number" step="0.01" min="0.01" required className="ftf-input" placeholder="e.g. 4.8" value={form.weight_kg} onChange={(e) => setForm({ ...form, weight_kg: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Dry Weight (kg, optional)</label>
              <input type="number" step="0.01" className="ftf-input" value={form.dry_weight_kg} onChange={(e) => setForm({ ...form, dry_weight_kg: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Quality Grade</label>
              <select className="ftf-input" value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}>
                <option value="A_premium">Grade A — Retail / Chef</option>
                <option value="B_seconds">Grade B — Seconds</option>
                <option value="drying_extract">Drying / Extract Batch</option>
                <option value="cull">Cull / Compost</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Notes</label>
              <input className="ftf-input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Dense pom-poms, crisp caps..." />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="ftf-btn ftf-btn-outline">
              Cancel
            </button>
            <button type="submit" className="ftf-btn ftf-btn-primary">
              Save Harvest
            </button>
          </div>
        </form>
      ) : null}

      <div className="ftf-card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#f5efe3] dark:bg-[#1a2821] text-[#1f3a2e] dark:text-[#c7d9cc] text-xs uppercase">
            <tr>
              <th className="p-3">Date</th>
              <th className="p-3">Species</th>
              <th className="p-3">Batch Lot</th>
              <th className="p-3">Flush</th>
              <th className="p-3">Weight</th>
              <th className="p-3">Grade</th>
              <th className="p-3">Notes</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eee6d8] dark:divide-[#24362d]">
            {data.harvests.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-6 text-center text-[#7c7669] dark:text-[#9eb0a3]">
                  No harvests recorded yet.
                </td>
              </tr>
            ) : (
              data.harvests.map((h) => (
                <tr key={h.id} className="hover:bg-[#fbf8f2] dark:hover:bg-[#1a2821]/70">
                  <td className="p-3 font-mono-code text-xs">{h.harvest_date}</td>
                  <td className="p-3 font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">{strainMap.get(h.strain_id)?.common_name || h.strain_id}</td>
                  <td className="p-3 font-mono-code text-xs text-[#c8892f] dark:text-[#e2a94c]">{h.batch_id ? batchMap.get(h.batch_id)?.lot_code || h.batch_id : "—"}</td>
                  <td className="p-3">Flush #{h.flush_number}</td>
                  <td className="p-3 font-bold text-[#1f3a2e] dark:text-[#eef3ec]">
                    {h.weight_kg} kg{h.dry_weight_kg ? <span className="text-xs font-normal text-[#6e6a60] dark:text-[#9eb0a3]"> ({h.dry_weight_kg} kg dry)</span> : null}
                  </td>
                  <td className="p-3 text-xs capitalize">{h.grade.replace("_", " ")}</td>
                  <td className="p-3 text-xs text-[#4f4b43] dark:text-[#c4cfc5]">{h.notes}</td>
                  <td className="p-3 text-right">
                    <button
                      onClick={async () => {
                        await api.deleteHarvest(h.id);
                        await onChanged("Deleted harvest.");
                      }}
                      className="text-neutral-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// 4. PACKAGING & STOCK
// ============================================================================
export function PackagingView({ data, onChanged }: Props) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    strain_id: data.strains[0]?.id || "",
    product_name: "Fresh Lion's Mane 250g Punnet",
    product_form: "fresh_punnet",
    pack_size_g: "250",
    units_packed: "20",
    unit_price_aud: "12",
    packed_date: data.today,
    best_before_date: "",
    storage_location: "Cool Room 2C",
    notes: "",
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.savePackage({
      ...form,
      strain_id: form.strain_id || null,
      pack_size_g: form.pack_size_g ? Number(form.pack_size_g) : null,
      units_packed: Number(form.units_packed),
      unit_price_aud: Number(form.unit_price_aud),
    });
    setShowForm(false);
    await onChanged(`Packaged lot ${res.lot_code} added to inventory!`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Packaging &amp; Traceable Stock</h2>
          <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">Fresh punnets, wholesale boxes, dried pouches, dual extracts, and grow kits with automatic lot codes.</p>
        </div>
        <div className="flex gap-2">
          <a href={api.csvExportUrl("inventory_packages")} className="ftf-btn ftf-btn-outline">
            <Download className="w-4 h-4" /> CSV
          </a>
          <button onClick={() => setShowForm(true)} className="ftf-btn ftf-btn-primary">
            <Plus className="w-4 h-4" /> Pack New Lot
          </button>
        </div>
      </div>

      {showForm ? (
        <form onSubmit={submit} className="ftf-card p-5 space-y-4 border-2 border-[#1f3a2e]/25 dark:border-[#3c604e]">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <Package className="w-4 h-4 text-[#c8892f]" /> Log Packaged Product Lot
            </h3>
            <button type="button" onClick={() => setShowForm(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Product Name *</label>
              <input className="ftf-input" required value={form.product_name} onChange={(e) => setForm({ ...form, product_name: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Species</label>
              <select className="ftf-input" value={form.strain_id} onChange={(e) => setForm({ ...form, strain_id: e.target.value })}>
                <option value="">— Multi / Blend —</option>
                {data.strains.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.common_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Form</label>
              <select className="ftf-input" value={form.product_form} onChange={(e) => setForm({ ...form, product_form: e.target.value })}>
                <option value="fresh_punnet">Fresh Punnet</option>
                <option value="fresh_bulk">Fresh Wholesale Box</option>
                <option value="dried">Dried Pouch</option>
                <option value="powder">Functional Powder</option>
                <option value="extract_tincture">Dual Extract Tincture</option>
                <option value="grow_kit">Home Grow Kit</option>
                <option value="spawn_bag">Grain Spawn Bag</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Pack Size (g / mL)</label>
              <input type="number" className="ftf-input" value={form.pack_size_g} onChange={(e) => setForm({ ...form, pack_size_g: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Units Packed *</label>
              <input type="number" min="1" required className="ftf-input" value={form.units_packed} onChange={(e) => setForm({ ...form, units_packed: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Unit Price (AUD $)</label>
              <input type="number" step="0.5" className="ftf-input" value={form.unit_price_aud} onChange={(e) => setForm({ ...form, unit_price_aud: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Best Before</label>
              <input type="date" className="ftf-input" value={form.best_before_date} onChange={(e) => setForm({ ...form, best_before_date: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="ftf-btn ftf-btn-outline">
              Cancel
            </button>
            <button type="submit" className="ftf-btn ftf-btn-primary">
              Save Lot
            </button>
          </div>
        </form>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.packages.length === 0 ? (
          <div className="md:col-span-3 ftf-card p-8 text-center text-sm text-[#7c7669] dark:text-[#9eb0a3]">
            No packaged inventory lots yet. Pack punnets, bulk chef boxes, dried bags, or extracts here.
          </div>
        ) : (
          data.packages.map((p) => {
            const pct = p.units_packed > 0 ? Math.round((p.units_remaining / p.units_packed) * 100) : 0;
            return (
              <div key={p.id} className="ftf-card p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono-code text-xs font-bold text-[#c8892f] dark:text-[#e2a94c]">{p.lot_code}</span>
                    <h4 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">{p.product_name}</h4>
                  </div>
                  <button
                    onClick={async () => {
                      await api.deletePackage(p.id);
                      await onChanged(`Deleted ${p.lot_code}.`);
                    }}
                    className="text-neutral-400 hover:text-red-600 dark:hover:text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span>
                    Remaining: <strong>{p.units_remaining} / {p.units_packed}</strong>
                  </span>
                  <span className="font-bold text-[#1f3a2e] dark:text-[#eef3ec]">${p.unit_price_aud.toFixed(2)} AUD</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#efe7d8] dark:bg-[#1f3028] overflow-hidden">
                  <div className="h-full bg-[#1f3a2e] dark:bg-[#5ea981] rounded-full" style={{ width: `${pct}%` }} />
                </div>
                <div className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3] flex flex-wrap gap-x-3">
                  <span>Packed: {p.packed_date}</span>
                  {p.best_before_date ? <span>BB: {p.best_before_date}</span> : null}
                  <span>{p.storage_location}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 5. SALES & REVENUE
// ============================================================================
export function SalesView({ data, onChanged }: Props) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    sale_date: data.today,
    channel: "farmers_market" as SaleOrder["channel"],
    customer_name: "Lismore Farmers Market",
    package_id: "",
    strain_id: data.strains[0]?.id || "",
    item_description: "Fresh Lion's Mane & Oyster Mix",
    quantity: "1",
    unit: "kg",
    unit_price_aud: "32",
    payment_method: "card_square" as SaleOrder["payment_method"],
    payment_status: "paid" as SaleOrder["payment_status"],
    invoice_ref: "",
    notes: "",
  });

  const totalRev = data.sales.reduce((a, s) => a + s.total_aud, 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(form.quantity || 1);
    const price = Number(form.unit_price_aud || 0);
    await api.saveSale({
      ...form,
      package_id: form.package_id || null,
      strain_id: form.strain_id || null,
      quantity: qty,
      unit_price_aud: price,
      total_aud: Number((qty * price).toFixed(2)),
    });
    setShowForm(false);
    await onChanged("Sale recorded!");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Sales &amp; Orders</h2>
          <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
            Total recorded: <strong>${totalRev.toLocaleString("en-AU", { minimumFractionDigits: 2 })} AUD</strong> · Open invoices:{" "}
            <strong>${data.kpis.unpaidAud.toFixed(2)} AUD</strong>
          </p>
        </div>
        <div className="flex gap-2">
          <a href={api.csvExportUrl("sales_orders")} className="ftf-btn ftf-btn-outline">
            <Download className="w-4 h-4" /> CSV
          </a>
          <button onClick={() => setShowForm(true)} className="ftf-btn ftf-btn-primary">
            <Plus className="w-4 h-4" /> Record Sale
          </button>
        </div>
      </div>

      {showForm ? (
        <form onSubmit={submit} className="ftf-card p-5 space-y-4 border-2 border-[#1f3a2e]/25 dark:border-[#3c604e]">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[#c8892f]" /> Log Farm Sale / Invoice
            </h3>
            <button type="button" onClick={() => setShowForm(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Sale Date</label>
              <input type="date" className="ftf-input" value={form.sale_date} onChange={(e) => setForm({ ...form, sale_date: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Sales Channel</label>
              <select className="ftf-input" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value as SaleOrder["channel"] })}>
                <option value="farmers_market">Farmers Market</option>
                <option value="wholesale_chef">Wholesale / Chef</option>
                <option value="online_shop">Online Shop / Stripe</option>
                <option value="farm_gate">Farm Gate</option>
                <option value="csa_box">CSA / Veg Box</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Customer / Venue</label>
              <input className="ftf-input" value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Deduct from Packaged Lot</label>
              <select
                className="ftf-input"
                value={form.package_id}
                onChange={(e) => {
                  const pid = e.target.value;
                  const pkg = data.packages.find((x) => x.id === pid);
                  setForm({
                    ...form,
                    package_id: pid,
                    item_description: pkg ? pkg.product_name : form.item_description,
                    unit_price_aud: pkg ? String(pkg.unit_price_aud) : form.unit_price_aud,
                    unit: pkg ? "pack" : form.unit,
                  });
                }}
              >
                <option value="">— Manual / Bulk Weight —</option>
                {data.packages
                  .filter((p) => p.units_remaining > 0)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.lot_code} · {p.product_name} ({p.units_remaining} left)
                    </option>
                  ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Item Description *</label>
              <input className="ftf-input" required value={form.item_description} onChange={(e) => setForm({ ...form, item_description: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Qty</label>
                <input type="number" step="0.1" className="ftf-input" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Unit</label>
                <input className="ftf-input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Unit Price (AUD $)</label>
              <input type="number" step="0.5" className="ftf-input" value={form.unit_price_aud} onChange={(e) => setForm({ ...form, unit_price_aud: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Payment Method</label>
              <select className="ftf-input" value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value as SaleOrder["payment_method"] })}>
                <option value="card_square">Card / Square</option>
                <option value="stripe">Stripe Online</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="invoice">Invoice (Terms)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Payment Status</label>
              <select className="ftf-input" value={form.payment_status} onChange={(e) => setForm({ ...form, payment_status: e.target.value as SaleOrder["payment_status"] })}>
                <option value="paid">Paid</option>
                <option value="invoiced">Invoiced (Awaiting Payment)</option>
                <option value="pending">Pending</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Invoice Ref / Notes</label>
              <input className="ftf-input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </div>
          <div className="flex items-center justify-between pt-1">
            <div className="text-sm font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">
              Total: ${(Number(form.quantity || 0) * Number(form.unit_price_aud || 0)).toFixed(2)} AUD
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowForm(false)} className="ftf-btn ftf-btn-outline">
                Cancel
              </button>
              <button type="submit" className="ftf-btn ftf-btn-primary">
                Save Sale
              </button>
            </div>
          </div>
        </form>
      ) : null}

      <div className="ftf-card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#f5efe3] dark:bg-[#1a2821] text-[#1f3a2e] dark:text-[#c7d9cc] text-xs uppercase">
            <tr>
              <th className="p-3">Date</th>
              <th className="p-3">Customer / Channel</th>
              <th className="p-3">Item</th>
              <th className="p-3">Qty</th>
              <th className="p-3">Total (AUD)</th>
              <th className="p-3">Status</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eee6d8] dark:divide-[#24362d]">
            {data.sales.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-[#7c7669] dark:text-[#9eb0a3]">
                  No sales recorded yet.
                </td>
              </tr>
            ) : (
              data.sales.map((s) => (
                <tr key={s.id} className="hover:bg-[#fbf8f2] dark:hover:bg-[#1a2821]/70">
                  <td className="p-3 font-mono-code text-xs">{s.sale_date}</td>
                  <td className="p-3">
                    <div className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">{s.customer_name}</div>
                    <div className="text-[11px] text-[#7c7669] dark:text-[#9eb0a3] capitalize">{s.channel.replace("_", " ")}</div>
                  </td>
                  <td className="p-3">{s.item_description}</td>
                  <td className="p-3 whitespace-nowrap">
                    {s.quantity} {s.unit}
                  </td>
                  <td className="p-3 font-bold text-[#1f3a2e] dark:text-[#eef3ec]">${s.total_aud.toFixed(2)}</td>
                  <td className="p-3">
                    {s.payment_status === "paid" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300">
                        <CheckCircle2 className="w-3 h-3" /> Paid
                      </span>
                    ) : (
                      <button
                        onClick={async () => {
                          await api.updateSaleStatus(s.id, "paid");
                          await onChanged(`Marked order from ${s.customer_name} as Paid!`);
                        }}
                        className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 hover:text-emerald-900 dark:hover:text-emerald-200"
                      >
                        {s.payment_status} · Mark Paid
                      </button>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <button
                      onClick={async () => {
                        await api.deleteSale(s.id);
                        await onChanged("Deleted sale.");
                      }}
                      className="text-neutral-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
