import React, { useRef, useState } from "react";
import {
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Sparkles,
  Trash2,
  AlertTriangle,
  History,
  X,
} from "lucide-react";
import { api } from "../api";
import type { BootstrapData, ParsedFarmInputResult, ProposedAction } from "../types";

interface Props {
  data: BootstrapData;
  onCommitted: (msg: string) => Promise<void>;
  compact?: boolean;
  onClose?: () => void;
}

const EXAMPLE_PROMPTS = [
  "Inoculated 16 bags of 2.5kg Masters Mix with Lion's Mane grain spawn at 10% spawn rate, placed on Incubation Rack B.",
  "Picked 5.4kg first flush Blue Oyster grade A and 2.8kg Lion's Mane this morning. Packed 18 x 250g Lion's Mane punnets at $12 each and sold 4kg Blue Oyster wholesale to Harvest Newrybar at $32/kg invoiced.",
  "Fruiting Room 1 is 18.5C, 89% RH, 640 ppm CO2. Strong pinset forming on Lion's Mane. Spotted green trichoderma on 2 bags in the incubation rack.",
  "Made 2L of MEA agar, autoclaved 30 mins at 15psi, poured 80 plates and transferred 6 P2 plates of Shiitake 3782.",
];

const ACTION_BADGES: Record<ProposedAction["action"], { label: string; color: string }> = {
  create_strain: { label: "New Strain", color: "bg-indigo-100 dark:bg-indigo-500/20 text-indigo-900 dark:text-indigo-200 border-indigo-200 dark:border-indigo-500/40" },
  create_culture: { label: "New Culture", color: "bg-purple-100 dark:bg-purple-500/20 text-purple-900 dark:text-purple-200 border-purple-200 dark:border-purple-500/40" },
  create_recipe: { label: "New Recipe", color: "bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-500/40" },
  create_batch: { label: "New Batch", color: "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-500/40" },
  update_batch: { label: "Update Batch", color: "bg-teal-100 dark:bg-teal-500/20 text-teal-900 dark:text-teal-200 border-teal-200 dark:border-teal-500/40" },
  log_environment: { label: "Climate Reading", color: "bg-sky-100 dark:bg-sky-500/20 text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-500/40" },
  log_harvest: { label: "Harvest Yield", color: "bg-lime-100 dark:bg-lime-500/20 text-lime-900 dark:text-lime-200 border-lime-200 dark:border-lime-500/40" },
  create_package: { label: "Package Stock", color: "bg-orange-100 dark:bg-orange-500/20 text-orange-900 dark:text-orange-200 border-orange-200 dark:border-orange-500/40" },
  log_sale: { label: "Sale Order", color: "bg-yellow-100 dark:bg-yellow-500/20 text-yellow-900 dark:text-yellow-200 border-yellow-200 dark:border-yellow-500/40" },
};

async function resizeImageToBase64(file: File): Promise<{ mimeType: string; base64: string; preview: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const maxDim = 1280;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Canvas unavailable"));
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      URL.revokeObjectURL(url);
      resolve({ mimeType: "image/jpeg", base64: dataUrl.split(",")[1], preview: dataUrl });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read image"));
    };
    img.src = url;
  });
}

export function AiQuickLog({ data, onCommitted, compact, onClose }: Props) {
  const [text, setText] = useState("");
  const [images, setImages] = useState<Array<{ mimeType: string; base64: string; preview: string }>>([]);
  const [listening, setListening] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedFarmInputResult | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setError("Voice dictation is not supported in this browser — try Chrome/Safari on mobile or type directly.");
      return;
    }
    setError(null);
    const rec = new SR();
    rec.lang = "en-AU";
    rec.continuous = true;
    rec.interimResults = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      let added = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) added += ev.results[i][0].transcript + " ";
      }
      if (added.trim()) setText((prev) => (prev ? `${prev.trim()} ${added.trim()}` : added.trim()));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 3);
    if (!files.length) return;
    try {
      const processed = await Promise.all(files.map(resizeImageToBase64));
      setImages((prev) => [...prev, ...processed].slice(0, 3));
    } catch (err) {
      setError((err as Error).message);
    }
    e.target.value = "";
  };

  const handleParse = async () => {
    if (!text.trim() && images.length === 0) return;
    setError(null);
    setParsing(true);
    try {
      const res = await api.aiParse(
        text,
        images.map((i) => ({ mimeType: i.mimeType, base64: i.base64 })),
      );
      setParsed(res);
      setSelectedIds(new Set(res.actions.map((a) => a.id)));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setParsing(false);
    }
  };

  const updateActionField = (actionId: string, key: string, value: unknown) => {
    setParsed((prev) =>
      prev
        ? {
            ...prev,
            actions: prev.actions.map((a) => (a.id === actionId ? { ...a, data: { ...a.data, [key]: value } } : a)),
          }
        : prev,
    );
  };

  const toggleAction = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCommit = async () => {
    if (!parsed) return;
    const chosen = parsed.actions.filter((a) => selectedIds.has(a.id));
    if (chosen.length === 0) return;
    setCommitting(true);
    setError(null);
    try {
      const res = await api.aiCommit({
        raw_input: text || "(Photo note)",
        ai_summary: parsed.summary,
        model_used: parsed.modelUsed,
        actions: chosen,
      });
      setText("");
      setImages([]);
      setParsed(null);
      setSelectedIds(new Set());
      await onCommitted(`Saved ${res.committed} structured record${res.committed === 1 ? "" : "s"} to D1 SQL!`);
      if (onClose) onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="ftf-card p-5 md:p-6 bg-gradient-to-br from-[#1f3a2e] to-[#274a3a] dark:from-[#152820] dark:to-[#1e3c2e] text-[#fbf8f2] border-[#1f3a2e] dark:border-[#2c4d3e]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#e2b46b] mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              AI Farm Quick-Log · Voice, Text or Photo → D1 SQL
            </div>
            <h2 className="text-xl md:text-2xl font-semibold text-[#fbf8f2]">
              Tell me what you did on the farm
            </h2>
            <p className="text-sm text-[#dbe5dc] mt-1">
              Speak or type naturally — inoculations, climate readings, harvests, packaging, contamination, or sales. Review the structured cards before saving.
            </p>
          </div>
          {onClose ? (
            <button onClick={onClose} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white">
              <X className="w-5 h-5" />
            </button>
          ) : null}
        </div>

        <div className="mt-4">
          <textarea
            rows={compact ? 3 : 4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. Inoculated 20 x 2.5kg Masters Mix bags with Lion's Mane grain spawn at 10%, Fruiting Room 1 is 19C and 88% RH, harvested 4.2kg Blue Oyster first flush and sold 3kg to Harvest Newrybar for $32/kg..."
            className="w-full rounded-xl bg-[#fbf8f2] dark:bg-[#0f1914] text-[#22211d] dark:text-[#eef3ec] placeholder:text-[#7c7669] dark:placeholder:text-[#7e9587] p-3.5 text-sm md:text-base border border-transparent dark:border-[#2e4539] focus:outline-none focus:ring-2 focus:ring-[#c8892f]"
          />
        </div>

        {images.length > 0 ? (
          <div className="flex flex-wrap gap-2 mt-3">
            {images.map((img, i) => (
              <div key={i} className="relative">
                <img src={img.preview} alt="Attachment" className="w-16 h-16 object-cover rounded-lg border border-white/30" />
                <button
                  type="button"
                  onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                  className="absolute -top-1.5 -right-1.5 bg-red-600 text-white rounded-full p-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2.5 mt-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleVoice}
              className={`ftf-btn ${listening ? "bg-red-600 text-white animate-pulse" : "bg-white/15 text-white hover:bg-white/25"}`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {listening ? "Stop Dictating" : "Dictate (AU)"}
            </button>

            <input ref={fileRef} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={handlePhotoChange} />
            <button type="button" onClick={() => fileRef.current?.click()} className="ftf-btn bg-white/15 text-white hover:bg-white/25">
              <Camera className="w-4 h-4" />
              Snap Photo / Whiteboard
            </button>
          </div>

          <button
            type="button"
            disabled={parsing || (!text.trim() && images.length === 0)}
            onClick={handleParse}
            className="ftf-btn ftf-btn-ochre disabled:opacity-50"
          >
            {parsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {parsing ? "Structuring Note..." : "Extract Structured Records →"}
          </button>
        </div>

        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {EXAMPLE_PROMPTS.map((ex, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setText(ex)}
              className="text-left text-xs px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[#e7efe7] transition"
            >
              Try: {ex.slice(0, 44)}…
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 p-3.5 text-sm text-red-800 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {parsed ? (
        <div className="ftf-card p-5 space-y-4 border-2 border-[#c8892f]/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#ab711f] dark:text-[#e2a94c]">
                Review Extracted Records · Model: {parsed.modelUsed}
              </div>
              <h3 className="text-lg font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">{parsed.summary}</h3>
            </div>
            <button
              type="button"
              disabled={committing || selectedIds.size === 0}
              onClick={handleCommit}
              className="ftf-btn ftf-btn-primary disabled:opacity-50"
            >
              {committing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              Save {selectedIds.size} Record{selectedIds.size === 1 ? "" : "s"} to D1 SQL
            </button>
          </div>

          {parsed.warnings.length > 0 ? (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/40 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              {parsed.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          ) : null}

          <div className="space-y-3">
            {parsed.actions.map((act) => {
              const checked = selectedIds.has(act.id);
              const badge = ACTION_BADGES[act.action];
              const d = act.data;
              return (
                <div
                  key={act.id}
                  className={`rounded-xl border p-4 transition ${
                    checked
                      ? "bg-[#fbf8f2] dark:bg-[#1a2821] border-[#1f3a2e]/30 dark:border-[#3c604e]"
                      : "bg-neutral-50 dark:bg-[#101814] border-neutral-200 dark:border-[#22322a] opacity-60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAction(act.id)}
                        className="w-4 h-4 accent-[#1f3a2e] dark:accent-[#5ea981] rounded"
                      />
                      <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${badge.color}`}>
                        {badge.label}
                      </span>
                      <span className="font-semibold text-sm text-[#1f3a2e] dark:text-[#eef3ec]">{act.label}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setParsed((p) => (p ? { ...p, actions: p.actions.filter((x) => x.id !== act.id) } : p))
                      }
                      className="text-neutral-400 hover:text-red-600 dark:hover:text-red-400 p-1"
                      title="Remove action"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Editable structured fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                    {"strain_id" in d ? (
                      <div>
                        <span className="block text-[#6e6a60] dark:text-[#9eb0a3] mb-0.5">Species / Strain</span>
                        <select
                          className="ftf-input !py-1.5 !text-xs"
                          value={String(d.strain_id || "")}
                          onChange={(e) => updateActionField(act.id, "strain_id", e.target.value)}
                        >
                          <option value="">— None —</option>
                          {parsed.actions
                            .filter((x) => x.action === "create_strain" && x.data.code)
                            .map((x) => (
                              <option key={x.id} value={String(x.data.code)}>
                                ✨ New: {String(x.data.common_name || x.data.code)} ({String(x.data.code)})
                              </option>
                            ))}
                          {data.strains.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.common_name} ({s.code})
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}

                    {"recipe_id" in d ? (
                      <div>
                        <span className="block text-[#6e6a60] dark:text-[#9eb0a3] mb-0.5">Recipe</span>
                        <select
                          className="ftf-input !py-1.5 !text-xs"
                          value={String(d.recipe_id || "")}
                          onChange={(e) => updateActionField(act.id, "recipe_id", e.target.value || null)}
                        >
                          <option value="">— Optional —</option>
                          {parsed.actions
                            .filter((x) => x.action === "create_recipe" && x.data.name)
                            .map((x) => (
                              <option key={x.id} value={String(x.data.name)}>
                                ✨ New: {String(x.data.name)}
                              </option>
                            ))}
                          {data.recipes.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}

                    {"batch_id" in d ? (
                      <div>
                        <span className="block text-[#6e6a60] dark:text-[#9eb0a3] mb-0.5">Linked Batch</span>
                        <select
                          className="ftf-input !py-1.5 !text-xs"
                          value={String(d.batch_id || "")}
                          onChange={(e) => updateActionField(act.id, "batch_id", e.target.value || null)}
                        >
                          <option value="">— Optional —</option>
                          {data.batches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.lot_code} ({b.stage})
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}

                    {Object.entries(d)
                      .filter(([k]) => !["strain_id", "recipe_id", "batch_id", "ingredients", "steps_markdown"].includes(k))
                      .slice(0, 8)
                      .map(([key, val]) => (
                        <div key={key}>
                          <span className="block text-[#6e6a60] dark:text-[#9eb0a3] mb-0.5 capitalize">{key.replace(/_/g, " ")}</span>
                          <input
                            className="ftf-input !py-1.5 !text-xs"
                            value={val === null || val === undefined ? "" : String(val)}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const isNum = typeof val === "number";
                              updateActionField(act.id, key, isNum && raw !== "" && !Number.isNaN(Number(raw)) ? Number(raw) : raw);
                            }}
                          />
                        </div>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {!compact && data.aiInbox.length > 0 ? (
        <div className="ftf-card p-5">
          <div className="flex items-center gap-2 mb-3">
            <History className="w-4 h-4 text-[#1f3a2e] dark:text-[#7ec39a]" />
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Recent AI Quick-Log History</h3>
          </div>
          <div className="divide-y divide-[#eee6d8] dark:divide-[#24362d]">
            {data.aiInbox.slice(0, 10).map((item) => (
              <div key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div>
                  <div className="font-medium text-[#1f3a2e] dark:text-[#eef3ec]">{item.ai_summary}</div>
                  <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3] mt-0.5 line-clamp-2">&ldquo;{item.raw_input}&rdquo;</div>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-xs">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 font-semibold">
                    <Check className="w-3 h-3" /> {item.committed_count} saved
                  </span>
                  <span className="text-[#8a8376] dark:text-[#84998b] font-mono-code">{item.created_at.slice(0, 16)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
