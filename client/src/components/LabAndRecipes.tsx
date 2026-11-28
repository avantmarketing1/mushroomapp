import React, { useState } from "react";
import { Calculator, Download, FlaskConical, Plus, Trash2, Dna, Beaker, X } from "lucide-react";
import { api } from "../api";
import type { BootstrapData, Culture, Recipe, RecipeIngredient, Strain } from "../types";

interface Props {
  data: BootstrapData;
  onChanged: (msg: string) => Promise<void>;
}

const CULTURE_TYPE_LABELS: Record<Culture["culture_type"], string> = {
  master_slant: "Master Slant",
  agar_plate: "Agar Plate",
  liquid_culture: "Liquid Culture",
  spore_print: "Spore Print",
  clone_tissue: "Tissue Clone",
  water_storage: "Water Storage (Castellani)",
};

const CULTURE_STATUS_COLORS: Record<Culture["status"], string> = {
  incubating: "bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300",
  colonised: "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300",
  active_use: "bg-teal-100 dark:bg-teal-500/20 text-teal-900 dark:text-teal-300",
  cold_storage: "bg-sky-100 dark:bg-sky-500/20 text-sky-900 dark:text-sky-300",
  contaminated: "bg-red-100 dark:bg-red-500/20 text-red-900 dark:text-red-300",
  depleted: "bg-neutral-200 dark:bg-neutral-700/60 text-neutral-700 dark:text-neutral-300",
  archived: "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400",
};

export function CulturesAndStrainsView({ data, onChanged }: Props) {
  const [subTab, setSubTab] = useState<"cultures" | "strains">("cultures");
  const [showCultureForm, setShowCultureForm] = useState(false);
  const [showStrainForm, setShowStrainForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const [cForm, setCForm] = useState({
    strain_id: data.strains[0]?.id || "",
    recipe_id: data.recipes.find((r) => r.category === "agar")?.id || "",
    parent_culture_id: "",
    culture_type: "agar_plate" as Culture["culture_type"],
    generation: "P1",
    volume_or_count: "10 plates",
    created_date: data.today,
    status: "incubating" as Culture["status"],
    storage_location: "Lab Incubator",
    notes: "",
  });

  const [sForm, setSForm] = useState({
    id: "",
    code: "",
    common_name: "",
    scientific_name: "",
    strain_name: "",
    source_vendor: "Field to Forest Master",
    incubation_temp_c: "22",
    fruiting_temp_c: "18",
    fruiting_rh_pct: "88",
    fruiting_co2_ppm: "700",
    colonisation_days: "16",
    preferred_substrate: "",
    notes: "",
  });

  const strainMap = new Map(data.strains.map((s) => [s.id, s]));
  const cultureMap = new Map(data.cultures.map((c) => [c.id, c]));

  const submitCulture = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.saveCulture({
        ...cForm,
        recipe_id: cForm.recipe_id || null,
        parent_culture_id: cForm.parent_culture_id || null,
      });
      setShowCultureForm(false);
      await onChanged(`Culture ${res.lot_code} saved!`);
    } finally {
      setSaving(false);
    }
  };

  const quickCultureStatus = async (c: Culture, status: Culture["status"]) => {
    await api.saveCulture({ ...c, status });
    await onChanged(`${c.lot_code} marked ${status.replace("_", " ")}.`);
  };

  const submitStrain = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.saveStrain(sForm);
      setShowStrainForm(false);
      setSForm({
        id: "",
        code: "",
        common_name: "",
        scientific_name: "",
        strain_name: "",
        source_vendor: "Field to Forest Master",
        incubation_temp_c: "22",
        fruiting_temp_c: "18",
        fruiting_rh_pct: "88",
        fruiting_co2_ppm: "700",
        colonisation_days: "16",
        preferred_substrate: "",
        notes: "",
      });
      await onChanged("Species / strain saved!");
    } finally {
      setSaving(false);
    }
  };

  const editStrain = (s: Strain) => {
    setSForm({
      id: s.id,
      code: s.code,
      common_name: s.common_name,
      scientific_name: s.scientific_name,
      strain_name: s.strain_name,
      source_vendor: s.source_vendor,
      incubation_temp_c: s.incubation_temp_c != null ? String(s.incubation_temp_c) : "",
      fruiting_temp_c: s.fruiting_temp_c != null ? String(s.fruiting_temp_c) : "",
      fruiting_rh_pct: s.fruiting_rh_pct != null ? String(s.fruiting_rh_pct) : "",
      fruiting_co2_ppm: s.fruiting_co2_ppm != null ? String(s.fruiting_co2_ppm) : "",
      colonisation_days: s.colonisation_days != null ? String(s.colonisation_days) : "",
      preferred_substrate: s.preferred_substrate,
      notes: s.notes,
    });
    setShowStrainForm(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Cultures &amp; Genetics Lab</h2>
          <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">Track master slants, agar transfers, liquid cultures, tissue clones, and species parameters.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={api.csvExportUrl("cultures")} className="ftf-btn ftf-btn-outline">
            <Download className="w-4 h-4" /> CSV
          </a>
          <button onClick={() => setShowStrainForm(true)} className="ftf-btn ftf-btn-outline">
            <Dna className="w-4 h-4" /> + Species / Strain
          </button>
          <button onClick={() => setShowCultureForm(true)} className="ftf-btn ftf-btn-primary">
            <Plus className="w-4 h-4" /> New Culture
          </button>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => setSubTab("cultures")}
          className={`px-4 py-1.5 rounded-full text-sm font-semibold ${subTab === "cultures" ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white" : "bg-white dark:bg-[#141f1a] border border-[#e0d7c5] dark:border-[#2a3f34] text-[#1f3a2e] dark:text-[#d5e1d7]"}`}
        >
          Culture Inventory ({data.cultures.length})
        </button>
        <button
          onClick={() => setSubTab("strains")}
          className={`px-4 py-1.5 rounded-full text-sm font-semibold ${subTab === "strains" ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white" : "bg-white dark:bg-[#141f1a] border border-[#e0d7c5] dark:border-[#2a3f34] text-[#1f3a2e] dark:text-[#d5e1d7]"}`}
        >
          Master Strains ({data.strains.length})
        </button>
      </div>

      {showCultureForm ? (
        <form onSubmit={submitCulture} className="ftf-card p-5 space-y-4 border-2 border-[#1f3a2e]/25 dark:border-[#3c604e]">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-[#c8892f]" /> Log New Culture (Auto Lot Code)
            </h3>
            <button type="button" onClick={() => setShowCultureForm(false)} className="text-neutral-500">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Species / Strain *</label>
              <select className="ftf-input" value={cForm.strain_id} onChange={(e) => setCForm({ ...cForm, strain_id: e.target.value })} required>
                {data.strains.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.common_name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Culture Type</label>
              <select
                className="ftf-input"
                value={cForm.culture_type}
                onChange={(e) => setCForm({ ...cForm, culture_type: e.target.value as Culture["culture_type"] })}
              >
                {Object.entries(CULTURE_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Parent Culture (Lineage)</label>
              <select className="ftf-input" value={cForm.parent_culture_id} onChange={(e) => setCForm({ ...cForm, parent_culture_id: e.target.value })}>
                <option value="">— Original / Master —</option>
                {data.cultures.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.lot_code} ({c.generation})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Media Recipe</label>
              <select className="ftf-input" value={cForm.recipe_id} onChange={(e) => setCForm({ ...cForm, recipe_id: e.target.value })}>
                <option value="">— Optional —</option>
                {data.recipes
                  .filter((r) => ["agar", "liquid_culture"].includes(r.category))
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Generation</label>
              <input className="ftf-input" value={cForm.generation} onChange={(e) => setCForm({ ...cForm, generation: e.target.value })} placeholder="P1, P2, G1..." />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Volume / Plate Count</label>
              <input className="ftf-input" value={cForm.volume_or_count} onChange={(e) => setCForm({ ...cForm, volume_or_count: e.target.value })} placeholder="12 plates or 500 mL" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Date Created</label>
              <input type="date" className="ftf-input" value={cForm.created_date} onChange={(e) => setCForm({ ...cForm, created_date: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Storage Location</label>
              <input className="ftf-input" value={cForm.storage_location} onChange={(e) => setCForm({ ...cForm, storage_location: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Lab Notes</label>
            <input className="ftf-input" value={cForm.notes} onChange={(e) => setCForm({ ...cForm, notes: e.target.value })} placeholder="Rhizomorphic leading edge, clean transfer under flow hood..." />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCultureForm(false)} className="ftf-btn ftf-btn-outline">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="ftf-btn ftf-btn-primary">
              Save Culture
            </button>
          </div>
        </form>
      ) : null}

      {showStrainForm ? (
        <form onSubmit={submitStrain} className="ftf-card p-5 space-y-4 border-2 border-[#c8892f]/40">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">{sForm.id ? "Edit Species / Strain" : "Add Species / Strain"}</h3>
            <button type="button" onClick={() => setShowStrainForm(false)} className="text-neutral-500">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Short Code *</label>
              <input className="ftf-input" required value={sForm.code} onChange={(e) => setSForm({ ...sForm, code: e.target.value })} placeholder="LM-02" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Common Name *</label>
              <input className="ftf-input" required value={sForm.common_name} onChange={(e) => setSForm({ ...sForm, common_name: e.target.value })} placeholder="Chestnut Mushroom" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Scientific Name</label>
              <input className="ftf-input" value={sForm.scientific_name} onChange={(e) => setSForm({ ...sForm, scientific_name: e.target.value })} placeholder="Pholiota adiposa" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Strain / Isolate Name</label>
              <input className="ftf-input" value={sForm.strain_name} onChange={(e) => setSForm({ ...sForm, strain_name: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Incubation Temp (°C)</label>
              <input type="number" step="0.5" className="ftf-input" value={sForm.incubation_temp_c} onChange={(e) => setSForm({ ...sForm, incubation_temp_c: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Fruiting Temp (°C)</label>
              <input type="number" step="0.5" className="ftf-input" value={sForm.fruiting_temp_c} onChange={(e) => setSForm({ ...sForm, fruiting_temp_c: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Fruiting RH (%)</label>
              <input type="number" className="ftf-input" value={sForm.fruiting_rh_pct} onChange={(e) => setSForm({ ...sForm, fruiting_rh_pct: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Target CO₂ (ppm)</label>
              <input type="number" className="ftf-input" value={sForm.fruiting_co2_ppm} onChange={(e) => setSForm({ ...sForm, fruiting_co2_ppm: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Preferred Substrate</label>
              <input className="ftf-input" value={sForm.preferred_substrate} onChange={(e) => setSForm({ ...sForm, preferred_substrate: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Notes</label>
              <input className="ftf-input" value={sForm.notes} onChange={(e) => setSForm({ ...sForm, notes: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowStrainForm(false)} className="ftf-btn ftf-btn-outline">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="ftf-btn ftf-btn-primary">
              Save Strain
            </button>
          </div>
        </form>
      ) : null}

      {subTab === "cultures" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.cultures.length === 0 ? (
            <div className="md:col-span-2 ftf-card p-8 text-center text-sm text-[#7c7669] dark:text-[#9eb0a3]">
              No cultures logged yet. Tap <strong>+ New Culture</strong> or dictate into <strong>AI Quick-Log</strong> to track agar plates, slants, and liquid cultures.
            </div>
          ) : (
            data.cultures.map((c) => {
              const s = strainMap.get(c.strain_id);
              const parent = c.parent_culture_id ? cultureMap.get(c.parent_culture_id) : null;
              return (
                <div key={c.id} className="ftf-card p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono-code text-xs font-bold text-[#c8892f]">{c.lot_code}</span>
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${CULTURE_STATUS_COLORS[c.status]}`}>
                          {c.status.replace("_", " ")}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#f5efe3] dark:bg-[#1e3128] text-[#1f3a2e] dark:text-[#a8d8ba]">
                          {CULTURE_TYPE_LABELS[c.culture_type]} · {c.generation}
                        </span>
                      </div>
                      <h4 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">{s?.common_name || c.strain_id}</h4>
                    </div>
                    <button
                      onClick={async () => {
                        if (confirm(`Delete culture ${c.lot_code}?`)) {
                          await api.deleteCulture(c.id);
                          await onChanged(`Deleted ${c.lot_code}.`);
                        }
                      }}
                      className="text-neutral-400 hover:text-red-600 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3] flex flex-wrap gap-x-4 gap-y-1">
                    <span>Qty: <strong>{c.volume_or_count || "—"}</strong></span>
                    <span>Created: <strong>{c.created_date}</strong></span>
                    <span>Location: <strong>{c.storage_location}</strong></span>
                    {parent ? <span>Parent: <strong className="font-mono-code">{parent.lot_code}</strong></span> : null}
                  </div>
                  {c.notes ? <p className="text-xs text-[#4f4b43] dark:text-[#c4cfc5] bg-[#fbf8f2] dark:bg-[#1a2821] rounded-lg p-2">{c.notes}</p> : null}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(["colonised", "active_use", "cold_storage", "contaminated", "depleted"] as Culture["status"][])
                      .filter((st) => st !== c.status)
                      .map((st) => (
                        <button
                          key={st}
                          onClick={() => quickCultureStatus(c, st)}
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border transition ${
                            st === "contaminated"
                              ? "border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/15"
                              : "border-[#dfd5c2] dark:border-[#30473c] text-[#1f3a2e] dark:text-[#d5e1d7] hover:bg-[#f5efe3] dark:hover:bg-[#22342b]"
                          }`}
                        >
                          → {st.replace("_", " ")}
                        </button>
                      ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.strains.map((s) => (
            <div key={s.id} className="ftf-card p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono-code text-xs font-bold text-[#c8892f] dark:text-[#e2a94c]">{s.code}</span>
                  <h4 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] text-base">{s.common_name}</h4>
                  <div className="text-xs italic text-[#6e6a60] dark:text-[#9eb0a3]">{s.scientific_name}</div>
                </div>
                <button onClick={() => editStrain(s)} className="text-xs font-semibold text-[#1f3a2e] dark:text-[#a8d8ba] hover:underline">
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs bg-[#fbf8f2] dark:bg-[#1a2821] p-2.5 rounded-xl border border-[#ece3d1] dark:border-[#2a3e34]">
                <div>Incubate: <strong>{s.incubation_temp_c ?? "—"}°C</strong></div>
                <div>Fruit: <strong>{s.fruiting_temp_c ?? "—"}°C</strong></div>
                <div>Humidity: <strong>{s.fruiting_rh_pct ?? "—"}%</strong></div>
                <div>CO₂: <strong>&lt;{s.fruiting_co2_ppm ?? "—"} ppm</strong></div>
              </div>
              {s.preferred_substrate ? (
                <div className="text-xs text-[#4f4b43] dark:text-[#c4cfc5]">
                  <strong>Substrate:</strong> {s.preferred_substrate}
                </div>
              ) : null}
              {s.notes ? <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">{s.notes}</p> : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const RECIPE_CATEGORIES: Array<{ key: string; label: string }> = [
  { key: "all", label: "All Formulas" },
  { key: "agar", label: "Agar" },
  { key: "liquid_culture", label: "Liquid Culture" },
  { key: "grain_spawn", label: "Grain Spawn" },
  { key: "bulk_substrate", label: "Bulk Substrate" },
  { key: "extract", label: "Extracts" },
];

export function RecipesView({ data, onChanged }: Props) {
  const [catFilter, setCatFilter] = useState("all");
  const [scaleTargets, setScaleTargets] = useState<Record<string, number>>({});
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    id: "",
    name: "",
    category: "bulk_substrate" as Recipe["category"],
    base_yield_amount: 25,
    base_yield_unit: "kg",
    hydration_pct: "60",
    sterilisation_method: "autoclave_15psi",
    sterilisation_temp_c: "121",
    sterilisation_minutes: "150",
    steps_markdown: "",
    notes: "",
    ingredients: [
      { name: "Hardwood Sawdust", amount: 5, unit: "kg", notes: "" },
      { name: "Soy Hull Pellets", amount: 5, unit: "kg", notes: "" },
      { name: "Water", amount: 15, unit: "L", notes: "" },
    ] as RecipeIngredient[],
  });

  const filtered = data.recipes.filter((r) => catFilter === "all" || r.category === catFilter);

  const editRecipe = (r: Recipe) => {
    let ings: RecipeIngredient[] = [];
    try {
      ings = JSON.parse(r.ingredients_json || "[]");
    } catch {
      ings = [];
    }
    setForm({
      id: r.id,
      name: r.name,
      category: r.category,
      base_yield_amount: r.base_yield_amount,
      base_yield_unit: r.base_yield_unit,
      hydration_pct: r.hydration_pct != null ? String(r.hydration_pct) : "",
      sterilisation_method: r.sterilisation_method,
      sterilisation_temp_c: r.sterilisation_temp_c != null ? String(r.sterilisation_temp_c) : "",
      sterilisation_minutes: r.sterilisation_minutes != null ? String(r.sterilisation_minutes) : "",
      steps_markdown: r.steps_markdown,
      notes: r.notes,
      ingredients: ings.length ? ings : [{ name: "", amount: 1, unit: "kg", notes: "" }],
    });
    setShowForm(true);
  };

  const submitRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.saveRecipe({
        ...form,
        ingredients: form.ingredients.filter((i) => i.name.trim()),
      });
      setShowForm(false);
      await onChanged(`Recipe "${form.name}" saved!`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Recipes &amp; Live Batch Scaler</h2>
          <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">Standardised formulas for agar, liquid culture, grain spawn, and bulk substrates with instant scaling.</p>
        </div>
        <button
          onClick={() => {
            setForm({
              id: "",
              name: "",
              category: "bulk_substrate",
              base_yield_amount: 25,
              base_yield_unit: "kg",
              hydration_pct: "60",
              sterilisation_method: "autoclave_15psi",
              sterilisation_temp_c: "121",
              sterilisation_minutes: "150",
              steps_markdown: "",
              notes: "",
              ingredients: [{ name: "", amount: 1, unit: "kg", notes: "" }],
            });
            setShowForm(true);
          }}
          className="ftf-btn ftf-btn-primary"
        >
          <Plus className="w-4 h-4" /> New Recipe
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {RECIPE_CATEGORIES.map((c) => (
          <button
            key={c.key}
            onClick={() => setCatFilter(c.key)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
              catFilter === c.key ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white" : "bg-white dark:bg-[#141f1a] border border-[#e0d7c5] dark:border-[#2a3f34] text-[#1f3a2e] dark:text-[#d5e1d7]"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {showForm ? (
        <form onSubmit={submitRecipe} className="ftf-card p-5 space-y-4 border-2 border-[#1f3a2e]/25 dark:border-[#3c604e]">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <Beaker className="w-4 h-4 text-[#c8892f]" /> {form.id ? "Edit Recipe" : "Create New Recipe"}
            </h3>
            <button type="button" onClick={() => setShowForm(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Recipe Name *</label>
              <input className="ftf-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Banana Leaf + 15% Bran Oyster Mix" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Category</label>
              <select className="ftf-input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Recipe["category"] })}>
                <option value="agar">Agar</option>
                <option value="liquid_culture">Liquid Culture</option>
                <option value="grain_spawn">Grain Spawn</option>
                <option value="bulk_substrate">Bulk Substrate</option>
                <option value="extract">Extract / Tincture</option>
                <option value="cleaning">Lab / Sanitising</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Base Yield</label>
                <input
                  type="number"
                  step="0.1"
                  className="ftf-input"
                  value={form.base_yield_amount}
                  onChange={(e) => setForm({ ...form, base_yield_amount: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Unit</label>
                <input className="ftf-input" value={form.base_yield_unit} onChange={(e) => setForm({ ...form, base_yield_unit: e.target.value })} placeholder="kg / mL" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Hydration %</label>
              <input type="number" className="ftf-input" value={form.hydration_pct} onChange={(e) => setForm({ ...form, hydration_pct: e.target.value })} placeholder="60" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Sterilisation Method</label>
              <select className="ftf-input" value={form.sterilisation_method} onChange={(e) => setForm({ ...form, sterilisation_method: e.target.value })}>
                <option value="autoclave_15psi">Autoclave / PC 15 PSI</option>
                <option value="atmospheric_steam">Atmospheric Steam</option>
                <option value="lime_bath">Cold Hydrated Lime Bath</option>
                <option value="hot_water_pasteurise">Hot Water Pasteurise</option>
                <option value="cold_ferment">Cold Anaerobic Ferment</option>
                <option value="none">None</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Temp (°C)</label>
              <input type="number" className="ftf-input" value={form.sterilisation_temp_c} onChange={(e) => setForm({ ...form, sterilisation_temp_c: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Duration (mins)</label>
              <input type="number" className="ftf-input" value={form.sterilisation_minutes} onChange={(e) => setForm({ ...form, sterilisation_minutes: e.target.value })} />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#1f3a2e] dark:text-[#c7d9cc]">Ingredients (per Base Yield)</label>
              <button
                type="button"
                onClick={() => setForm({ ...form, ingredients: [...form.ingredients, { name: "", amount: 1, unit: "kg", notes: "" }] })}
                className="text-xs font-semibold text-[#c8892f]"
              >
                + Add Ingredient
              </button>
            </div>
            {form.ingredients.map((ing, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  className="ftf-input col-span-5"
                  placeholder="Ingredient name"
                  value={ing.name}
                  onChange={(e) => {
                    const next = [...form.ingredients];
                    next[idx] = { ...next[idx], name: e.target.value };
                    setForm({ ...form, ingredients: next });
                  }}
                />
                <input
                  type="number"
                  step="0.01"
                  className="ftf-input col-span-2"
                  placeholder="Amt"
                  value={ing.amount}
                  onChange={(e) => {
                    const next = [...form.ingredients];
                    next[idx] = { ...next[idx], amount: Number(e.target.value) };
                    setForm({ ...form, ingredients: next });
                  }}
                />
                <input
                  className="ftf-input col-span-2"
                  placeholder="Unit"
                  value={ing.unit}
                  onChange={(e) => {
                    const next = [...form.ingredients];
                    next[idx] = { ...next[idx], unit: e.target.value };
                    setForm({ ...form, ingredients: next });
                  }}
                />
                <input
                  className="ftf-input col-span-2"
                  placeholder="Note"
                  value={ing.notes || ""}
                  onChange={(e) => {
                    const next = [...form.ingredients];
                    next[idx] = { ...next[idx], notes: e.target.value };
                    setForm({ ...form, ingredients: next });
                  }}
                />
                <button
                  type="button"
                  onClick={() => setForm({ ...form, ingredients: form.ingredients.filter((_, i) => i !== idx) })}
                  className="col-span-1 text-neutral-400 hover:text-red-600 flex justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Procedure Steps</label>
            <textarea rows={3} className="ftf-input" value={form.steps_markdown} onChange={(e) => setForm({ ...form, steps_markdown: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="ftf-btn ftf-btn-outline">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="ftf-btn ftf-btn-primary">
              Save Recipe
            </button>
          </div>
        </form>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {filtered.map((r) => {
          let ingredients: RecipeIngredient[] = [];
          try {
            ingredients = JSON.parse(r.ingredients_json || "[]");
          } catch {
            ingredients = [];
          }
          const targetYield = scaleTargets[r.id] ?? r.base_yield_amount;
          const mult = r.base_yield_amount > 0 ? targetYield / r.base_yield_amount : 1;

          return (
            <div key={r.id} className="ftf-card p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-code text-xs font-bold text-[#c8892f]">{r.code}</span>
                    <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full bg-[#f5efe3] dark:bg-[#1e3128] text-[#1f3a2e] dark:text-[#a8d8ba]">
                      {r.category.replace("_", " ")}
                    </span>
                    {r.hydration_pct ? (
                      <span className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">{r.hydration_pct}% hydration</span>
                    ) : null}
                  </div>
                  <h3 className="text-lg font-semibold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">{r.name}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => editRecipe(r)} className="text-xs font-semibold text-[#1f3a2e] dark:text-[#a8d8ba] hover:underline">
                    Edit
                  </button>
                  <button
                    onClick={async () => {
                      if (confirm(`Delete recipe "${r.name}"?`)) {
                        await api.deleteRecipe(r.id);
                        await onChanged(`Deleted ${r.name}.`);
                      }
                    }}
                    className="text-neutral-400 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Interactive Live Batch Scaler */}
              <div className="rounded-xl bg-[#f5efe3] dark:bg-[#1a2821] border border-[#e3d7be] dark:border-[#2a3e34] p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">
                  <Calculator className="w-4 h-4 text-[#c8892f]" />
                  Scale Target Batch:
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    className="w-24 rounded-lg border border-[#d1c4a8] dark:border-[#30473c] bg-white dark:bg-[#141f1a] px-2.5 py-1 text-sm font-bold text-[#1f3a2e] dark:text-[#eef3ec] text-right"
                    value={targetYield}
                    onChange={(e) => setScaleTargets({ ...scaleTargets, [r.id]: Math.max(0.1, Number(e.target.value) || r.base_yield_amount) })}
                  />
                  <span className="text-xs font-semibold text-[#5e5a52] dark:text-[#9eb0a3]">{r.base_yield_unit}</span>
                  {mult !== 1 ? (
                    <button
                      type="button"
                      onClick={() => setScaleTargets({ ...scaleTargets, [r.id]: r.base_yield_amount })}
                      className="text-[11px] text-[#c8892f] dark:text-[#e2a94c] underline"
                    >
                      Reset ({r.base_yield_amount})
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="space-y-1.5">
                {ingredients.map((ing, idx) => {
                  const scaled = Number((ing.amount * mult).toFixed(2));
                  return (
                    <div key={idx} className="flex items-center justify-between text-sm py-1 border-b border-[#f1eadc] dark:border-[#24362d] last:border-0">
                      <div>
                        <span className="font-medium text-[#22211d] dark:text-[#eef3ec]">{ing.name}</span>
                        {ing.notes ? <span className="text-xs text-[#7c7669] dark:text-[#9eb0a3] ml-1.5">({ing.notes})</span> : null}
                      </div>
                      <span className="font-mono-code font-semibold text-[#1f3a2e] dark:text-[#a8d8ba]">
                        {scaled} {ing.unit}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="text-xs text-[#5e5a52] dark:text-[#b6c6ba] bg-[#fbf8f2] dark:bg-[#1a2821] rounded-xl p-3 space-y-1">
                <div>
                  <strong>Sterilisation / Pasteurisation:</strong> {r.sterilisation_method.replace(/_/g, " ")}
                  {r.sterilisation_temp_c ? ` · ${r.sterilisation_temp_c}°C` : ""}
                  {r.sterilisation_minutes ? ` · ${r.sterilisation_minutes} mins` : ""}
                </div>
                {r.steps_markdown ? <pre className="whitespace-pre-wrap font-sans text-xs text-[#4f4b43] dark:text-[#c4cfc5] mt-1">{r.steps_markdown}</pre> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
