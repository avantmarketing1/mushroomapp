/**
 * Multimodal Gemini AI + Deterministic Fallback Parser for Unstructured Mushroom Farm Notes.
 * Converts natural spoken/typed farm logs (and optional photos of labels, scales, whiteboards,
 * or grow-room controllers) into structured, reviewable D1 SQL actions.
 */

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";

export interface FarmContextSnapshot {
  today: string;
  strains: Array<{ id: string; code: string; common_name: string; scientific_name: string }>;
  recipes: Array<{ id: string; code: string; name: string; category: string }>;
  cultures: Array<{ id: string; lot_code: string; culture_type: string; strain_id: string; status: string }>;
  batches: Array<{ id: string; lot_code: string; batch_type: string; strain_id: string; stage: string; unit_count: number }>;
  packages: Array<{ id: string; lot_code: string; product_name: string; units_remaining: number; unit_price_aud: number }>;
}

export type ProposedActionType =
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
  usedFallback: boolean;
  warnings: string[];
  actions: ProposedAction[];
}

export interface ImageAttachment {
  mimeType: string;
  base64: string;
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const m = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1].trim() : trimmed;
}

function buildSystemPrompt(ctx: FarmContextSnapshot): string {
  return `You are an expert commercial gourmet & functional mushroom farm records assistant for Field to Forest Farm (Northern Rivers NSW, Australia).
Your job is to convert the farmer's unstructured voice/text note (and any attached photo of labels, scales, whiteboard, or climate displays) into clean, structured database actions.

Today's date (Australian local): ${ctx.today}

EXISTING FARM CONTEXT (match these exact IDs whenever the farmer refers to a species, recipe, culture, batch, or package):
Strains: ${JSON.stringify(ctx.strains)}
Recipes: ${JSON.stringify(ctx.recipes)}
Active Cultures: ${JSON.stringify(ctx.cultures.slice(0, 35))}
Active Batches: ${JSON.stringify(ctx.batches.slice(0, 40))}
Active Packages: ${JSON.stringify(ctx.packages.slice(0, 25))}

Return ONLY valid JSON matching this exact schema:
{
  "summary": "One concise sentence summarising what was logged",
  "warnings": ["Any ambiguity or assumption the farmer should double-check before committing"],
  "actions": [
    {
      "action": "create_culture" | "create_recipe" | "create_batch" | "update_batch" | "log_environment" | "log_harvest" | "create_package" | "log_sale",
      "label": "Short human-readable summary of this single record",
      "confidence": "high" | "medium" | "low",
      "data": { ... fields matching the chosen action below ... }
    }
  ]
}

ACTION DATA SCHEMAS:
1. "create_culture":
   { "strain_id": string, "recipe_id": string|null, "parent_culture_id": string|null, "culture_type": "master_slant"|"agar_plate"|"liquid_culture"|"spore_print"|"clone_tissue", "generation": "P1"|"P2"|..., "volume_or_count": string (e.g. "12 plates" or "500 mL"), "created_date": "YYYY-MM-DD", "status": "incubating"|"colonised"|"active_use"|"cold_storage"|"contaminated", "storage_location": string, "notes": string }

2. "create_recipe":
   { "name": string, "category": "agar"|"liquid_culture"|"grain_spawn"|"bulk_substrate"|"extract"|"cleaning", "base_yield_amount": number, "base_yield_unit": string, "ingredients": [{"name": string, "amount": number, "unit": string, "notes": string}], "hydration_pct": number|null, "sterilisation_method": "autoclave_15psi"|"atmospheric_steam"|"lime_bath"|"hot_water_pasteurise"|"cold_ferment"|"none", "sterilisation_temp_c": number|null, "sterilisation_minutes": number|null, "steps_markdown": string, "notes": string }

3. "create_batch":
   { "batch_type": "grain_spawn"|"bulk_substrate"|"fruiting_log", "strain_id": string, "recipe_id": string|null, "parent_culture_id": string|null, "parent_batch_id": string|null, "unit_count": number, "unit_weight_kg": number, "dry_substrate_weight_kg": number|null, "spawn_rate_pct": number|null, "vessel_type": string, "sterilisation_method": string, "sterilisation_minutes": number|null, "inoculation_date": "YYYY-MM-DD", "stage": "prep"|"sterilising"|"inoculated"|"incubating"|"colonised"|"fruiting", "location": string, "notes": string }
   Note: For bulk substrate, if wet weight is given and hydration ~60%, estimate dry_substrate_weight_kg = round(unit_count * unit_weight_kg * 0.4, 2).

4. "update_batch":
   { "batch_id": string (match active batch id), "lot_code": string|null, "stage": "prep"|"sterilising"|"inoculated"|"incubating"|"colonised"|"fruiting"|"resting"|"completed"|"contaminated"|"spent_compost"|null, "location": string|null, "shake_date": "YYYY-MM-DD"|null, "full_colonisation_date": "YYYY-MM-DD"|null, "fruiting_start_date": "YYYY-MM-DD"|null, "contaminated_units": number|null, "contamination_type": string|null, "notes": string }

5. "log_environment":
   { "logged_at": "YYYY-MM-DD HH:MM", "room_name": string (e.g. "Fruiting Room 1", "Incubation Room", "Lab / Flow Hood", "Cold Room"), "temp_c": number|null, "humidity_pct": number|null, "co2_ppm": number|null, "fae_cycles_per_hr": number|null, "light_hours": number|null, "substrate_temp_c": number|null, "batch_id": string|null, "observations": string, "action_taken": string }

6. "log_harvest":
   { "harvest_date": "YYYY-MM-DD", "batch_id": string|null, "strain_id": string, "flush_number": number (default 1), "weight_kg": number, "dry_weight_kg": number|null, "grade": "A_premium"|"B_seconds"|"drying_extract"|"cull", "harvester": string, "notes": string }

7. "create_package":
   { "strain_id": string|null, "product_name": string, "product_form": "fresh_punnet"|"fresh_bulk"|"dried"|"powder"|"extract_tincture"|"grow_kit"|"spawn_bag", "pack_size_g": number|null, "units_packed": number, "unit_price_aud": number, "packed_date": "YYYY-MM-DD", "best_before_date": "YYYY-MM-DD"|"", "storage_location": string, "notes": string }

8. "log_sale":
   { "sale_date": "YYYY-MM-DD", "channel": "farmers_market"|"wholesale_chef"|"online_shop"|"farm_gate"|"csa_box", "customer_name": string, "package_id": string|null, "strain_id": string|null, "item_description": string, "quantity": number, "unit": string, "unit_price_aud": number, "total_aud": number, "payment_method": "card_square"|"stripe"|"cash"|"bank_transfer"|"invoice", "payment_status": "paid"|"invoiced"|"pending", "notes": string }

RULES:
- A single farm note frequently describes MULTIPLE events (e.g. harvested + packed + sold, or logged room temp + spotted contamination). Emit one action per distinct event!
- Use metric units (kg, g, L, mL, °C) and AUD currency.
- If a date is omitted, use "${ctx.today}".
- Match species/strains fuzzy-intelligently (e.g. "LM" or "lions mane" -> Lion's Mane strain_id; "blueys" or "oyster" -> Blue Oyster; "pinks" -> Pink Oyster; "shiitakes" -> Shiitake).
- Never invent measurements that weren't mentioned.`;
}

function matchStrainFromText(text: string, strains: FarmContextSnapshot["strains"]): FarmContextSnapshot["strains"][0] | null {
  const lower = text.toLowerCase();
  const aliases: Array<[RegExp, string]> = [
    [/lion'?s?\s*mane|\blm\b|hericium/i, "LM-01"],
    [/pink\s*oyster|djamor|\bpinks\b/i, "PO-PNK"],
    [/king\s*oyster|eryngii|\bkings\b/i, "PO-KNG"],
    [/blue\s*oyster|pearl\s*oyster|\boysters?\b|ostreatus/i, "PO-BLU"],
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
    "GEMINI_API_KEY is not set on this Worker yet, so the built-in quick heuristic parser was used. Run `npx wrangler secret put GEMINI_API_KEY` for full multimodal Gemini AI extraction.",
  ];
  const lower = rawInput.toLowerCase();
  const matchedStrain = matchStrainFromText(rawInput, ctx.strains);
  const strainId = matchedStrain?.id || ctx.strains[0]?.id || "str-lm01";
  const strainName = matchedStrain?.common_name || "Mushroom";

  // 1. Environment readings (temp / humidity / CO2)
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
        fae_cycles_per_hr: null,
        light_hours: null,
        substrate_temp_c: null,
        batch_id: null,
        observations: rawInput.slice(0, 220),
        action_taken: "",
      },
    });
  }

  // 2. Harvest detection ("picked 4.5 kg", "harvested 3.2kg")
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
        dry_weight_kg: null,
        grade: /second|grade\s*b/i.test(lower) ? "B_seconds" : /dry|extract/i.test(lower) ? "drying_extract" : "A_premium",
        harvester: "Luke",
        notes: rawInput.slice(0, 240),
      },
    });
  }

  // 3. Batch creation ("inoculated 18 bags of 2.5kg", "made 12 grain spawn bags")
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
        parent_culture_id: null,
        parent_batch_id: null,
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

  // 4. Culture creation ("poured 20 agar plates", "made 4 liquid culture jars")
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
        parent_culture_id: null,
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

  // 5. Sales detection ("sold 4kg to Harvest for $128", "sold 15 punnets at $12")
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
        package_id: null,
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
    warnings.push("Could not extract specific numbers with the offline heuristic parser — edit this draft or configure GEMINI_API_KEY for full AI understanding.");
    actions.push({
      id: `act-${crypto.randomUUID().slice(0, 8)}`,
      action: "log_environment",
      label: "General Farm Observation Note",
      confidence: "low",
      data: {
        logged_at: `${ctx.today} 09:00`,
        room_name: "Fruiting Room 1",
        temp_c: null,
        humidity_pct: null,
        co2_ppm: null,
        fae_cycles_per_hr: null,
        light_hours: null,
        substrate_temp_c: null,
        batch_id: null,
        observations: rawInput,
        action_taken: "",
      },
    });
  }

  return {
    summary: `Extracted ${actions.length} record${actions.length === 1 ? "" : "s"} from your farm note (heuristic mode).`,
    modelUsed: "local-heuristic",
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
  const prompt = buildSystemPrompt(ctx);
  const parts: Array<Record<string, unknown>> = [
    { text: prompt },
    { text: `FARMER'S NOTE:\n${rawInput || "(See attached photo)"}` },
  ];

  for (const img of images.slice(0, 3)) {
    parts.push({
      inline_data: {
        mime_type: img.mimeType,
        data: img.base64,
      },
    });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent?key=${encodeURIComponent(key)}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    }),
  });

  const rawBody = await resp.text();
  if (!resp.ok) {
    let detail = rawBody.slice(0, 320);
    try {
      const errJson = JSON.parse(rawBody) as { error?: { message?: string } };
      detail = errJson?.error?.message || detail;
    } catch {
      /* ignore */
    }
    throw new Error(`Gemini API (${safeModel}) HTTP ${resp.status}: ${detail}`);
  }

  const envelope = JSON.parse(rawBody) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = (envelope.candidates?.[0]?.content?.parts ?? [])
    .map((p) => String(p.text ?? ""))
    .join("")
    .trim();

  if (!text) throw new Error("Gemini returned an empty response.");

  const parsed = JSON.parse(stripJsonFences(text)) as {
    summary?: string;
    warnings?: string[];
    actions?: Array<{
      action: ProposedActionType;
      label?: string;
      confidence?: "high" | "medium" | "low";
      data?: Record<string, unknown>;
    }>;
  };

  const validTypes = new Set<ProposedActionType>([
    "create_culture",
    "create_recipe",
    "create_batch",
    "update_batch",
    "log_environment",
    "log_harvest",
    "create_package",
    "log_sale",
  ]);

  const actions: ProposedAction[] = (parsed.actions ?? [])
    .filter((a) => validTypes.has(a.action))
    .map((a) => ({
      id: `act-${crypto.randomUUID().slice(0, 8)}`,
      action: a.action,
      label: a.label || a.action.replace(/_/g, " "),
      confidence: a.confidence === "low" || a.confidence === "medium" ? a.confidence : "high",
      data: a.data ?? {},
    }));

  return {
    summary: parsed.summary || `Parsed ${actions.length} structured farm record(s).`,
    modelUsed: safeModel,
    usedFallback: false,
    warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
    actions,
  };
}
