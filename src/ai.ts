/**
 * Multimodal Gemini Interactions API (Api-Revision: 2026-05-20) + Structured JSON Schema Outputs
 * with Deterministic Offline Fallback for Unstructured Mushroom Farm Notes.
 *
 * Uses POST https://generativelanguage.googleapis.com/v1beta/interactions with:
 *   - model: "gemini-helium" (configurable via Admin /api/ai/default-model or GEMINI_MODEL)
 *   - system_instruction + multimodal input (text + inline base64 images)
 *   - response_format: { type: "text", mime_type: "application/json", schema: FARM_EXTRACTION_SCHEMA }
 */

export const DEFAULT_GEMINI_MODEL = "gemini-helium";
export const INTERACTIONS_API_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
export const INTERACTIONS_API_REVISION = "2026-05-20";

export interface FarmContextSnapshot {
  today: string;
  strains: Array<{ id: string; code: string; common_name: string; scientific_name: string }>;
  recipes: Array<{ id: string; code: string; name: string; category: string }>;
  cultures: Array<{ id: string; lot_code: string; culture_type: string; strain_id: string; status: string }>;
  batches: Array<{ id: string; lot_code: string; batch_type: string; strain_id: string; stage: string; unit_count: number }>;
  packages: Array<{ id: string; lot_code: string; product_name: string; units_remaining: number; unit_price_aud: number }>;
}

export type ProposedActionType =
  | "create_strain"
  | "create_culture"
  | "create_recipe"
  | "create_batch"
  | "update_batch"
  | "log_environment"
  | "log_harvest"
  | "create_package"
  | "log_sale";

export interface ProposedAction {
  id: string;
  action: ProposedActionType;
  label: string;
  confidence: "high" | "medium" | "low";
  data: Record<string, unknown>;
}

export interface ParsedFarmInputResult {
  summary: string;
  modelUsed: string;
  apiUsed: "interactions" | "local-heuristic";
  interactionId?: string;
  usedFallback: boolean;
  warnings: string[];
  actions: ProposedAction[];
}

export interface ImageAttachment {
  mimeType: string;
  base64: string;
}

/**
 * Strict JSON Schema enforced by Gemini Interactions API constrained decoding (response_format.schema).
 * Each action populates the typed sub-object matching its `action` discriminator.
 */
const FARM_EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    summary: {
      type: "string",
      description: "One concise sentence summarising all farm activities extracted from the note.",
    },
    warnings: {
      type: "array",
      items: { type: "string" },
      description: "Any ambiguity or assumption the farmer should double-check before saving to D1 SQL.",
    },
    actions: {
      type: "array",
      description: "Ordered list of distinct structured database records extracted from the farm note.",
      items: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [
              "create_strain",
              "create_culture",
              "create_recipe",
              "create_batch",
              "update_batch",
              "log_environment",
              "log_harvest",
              "create_package",
              "log_sale",
            ],
          },
          label: {
            type: "string",
            description: "Short human-readable summary of this single record.",
          },
          confidence: {
            type: "string",
            enum: ["high", "medium", "low"],
          },
          create_strain: {
            type: "object",
            description: "Populate ONLY when action == 'create_strain'. Use whenever the farmer mentions a new species/strain not yet in EXISTING FARM CONTEXT.",
            properties: {
              code: { type: "string", description: "Short uppercase strain code e.g. LMP, LMC, YO, PPO, WWO, BPO, CT, CN." },
              common_name: { type: "string" },
              scientific_name: { type: "string" },
              strain_name: { type: "string" },
              source_vendor: { type: "string" },
              acquired_date: { type: "string" },
              incubation_temp_c: { type: "number" },
              fruiting_temp_c: { type: "number" },
              fruiting_rh_pct: { type: "number" },
              fruiting_co2_ppm: { type: "integer" },
              colonisation_days: { type: "integer" },
              preferred_substrate: { type: "string" },
              notes: { type: "string" },
            },
            required: ["code", "common_name"],
          },
          create_culture: {
            type: "object",
            description: "Populate ONLY when action == 'create_culture'.",
            properties: {
              strain_id: { type: "string" },
              recipe_id: { type: "string" },
              parent_culture_id: { type: "string" },
              culture_type: {
                type: "string",
                enum: ["master_slant", "agar_plate", "liquid_culture", "spore_print", "clone_tissue", "water_storage"],
              },
              generation: { type: "string" },
              volume_or_count: { type: "string" },
              created_date: { type: "string" },
              status: {
                type: "string",
                enum: ["incubating", "colonised", "active_use", "cold_storage", "contaminated"],
              },
              storage_location: { type: "string" },
              notes: { type: "string" },
            },
            required: ["strain_id", "culture_type", "created_date"],
          },
          create_recipe: {
            type: "object",
            description: "Populate ONLY when action == 'create_recipe'.",
            properties: {
              name: { type: "string" },
              category: {
                type: "string",
                enum: ["agar", "liquid_culture", "grain_spawn", "bulk_substrate", "extract", "cleaning"],
              },
              base_yield_amount: { type: "number" },
              base_yield_unit: { type: "string" },
              ingredients: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    amount: { type: "number" },
                    unit: { type: "string" },
                    notes: { type: "string" },
                  },
                  required: ["name", "amount", "unit"],
                },
              },
              hydration_pct: { type: "number" },
              sterilisation_method: {
                type: "string",
                enum: ["autoclave_15psi", "atmospheric_steam", "lime_bath", "hot_water_pasteurise", "cold_ferment", "none"],
              },
              sterilisation_temp_c: { type: "number" },
              sterilisation_minutes: { type: "integer" },
              steps_markdown: { type: "string" },
              notes: { type: "string" },
            },
            required: ["name", "category", "base_yield_amount", "base_yield_unit", "ingredients"],
          },
          create_batch: {
            type: "object",
            description: "Populate ONLY when action == 'create_batch'.",
            properties: {
              batch_type: { type: "string", enum: ["grain_spawn", "bulk_substrate", "fruiting_log"] },
              strain_id: { type: "string" },
              recipe_id: { type: "string" },
              parent_culture_id: { type: "string" },
              parent_batch_id: { type: "string" },
              unit_count: { type: "integer" },
              unit_weight_kg: { type: "number" },
              dry_substrate_weight_kg: { type: "number" },
              spawn_rate_pct: { type: "number" },
              vessel_type: { type: "string" },
              sterilisation_method: { type: "string" },
              sterilisation_minutes: { type: "integer" },
              inoculation_date: { type: "string" },
              stage: {
                type: "string",
                enum: ["prep", "sterilising", "inoculated", "incubating", "colonised", "fruiting"],
              },
              location: { type: "string" },
              notes: { type: "string" },
            },
            required: ["batch_type", "strain_id", "unit_count", "unit_weight_kg", "inoculation_date", "stage"],
          },
          update_batch: {
            type: "object",
            description: "Populate ONLY when action == 'update_batch'.",
            properties: {
              batch_id: { type: "string" },
              lot_code: { type: "string" },
              stage: {
                type: "string",
                enum: [
                  "prep",
                  "sterilising",
                  "inoculated",
                  "incubating",
                  "colonised",
                  "fruiting",
                  "resting",
                  "completed",
                  "contaminated",
                  "spent_compost",
                ],
              },
              location: { type: "string" },
              shake_date: { type: "string" },
              full_colonisation_date: { type: "string" },
              fruiting_start_date: { type: "string" },
              contaminated_units: { type: "integer" },
              contamination_type: { type: "string" },
              notes: { type: "string" },
            },
            required: ["batch_id"],
          },
          log_environment: {
            type: "object",
            description: "Populate ONLY when action == 'log_environment'.",
            properties: {
              logged_at: { type: "string" },
              room_name: { type: "string" },
              temp_c: { type: "number" },
              humidity_pct: { type: "number" },
              co2_ppm: { type: "integer" },
              fae_cycles_per_hr: { type: "number" },
              light_hours: { type: "number" },
              substrate_temp_c: { type: "number" },
              batch_id: { type: "string" },
              observations: { type: "string" },
              action_taken: { type: "string" },
            },
            required: ["logged_at", "room_name"],
          },
          log_harvest: {
            type: "object",
            description: "Populate ONLY when action == 'log_harvest'.",
            properties: {
              harvest_date: { type: "string" },
              batch_id: { type: "string" },
              strain_id: { type: "string" },
              flush_number: { type: "integer" },
              weight_kg: { type: "number" },
              dry_weight_kg: { type: "number" },
              grade: { type: "string", enum: ["A_premium", "B_seconds", "drying_extract", "cull"] },
              harvester: { type: "string" },
              notes: { type: "string" },
            },
            required: ["harvest_date", "strain_id", "flush_number", "weight_kg"],
          },
          create_package: {
            type: "object",
            description: "Populate ONLY when action == 'create_package'.",
            properties: {
              strain_id: { type: "string" },
              product_name: { type: "string" },
              product_form: {
                type: "string",
                enum: ["fresh_punnet", "fresh_bulk", "dried", "powder", "extract_tincture", "grow_kit", "spawn_bag"],
              },
              pack_size_g: { type: "number" },
              units_packed: { type: "integer" },
              unit_price_aud: { type: "number" },
              packed_date: { type: "string" },
              best_before_date: { type: "string" },
              storage_location: { type: "string" },
              notes: { type: "string" },
            },
            required: ["product_name", "product_form", "units_packed", "unit_price_aud", "packed_date"],
          },
          log_sale: {
            type: "object",
            description: "Populate ONLY when action == 'log_sale'.",
            properties: {
              sale_date: { type: "string" },
              channel: {
                type: "string",
                enum: ["farmers_market", "wholesale_chef", "online_shop", "farm_gate", "csa_box"],
              },
              customer_name: { type: "string" },
              package_id: { type: "string" },
              strain_id: { type: "string" },
              item_description: { type: "string" },
              quantity: { type: "number" },
              unit: { type: "string" },
              unit_price_aud: { type: "number" },
              total_aud: { type: "number" },
              payment_method: {
                type: "string",
                enum: ["card_square", "stripe", "cash", "bank_transfer", "invoice"],
              },
              payment_status: { type: "string", enum: ["paid", "invoiced", "pending"] },
              notes: { type: "string" },
            },
            required: ["sale_date", "channel", "customer_name", "item_description", "quantity", "unit", "unit_price_aud", "total_aud"],
          },
        },
        required: ["action", "label", "confidence"],
      },
    },
  },
  required: ["summary", "warnings", "actions"],
};

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const m = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1].trim() : trimmed;
}

function buildSystemInstruction(ctx: FarmContextSnapshot): string {
  return `You are an expert commercial gourmet & functional mushroom farm records assistant for Field to Forest Farm (Northern Rivers NSW, Australia).
Convert the farmer's unstructured voice/text note (and any attached photo of labels, scales, whiteboards, or climate controllers) into clean, structured database records.

Today's date (Australian local): ${ctx.today}

EXISTING FARM CONTEXT (always match exact IDs from this live D1 snapshot when referenced):
Strains: ${JSON.stringify(ctx.strains)}
Recipes: ${JSON.stringify(ctx.recipes)}
Active Cultures: ${JSON.stringify(ctx.cultures.slice(0, 35))}
Active Batches: ${JSON.stringify(ctx.batches.slice(0, 40))}
Active Packages: ${JSON.stringify(ctx.packages.slice(0, 25))}

RULES:
- A single farm note frequently describes MULTIPLE events (e.g. new strains + new recipes + cultures + batches + harvests + sales). Emit one action entry per distinct event!
- For each action, populate ONLY the sub-object matching its "action" enum (e.g. when action == "log_harvest", populate "log_harvest").
- NEW STRAINS & SAME-BATCH LINKING:
  - If the note mentions a strain/isolate not in EXISTING FARM CONTEXT, emit a "create_strain" action first!
  - For "strain_id": use an exact "id" from EXISTING FARM CONTEXT (e.g. "str-lmp"), OR if you are creating that strain in the SAME response via "create_strain", put its exact "code" (e.g. "LMP") into "strain_id" — the commit engine creates strains first and auto-links them!
  - For "recipe_id": use an exact "id" from EXISTING FARM CONTEXT (e.g. "rec-mm"), OR if you are creating that recipe in the SAME response via "create_recipe", put its exact "name" into "recipe_id" — the commit engine creates recipes before cultures/batches and auto-links them!
  - For other optional *_id fields (parent_culture_id, parent_batch_id, batch_id, package_id): ONLY use an exact "id" or "lot_code" from EXISTING FARM CONTEXT; otherwise OMIT the field completely (NEVER write "null", "none", or "N/A").
- CASTELLANI / DISTILLED WATER STORAGE: Use culture_type "water_storage" for distilled-water long-term storage tubes (Castellani method).
- Use metric units (kg, g, L, mL, °C) and AUD currency.
- If a date is omitted, use "${ctx.today}".
- For bulk substrate batches where only wet weight is stated and hydration ~60%, estimate dry_substrate_weight_kg = round(unit_count * unit_weight_kg * 0.4, 2).
- Match species/strains fuzzy-intelligently (e.g. "LMP" -> Lion's Mane Pride, "LMC" -> Lion's Mane Claw, "PO" / "pinks" -> Pink Oyster, "YO" -> Yellow Oyster, "PPO" -> Princess Pearl Oyster, "WWO" -> Warm White Oyster, "BPO" -> Blue Pearl Oyster, "CT" -> Coral Tooth, "CN" -> Chestnut).
- Never invent measurements that weren't mentioned; add a note to "warnings" whenever an assumption was made.`;
}

function extractInteractionOutputText(envelope: Record<string, unknown>): string {
  // 1. Official Interactions API Api-Revision: 2026-05-20 -> steps[].type === "model_output"
  const steps = Array.isArray(envelope.steps) ? (envelope.steps as Array<Record<string, unknown>>) : [];
  const modelOutputSteps = steps.filter((s) => s.type === "model_output");
  if (modelOutputSteps.length > 0) {
    const lastStep = modelOutputSteps[modelOutputSteps.length - 1];
    const content = Array.isArray(lastStep.content) ? (lastStep.content as Array<Record<string, unknown>>) : [];
    const text = content
      .filter((c) => c.type === "text" && typeof c.text === "string")
      .map((c) => String(c.text))
      .join("")
      .trim();
    if (text) return text;
  }

  // 2. Fallback: SDK convenience field or pre-2026-05-20 `outputs` array
  if (typeof envelope.output_text === "string" && envelope.output_text.trim()) {
    return envelope.output_text.trim();
  }
  const outputs = Array.isArray(envelope.outputs) ? (envelope.outputs as Array<Record<string, unknown>>) : [];
  const legacyText = outputs
    .filter((o) => o.type === "text" && typeof o.text === "string")
    .map((o) => String(o.text))
    .join("")
    .trim();
  if (legacyText) return legacyText;

  return "";
}

function matchStrainFromText(text: string, strains: FarmContextSnapshot["strains"]): FarmContextSnapshot["strains"][0] | null {
  const lower = text.toLowerCase();
  const aliases: Array<[RegExp, string]> = [
    [/lion'?s?\s*mane\s*pride|\blmp\b/i, "LMP"],
    [/lion'?s?\s*mane\s*claw|\blmc\b/i, "LMC"],
    [/coral\s*tooth|coralloides|\bct\b/i, "CT"],
    [/chestnut|pholiota|adiposa|\bcn\b/i, "CN"],
    [/yellow\s*oyster|citrinopileatus|\byo\b/i, "YO"],
    [/princess\s*pearl|\bppo\b/i, "PPO"],
    [/warm\s*white|\bwwo\b/i, "WWO"],
    [/blue\s*pearl|\bbpo\b/i, "BPO"],
    [/pink\s*oyster|djamor|\bpinks\b|\bpo\b/i, "PO-PNK"],
    [/king\s*oyster|eryngii|\bkings\b/i, "PO-KNG"],
    [/blue\s*oyster|pearl\s*oyster|\boysters?\b|ostreatus/i, "PO-BLU"],
    [/lion'?s?\s*mane|\blm\b|hericium/i, "LMP"],
    [/shiitake|lentinula|3782/i, "SHI-3782"],
    [/reishi|ganoderma/i, "REI-GAN"],
    [/cordyceps|militaris/i, "COR-MIL"],
    [/turkey\s*tail|trametes/i, "TT-01"],
  ];
  for (const [re, code] of aliases) {
    if (re.test(lower)) {
      const hit = strains.find((s) => s.code === code);
      if (hit) return hit;
    }
  }
  for (const s of strains) {
    if (lower.includes(s.common_name.toLowerCase()) || lower.includes(s.code.toLowerCase())) return s;
  }
  return strains[0] ?? null;
}

/** Deterministic local parser when GEMINI_API_KEY is not configured yet. */
export function heuristicParseFarmNote(rawInput: string, ctx: FarmContextSnapshot): ParsedFarmInputResult {
  const actions: ProposedAction[] = [];
  const warnings: string[] = [
    "GEMINI_API_KEY is not set on this Worker yet, so the built-in quick heuristic parser was used. Run `npx wrangler secret put GEMINI_API_KEY` for full Gemini Interactions API extraction.",
  ];
  const lower = rawInput.toLowerCase();
  const matchedStrain = matchStrainFromText(rawInput, ctx.strains);
  const strainId = matchedStrain?.id || ctx.strains[0]?.id || "str-lm01";
  const strainName = matchedStrain?.common_name || "Mushroom";

  const tempMatch = rawInput.match(/(\d+(?:\.\d+)?)\s*°?\s*c\b/i);
  const rhMatch = rawInput.match(/(\d+(?:\.\d+)?)\s*%\s*(?:rh|humidity)?/i);
  const co2Match = rawInput.match(/(\d{3,4})\s*ppm/i);
  if (tempMatch || rhMatch || co2Match) {
    const room =
      /incubat/i.test(lower)
        ? "Incubation Room"
        : /cold|cool|fridge/i.test(lower)
          ? "Cold Room"
          : /lab|hood/i.test(lower)
            ? "Lab / Flow Hood"
            : /tent\s*2|room\s*2/i.test(lower)
              ? "Fruiting Room 2"
              : "Fruiting Room 1";
    actions.push({
      id: `act-${crypto.randomUUID().slice(0, 8)}`,
      action: "log_environment",
      label: `Log ${room}: ${tempMatch ? `${tempMatch[1]}°C` : ""}${rhMatch ? ` · ${rhMatch[1]}% RH` : ""}${co2Match ? ` · ${co2Match[1]} ppm CO2` : ""}`.trim(),
      confidence: "medium",
      data: {
        logged_at: `${ctx.today} 08:00`,
        room_name: room,
        temp_c: tempMatch ? Number(tempMatch[1]) : null,
        humidity_pct: rhMatch ? Number(rhMatch[1]) : null,
        co2_ppm: co2Match ? Number(co2Match[1]) : null,
        observations: rawInput.slice(0, 220),
        action_taken: "",
      },
    });
  }

  const harvestMatch = rawInput.match(/(?:pick(?:ed)?|harvest(?:ed)?|pulled|yield(?:ed)?)\s+(\d+(?:\.\d+)?)\s*(kg|g)\b/i);
  if (harvestMatch) {
    const rawVal = Number(harvestMatch[1]);
    const kg = harvestMatch[2].toLowerCase() === "g" ? Number((rawVal / 1000).toFixed(3)) : rawVal;
    const flushMatch = rawInput.match(/(?:flush\s*#?(\d)|(\d)(?:st|nd|rd|th)\s*flush)/i);
    const flushNum = flushMatch ? Number(flushMatch[1] || flushMatch[2]) : 1;
    actions.push({
      id: `act-${crypto.randomUUID().slice(0, 8)}`,
      action: "log_harvest",
      label: `Harvest ${kg} kg ${strainName} (Flush #${flushNum})`,
      confidence: "medium",
      data: {
        harvest_date: ctx.today,
        batch_id: null,
        strain_id: strainId,
        flush_number: flushNum,
        weight_kg: kg,
        grade: /second|grade\s*b/i.test(lower) ? "B_seconds" : /dry|extract/i.test(lower) ? "drying_extract" : "A_premium",
        harvester: "Luke",
        notes: rawInput.slice(0, 240),
      },
    });
  }

  const batchMatch = rawInput.match(/(?:inoculat(?:ed|ing)|made|bagged|spawned|sterilis(?:ed|ing))\s+(\d+)\s*(?:x\s*)?(?:bags?|blocks?|jars?)/i);
  if (batchMatch) {
    const count = Number(batchMatch[1]);
    const wtMatch = rawInput.match(/(\d+(?:\.\d+)?)\s*kg\b/i);
    const unitKg = wtMatch ? Number(wtMatch[1]) : /grain|spawn/i.test(lower) ? 2.0 : 2.5;
    const isGrain = /grain|millet|rye|oats|spawn\s*bag/i.test(lower) && !/bulk|master|sawdust|banana|substrate|block/i.test(lower);
    const recipe = ctx.recipes.find((r) =>
      isGrain
        ? r.category === "grain_spawn"
        : /banana/i.test(lower)
          ? r.code === "REC-SUB-BANANA"
          : /shiitake/i.test(lower)
            ? r.code === "REC-SUB-SHII"
            : r.category === "bulk_substrate",
    );
    actions.push({
      id: `act-${crypto.randomUUID().slice(0, 8)}`,
      action: "create_batch",
      label: `New ${isGrain ? "Grain Spawn" : "Bulk Substrate"} batch: ${count} × ${unitKg} kg ${strainName}`,
      confidence: "medium",
      data: {
        batch_type: isGrain ? "grain_spawn" : "bulk_substrate",
        strain_id: strainId,
        recipe_id: recipe?.id ?? null,
        unit_count: count,
        unit_weight_kg: unitKg,
        dry_substrate_weight_kg: isGrain ? null : Number((count * unitKg * 0.4).toFixed(2)),
        spawn_rate_pct: isGrain ? null : 10,
        vessel_type: isGrain ? "Unicorn 3T Spawn Bag" : "Unicorn 14A 5lb Block",
        sterilisation_method: recipe?.category === "bulk_substrate" && /banana/i.test(lower) ? "atmospheric_steam" : "autoclave_15psi",
        sterilisation_minutes: 150,
        inoculation_date: ctx.today,
        stage: "incubating",
        location: "Incubation Room",
        notes: rawInput.slice(0, 240),
      },
    });
  }

  const cultureMatch = rawInput.match(/(?:poured|transferred|cloned|made|inoculated)\s+(\d+)\s*(agar\s*plates?|plates?|lc\s*jars?|liquid\s*cultures?|slants?)/i);
  if (cultureMatch) {
    const qty = `${cultureMatch[1]} ${cultureMatch[2]}`;
    const cType = /liquid|lc/i.test(cultureMatch[2]) ? "liquid_culture" : /slant/i.test(cultureMatch[2]) ? "master_slant" : "agar_plate";
    actions.push({
      id: `act-${crypto.randomUUID().slice(0, 8)}`,
      action: "create_culture",
      label: `New ${cType.replace("_", " ")} (${qty}) — ${strainName}`,
      confidence: "medium",
      data: {
        strain_id: strainId,
        recipe_id: ctx.recipes.find((r) => r.category === (cType === "liquid_culture" ? "liquid_culture" : "agar"))?.id ?? null,
        culture_type: cType,
        generation: "P2",
        volume_or_count: qty,
        created_date: ctx.today,
        status: "incubating",
        storage_location: "Lab Incubator",
        notes: rawInput.slice(0, 240),
      },
    });
  }

  const saleMatch = rawInput.match(/sold\s+(\d+(?:\.\d+)?)\s*(kg|punnets?|bags?|boxes?|bottles?|kits?)\b/i);
  if (saleMatch) {
    const qty = Number(saleMatch[1]);
    const unit = saleMatch[2].toLowerCase().replace(/s$/, "");
    const priceMatch = rawInput.match(/\$\s*(\d+(?:\.\d+)?)/);
    const unitPrice = priceMatch ? Number(priceMatch[1]) : 12;
    const customerMatch = rawInput.match(/\bto\s+([A-Z][A-Za-z0-9 '&-]{2,32})/);
    const total = Number((qty * unitPrice).toFixed(2));
    actions.push({
      id: `act-${crypto.randomUUID().slice(0, 8)}`,
      action: "log_sale",
      label: `Sale: ${qty} ${unit} ${strainName} ($${total.toFixed(2)} AUD)`,
      confidence: "medium",
      data: {
        sale_date: ctx.today,
        channel: /market/i.test(lower) ? "farmers_market" : /chef|restaurant|cafe|invoice/i.test(lower) ? "wholesale_chef" : "farm_gate",
        customer_name: customerMatch ? customerMatch[1].trim() : "Farm Customer",
        strain_id: strainId,
        item_description: `${strainName} (${unit})`,
        quantity: qty,
        unit,
        unit_price_aud: unitPrice,
        total_aud: total,
        payment_method: /invoice/i.test(lower) ? "invoice" : /cash/i.test(lower) ? "cash" : "card_square",
        payment_status: /invoice|unpaid/i.test(lower) ? "invoiced" : "paid",
        notes: rawInput.slice(0, 240),
      },
    });
  }

  if (actions.length === 0) {
    warnings.push("Could not extract specific numbers with the offline heuristic parser — edit this draft or configure GEMINI_API_KEY.");
    actions.push({
      id: `act-${crypto.randomUUID().slice(0, 8)}`,
      action: "log_environment",
      label: "General Farm Observation Note",
      confidence: "low",
      data: {
        logged_at: `${ctx.today} 09:00`,
        room_name: "Fruiting Room 1",
        observations: rawInput,
        action_taken: "",
      },
    });
  }

  return {
    summary: `Extracted ${actions.length} record${actions.length === 1 ? "" : "s"} from your farm note (heuristic mode).`,
    modelUsed: "local-heuristic",
    apiUsed: "local-heuristic",
    usedFallback: true,
    warnings,
    actions,
  };
}

export async function parseFarmNoteWithGemini(
  apiKey: string | undefined,
  model: string | undefined,
  rawInput: string,
  ctx: FarmContextSnapshot,
  images: ImageAttachment[] = [],
): Promise<ParsedFarmInputResult> {
  const key = (apiKey || "").trim();
  if (!key) {
    return heuristicParseFarmNote(rawInput, ctx);
  }

  const safeModel = (model || DEFAULT_GEMINI_MODEL).trim();
  const systemInstruction = buildSystemInstruction(ctx);

  // Interactions API multimodal input: array of typed content parts
  const inputParts: Array<Record<string, unknown>> = [
    {
      type: "text",
      text: `FARMER'S NOTE:\n${rawInput || "(Extract structured farm records from the attached photo(s).)"}`,
    },
  ];
  for (const img of images.slice(0, 3)) {
    inputParts.push({
      type: "image",
      data: img.base64,
      mime_type: img.mimeType,
    });
  }

  const payload = {
    model: safeModel,
    system_instruction: systemInstruction,
    input: images.length > 0 ? inputParts : (inputParts[0].text as string),
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: FARM_EXTRACTION_SCHEMA,
    },
  };

  const resp = await fetch(INTERACTIONS_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": key,
      "Api-Revision": INTERACTIONS_API_REVISION,
    },
    body: JSON.stringify(payload),
  });

  const rawBody = await resp.text();
  if (!resp.ok) {
    let detail = rawBody.slice(0, 400);
    try {
      const errJson = JSON.parse(rawBody) as { error?: { message?: string } };
      detail = errJson?.error?.message || detail;
    } catch {
      /* ignore */
    }
    throw new Error(`Gemini Interactions API (${safeModel}) HTTP ${resp.status}: ${detail}`);
  }

  const envelope = JSON.parse(rawBody) as Record<string, unknown>;
  const text = extractInteractionOutputText(envelope);
  if (!text) {
    throw new Error("Gemini Interactions API returned no model_output text.");
  }

  const parsed = JSON.parse(stripJsonFences(text)) as {
    summary?: string;
    warnings?: string[];
    actions?: Array<
      Record<string, unknown> & {
        action: ProposedActionType;
        label?: string;
        confidence?: "high" | "medium" | "low";
        data?: Record<string, unknown>;
      }
    >;
  };

  const validTypes = new Set<ProposedActionType>([
    "create_strain",
    "create_culture",
    "create_recipe",
    "create_batch",
    "update_batch",
    "log_environment",
    "log_harvest",
    "create_package",
    "log_sale",
  ]);

  const rawActions = (parsed.actions ?? []).filter((a) => validTypes.has(a.action));

  const cleanFk = (val: unknown): string | null => {
    if (val == null) return null;
    const s = String(val).trim();
    if (!s || /^(null|none|n\/a|na|unknown|undefined|-)$/i.test(s)) return null;
    return s;
  };

  // Collect new strains & recipes being created in the SAME AI response so downstream actions can link to them!
  const pendingStrains: Array<{ code: string; name: string }> = [];
  const pendingRecipes: Array<{ name: string; code: string }> = [];
  for (const a of rawActions) {
    const sub = (a[a.action] && typeof a[a.action] === "object" ? a[a.action] : a.data) as Record<string, unknown> | undefined;
    if (!sub) continue;
    if (a.action === "create_strain") {
      const code = cleanFk(sub.code);
      const name = cleanFk(sub.common_name);
      if (code || name) pendingStrains.push({ code: (code || name || "").toUpperCase(), name: name || code || "" });
    } else if (a.action === "create_recipe") {
      const name = cleanFk(sub.name);
      const code = cleanFk(sub.code);
      if (name || code) pendingRecipes.push({ name: name || code || "", code: code || "" });
    }
  }

  const resolveStrainFromCtx = (val: unknown, fallbackLabel: string): string | null => {
    const s = cleanFk(val);
    if (s) {
      const exact = ctx.strains.find(
        (x) =>
          x.id === s ||
          x.code.toLowerCase() === s.toLowerCase() ||
          x.common_name.toLowerCase() === s.toLowerCase(),
      );
      if (exact) return exact.id;

      // Preserve reference to a new strain being created in the same AI batch!
      const pending = pendingStrains.find(
        (p) => p.code.toLowerCase() === s.toLowerCase() || p.name.toLowerCase() === s.toLowerCase(),
      );
      if (pending) return pending.code;

      const fuzzy = matchStrainFromText(s, ctx.strains);
      if (fuzzy) return fuzzy.id;
    }
    const fromLabel = matchStrainFromText(fallbackLabel, ctx.strains);
    return fromLabel?.id ?? ctx.strains[0]?.id ?? null;
  };

  const normalizeActionData = (action: ProposedActionType, raw: Record<string, unknown>, label: string): Record<string, unknown> => {
    const out: Record<string, unknown> = { ...raw };

    if (action === "create_strain") {
      if (out.code) out.code = String(out.code).trim().toUpperCase();
      return out;
    }

    if ("strain_id" in out || ["create_culture", "create_batch", "log_harvest"].includes(action)) {
      const required = ["create_culture", "create_batch", "log_harvest"].includes(action);
      const resolved = resolveStrainFromCtx(out.strain_id, label);
      out.strain_id = required ? resolved || ctx.strains[0]?.id || "str-lmp" : cleanFk(out.strain_id) ? resolved : null;
    }

    if ("recipe_id" in out) {
      const s = cleanFk(out.recipe_id);
      if (!s) {
        out.recipe_id = null;
      } else {
        const hit = ctx.recipes.find(
          (r) =>
            r.id === s ||
            r.code.toLowerCase() === s.toLowerCase() ||
            r.name.toLowerCase().includes(s.toLowerCase()),
        );
        if (hit) {
          out.recipe_id = hit.id;
        } else {
          // Preserve link to a recipe being created in the SAME AI batch!
          const pendingRec = pendingRecipes.find(
            (r) =>
              r.name.toLowerCase() === s.toLowerCase() ||
              r.name.toLowerCase().includes(s.toLowerCase()) ||
              s.toLowerCase().includes(r.name.toLowerCase()) ||
              (r.code && r.code.toLowerCase() === s.toLowerCase()),
          );
          out.recipe_id = pendingRec ? pendingRec.name : null;
        }
      }
    }

    if ("parent_culture_id" in out) {
      const s = cleanFk(out.parent_culture_id);
      const hit = s ? ctx.cultures.find((c) => c.id === s || c.lot_code.toLowerCase() === s.toLowerCase()) : null;
      out.parent_culture_id = hit ? hit.id : null;
    }

    for (const key of ["parent_batch_id", "batch_id"] as const) {
      if (key in out) {
        const s = cleanFk(out[key]);
        const hit = s ? ctx.batches.find((b) => b.id === s || b.lot_code.toLowerCase() === s.toLowerCase()) : null;
        out[key] = hit ? hit.id : null;
      }
    }

    if ("package_id" in out) {
      const s = cleanFk(out.package_id);
      const hit = s
        ? ctx.packages.find(
            (p) =>
              p.id === s ||
              p.lot_code.toLowerCase() === s.toLowerCase() ||
              p.product_name.toLowerCase() === s.toLowerCase(),
          )
        : null;
      out.package_id = hit ? hit.id : null;
    }

    return out;
  };

  const actions: ProposedAction[] = rawActions.map((a) => {
      const typedSub = a[a.action];
      const rawData =
        typedSub && typeof typedSub === "object"
          ? (typedSub as Record<string, unknown>)
          : a.data && typeof a.data === "object"
            ? a.data
            : {};
      const label = a.label || a.action.replace(/_/g, " ");
      return {
        id: `act-${crypto.randomUUID().slice(0, 8)}`,
        action: a.action,
        label,
        confidence: a.confidence === "low" || a.confidence === "medium" ? a.confidence : "high",
        data: normalizeActionData(a.action, rawData, `${label} ${rawInput}`),
      };
    });

  return {
    summary: parsed.summary || `Parsed ${actions.length} structured farm record(s).`,
    modelUsed: String(envelope.model || safeModel),
    apiUsed: "interactions",
    interactionId: typeof envelope.id === "string" ? envelope.id : undefined,
    usedFallback: false,
    warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
    actions,
  };
}
