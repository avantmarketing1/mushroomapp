import { Hono } from "hono";
import {
  buildLogoutCookieHeader,
  buildSessionCookieHeader,
  checkAuthRequest,
  checkRateLimit,
  createSignedSessionToken,
  isLocalhostUrl,
  verifyAdminPassword,
  type AuthEnv,
} from "./auth";
import {
  DEFAULT_GEMINI_MODEL,
  parseFarmNoteWithGemini,
  type FarmContextSnapshot,
  type ImageAttachment,
  type ProposedAction,
} from "./ai";

export interface Env extends AuthEnv {
  ASSETS: Fetcher;
  DB: D1Database;
  SITE_URL?: string;
  BASE_PATH?: string;
  BRAND_NAME?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

const BASE = "/mushrooms/app";
const app = new Hono<{ Bindings: Env }>();

function nowSql(): string {
  return new Date().toISOString().replace("T", " ").slice(0, 19);
}

function todayAu(): string {
  // Australia/Sydney (+10/+11) approximation using UTC+10:30 for clean date defaults
  const d = new Date(Date.now() + 10.5 * 3600_000);
  return d.toISOString().slice(0, 10);
}

function shortId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function clientIp(req: Request): string {
  return req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "local";
}

function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function generateLotCode(db: D1Database, table: string, prefix: string, strainCode = "GEN"): Promise<string> {
  const cleanCode = strainCode.replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 6) || "GEN";
  const yymmdd = todayAu().replace(/-/g, "").slice(2);
  const stem = `${prefix}-${cleanCode}-${yymmdd}`;
  const row = await db
    .prepare(`SELECT COUNT(*) as c FROM ${table} WHERE lot_code LIKE ?`)
    .bind(`${stem}%`)
    .first<{ c: number }>();
  const seq = String((row?.c ?? 0) + 1).padStart(2, "0");
  return `${stem}-${seq}`;
}

async function getStrainCode(db: D1Database, strainId: string | null | undefined): Promise<string> {
  if (!strainId) return "MIX";
  const r = await db.prepare("SELECT code FROM species_strains WHERE id = ? LIMIT 1").bind(strainId).first<{ code: string }>();
  return r?.code || "GEN";
}

async function loadFarmContext(db: D1Database): Promise<FarmContextSnapshot> {
  const [strains, recipes, cultures, batches, packages] = await Promise.all([
    db.prepare("SELECT id, code, common_name, scientific_name FROM species_strains WHERE active = 1 ORDER BY common_name").all(),
    db.prepare("SELECT id, code, name, category FROM recipes ORDER BY category, name").all(),
    db
      .prepare("SELECT id, lot_code, culture_type, strain_id, status FROM cultures WHERE status NOT IN ('depleted','archived') ORDER BY created_date DESC LIMIT 50")
      .all(),
    db
      .prepare("SELECT id, lot_code, batch_type, strain_id, stage, unit_count FROM production_batches WHERE stage NOT IN ('completed','spent_compost') ORDER BY created_at DESC LIMIT 60")
      .all(),
    db
      .prepare("SELECT id, lot_code, product_name, units_remaining, unit_price_aud FROM inventory_packages WHERE units_remaining > 0 ORDER BY packed_date DESC LIMIT 40")
      .all(),
  ]);

  return {
    today: todayAu(),
    strains: strains.results as FarmContextSnapshot["strains"],
    recipes: recipes.results as FarmContextSnapshot["recipes"],
    cultures: cultures.results as FarmContextSnapshot["cultures"],
    batches: batches.results as FarmContextSnapshot["batches"],
    packages: packages.results as FarmContextSnapshot["packages"],
  };
}

// Error handler always returning JSON for API calls
app.onError((err, c) => {
  const msg = err instanceof Error ? err.message : String(err);
  if (c.req.path.includes("/api/")) {
    return c.json({ error: msg || "Internal server error" }, 500);
  }
  return c.text(`Server error: ${msg}`, 500);
});

// Global security headers + noindex for private farm operations app
app.use("*", async (c, next) => {
  await next();
  const url = new URL(c.req.url);
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("X-Robots-Tag", "noindex, nofollow");
  if (url.protocol === "https:") {
    c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
});

const PLATFORM_AI_MODEL_URL = "https://fieldtoforestfarm.com.au/api/ai/default-model";
let cachedPlatformModel: { value: string; at: number } | null = null;

async function resolveMushroomGeminiModel(env: Env): Promise<string> {
  const fallback = (env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  if (cachedPlatformModel && Date.now() - cachedPlatformModel.at < 60_000) {
    return cachedPlatformModel.value;
  }
  try {
    const resp = await fetch(PLATFORM_AI_MODEL_URL, { signal: AbortSignal.timeout(2000) });
    if (resp.ok) {
      const data = (await resp.json()) as { defaultTextModel?: string };
      const cleaned = String(data.defaultTextModel || "")
        .trim()
        .replace(/^models\//i, "")
        .replace(/[^a-zA-Z0-9._-]/g, "")
        .slice(0, 80);
      if (cleaned) {
        cachedPlatformModel = { value: cleaned, at: Date.now() };
        return cleaned;
      }
    }
  } catch {
    /* fallback to env / default */
  }
  return fallback;
}

// ── AUTH ENDPOINTS (unauthenticated) ─────────────────────────────────────────
app.get(`${BASE}/api/auth/session`, async (c) => {
  const auth = await checkAuthRequest(c.req.raw, c.env);
  return c.json({
    authenticated: auth.ok,
    authEnabled: Boolean((c.env.ADMIN_PASSWORD || "").trim()),
    mode: auth.mode ?? null,
    localhostDev: isLocalhostUrl(c.req.url) && !(c.env.ADMIN_PASSWORD || "").trim(),
    geminiReady: Boolean((c.env.GEMINI_API_KEY || "").trim()),
    geminiModel: await resolveMushroomGeminiModel(c.env),
    error: auth.ok ? null : auth.error,
  });
});

app.post(`${BASE}/api/auth/login`, async (c) => {
  const adminPassword = (c.env.ADMIN_PASSWORD || "").trim();
  const isHttps = new URL(c.req.url).protocol === "https:";
  if (!adminPassword) {
    if (isLocalhostUrl(c.req.url)) return c.json({ ok: true, mode: "localhost-dev" });
    return c.json({ error: "ADMIN_PASSWORD secret is not configured. Run `npx wrangler secret put ADMIN_PASSWORD`." }, 503);
  }
  const rl = checkRateLimit(`mushroom_login:${clientIp(c.req.raw)}`, 8, 15 * 60_000);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json({ error: `Too many sign-in attempts. Try again in ${rl.retryAfterSec}s.` }, 429);
  }
  const body = (await c.req.json().catch(() => ({}))) as { password?: string };
  const valid = await verifyAdminPassword(body.password || "", adminPassword);
  if (!valid) {
    await new Promise((r) => setTimeout(r, 400));
    return c.json({ error: "Invalid farm administrator password." }, 401);
  }
  const signingSecret = (c.env.SESSION_SECRET || adminPassword).trim();
  const token = await createSignedSessionToken(signingSecret);
  c.header("Set-Cookie", buildSessionCookieHeader(token, isHttps));
  return c.json({ ok: true });
});

app.post(`${BASE}/api/auth/logout`, (c) => {
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", buildLogoutCookieHeader(isHttps));
  return c.json({ ok: true });
});

// Health endpoint (safe, non-sensitive)
app.get(`${BASE}/api/health`, (c) =>
  c.json({
    ok: true,
    app: "fieldtoforest-mushrooms",
    basePath: BASE,
    dbBound: Boolean(c.env.DB),
    geminiReady: Boolean((c.env.GEMINI_API_KEY || "").trim()),
    authConfigured: Boolean((c.env.ADMIN_PASSWORD || "").trim()),
  }),
);

// ── AUTH GUARD FOR ALL PROTECTED FARM API ROUTES ─────────────────────────────
app.use(`${BASE}/api/*`, async (c, next) => {
  const p = c.req.path;
  if (p.startsWith(`${BASE}/api/auth/`) || p === `${BASE}/api/health`) {
    return next();
  }
  const auth = await checkAuthRequest(c.req.raw, c.env);
  if (!auth.ok) {
    return c.json({ error: auth.error || "Unauthorized" }, auth.status as 401 | 503);
  }
  if (!c.env.DB) {
    return c.json({ error: "D1 database binding 'DB' is not configured." }, 503);
  }
  return next();
});

// ── UNIFIED BOOTSTRAP & FARM ANALYTICS ───────────────────────────────────────
app.get(`${BASE}/api/bootstrap`, async (c) => {
  const db = c.env.DB;
  const [strainsRes, recipesRes, culturesRes, batchesRes, envRes, harvestsRes, packagesRes, salesRes, inboxRes] = await Promise.all([
    db.prepare("SELECT * FROM species_strains WHERE active = 1 ORDER BY common_name ASC").all(),
    db.prepare("SELECT * FROM recipes ORDER BY category ASC, name ASC").all(),
    db.prepare("SELECT * FROM cultures ORDER BY created_date DESC, created_at DESC LIMIT 200").all(),
    db.prepare("SELECT * FROM production_batches ORDER BY created_at DESC LIMIT 250").all(),
    db.prepare("SELECT * FROM environment_logs ORDER BY logged_at DESC, created_at DESC LIMIT 200").all(),
    db.prepare("SELECT * FROM harvests ORDER BY harvest_date DESC, created_at DESC LIMIT 300").all(),
    db.prepare("SELECT * FROM inventory_packages ORDER BY packed_date DESC, created_at DESC LIMIT 200").all(),
    db.prepare("SELECT * FROM sales_orders ORDER BY sale_date DESC, created_at DESC LIMIT 300").all(),
    db.prepare("SELECT * FROM farm_events_inbox ORDER BY created_at DESC LIMIT 40").all(),
  ]);

  const strains = strainsRes.results as Array<Record<string, unknown>>;
  const batches = batchesRes.results as Array<Record<string, unknown>>;
  const harvests = harvestsRes.results as Array<Record<string, unknown>>;
  const packages = packagesRes.results as Array<Record<string, unknown>>;
  const sales = salesRes.results as Array<Record<string, unknown>>;
  const envLogs = envRes.results as Array<Record<string, unknown>>;

  // Compute harvest totals + Biological Efficiency % per batch
  const harvestByBatch = new Map<string, { totalKg: number; flushes: number }>();
  for (const h of harvests) {
    const bid = h.batch_id ? String(h.batch_id) : "";
    if (!bid) continue;
    const prev = harvestByBatch.get(bid) || { totalKg: 0, flushes: 0 };
    prev.totalKg += Number(h.weight_kg || 0);
    prev.flushes = Math.max(prev.flushes, Number(h.flush_number || 1));
    harvestByBatch.set(bid, prev);
  }

  const enrichedBatches: Array<
    Record<string, unknown> & {
      harvested_kg: number;
      flushes_logged: number;
      biological_efficiency_pct: number | null;
      contamination_pct: number;
    }
  > = batches.map((b) => {
    const h = harvestByBatch.get(String(b.id)) || { totalKg: 0, flushes: 0 };
    const dryKg = Number(b.dry_substrate_weight_kg || 0);
    const bePct = dryKg > 0 && h.totalKg > 0 ? Number(((h.totalKg / dryKg) * 100).toFixed(1)) : null;
    const units = Number(b.unit_count || 0);
    const contam = Number(b.contaminated_units || 0);
    const contamPct = units > 0 ? Number(((contam / units) * 100).toFixed(1)) : 0;
    return {
      ...b,
      harvested_kg: Number(h.totalKg.toFixed(3)),
      flushes_logged: h.flushes,
      biological_efficiency_pct: bePct,
      contamination_pct: contamPct,
    };
  });

  // 30-day analytics
  const d30 = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const harvest30Kg = harvests
    .filter((h) => String(h.harvest_date || "") >= d30)
    .reduce((acc, h) => acc + Number(h.weight_kg || 0), 0);
  const revenue30Aud = sales
    .filter((s) => String(s.sale_date || "") >= d30)
    .reduce((acc, s) => acc + Number(s.total_aud || 0), 0);
  const unpaidAud = sales
    .filter((s) => s.payment_status !== "paid")
    .reduce((acc, s) => acc + Number(s.total_aud || 0), 0);

  const activeFruitingBlocks = enrichedBatches
    .filter((b) => b.batch_type === "bulk_substrate" && b.stage === "fruiting")
    .reduce((acc, b) => acc + Math.max(0, Number(b.unit_count || 0) - Number(b.contaminated_units || 0)), 0);
  const activeIncubatingUnits = enrichedBatches
    .filter((b) => ["inoculated", "incubating", "colonised"].includes(String(b.stage)))
    .reduce((acc, b) => acc + Math.max(0, Number(b.unit_count || 0) - Number(b.contaminated_units || 0)), 0);

  const beValues = enrichedBatches
    .map((b) => b.biological_efficiency_pct)
    .filter((v): v is number => typeof v === "number" && v > 0);
  const avgBePct = beValues.length ? Number((beValues.reduce((a, b) => a + b, 0) / beValues.length).toFixed(1)) : null;

  const totalUnitsAll = enrichedBatches.reduce((a, b) => a + Number(b.unit_count || 0), 0);
  const totalContamAll = enrichedBatches.reduce((a, b) => a + Number(b.contaminated_units || 0), 0);
  const contamRatePct = totalUnitsAll > 0 ? Number(((totalContamAll / totalUnitsAll) * 100).toFixed(1)) : 0;

  // Smart operational alerts
  const alerts: Array<{ level: "warn" | "info"; message: string; tab: string }> = [];
  if (!(c.env.GEMINI_API_KEY || "").trim()) {
    alerts.push({
      level: "info",
      message: "Set GEMINI_API_KEY via `npx wrangler secret put GEMINI_API_KEY` to enable full multimodal Gemini AI Quick-Log (heuristic fallback active).",
      tab: "ai",
    });
  }
  const latestByRoom = new Map<string, Record<string, unknown>>();
  for (const log of envLogs) {
    const r = String(log.room_name || "");
    if (r && !latestByRoom.has(r)) latestByRoom.set(r, log);
  }
  for (const [room, log] of latestByRoom.entries()) {
    if (room.toLowerCase().includes("fruiting")) {
      const co2 = Number(log.co2_ppm || 0);
      const rh = Number(log.humidity_pct || 0);
      if (co2 > 1100) alerts.push({ level: "warn", message: `${room} CO2 is elevated (${co2} ppm) — check fresh air exchange.`, tab: "environment" });
      if (rh > 0 && rh < 80) alerts.push({ level: "warn", message: `${room} humidity is low (${rh}% RH) — check fogger/humidifier.`, tab: "environment" });
    }
  }
  if (unpaidAud > 0) {
    alerts.push({ level: "info", message: `$${unpaidAud.toFixed(2)} AUD in open/invoiced wholesale orders awaiting payment.`, tab: "sales" });
  }
  const activeStockPacks = packages.reduce((acc, p) => acc + Number(p.units_remaining || 0), 0);

  return c.json(
    {
      today: todayAu(),
      strains,
      recipes: recipesRes.results,
      cultures: culturesRes.results,
      batches: enrichedBatches,
      environmentLogs: envLogs,
      harvests,
      packages,
      sales,
      aiInbox: inboxRes.results,
      geminiReady: Boolean((c.env.GEMINI_API_KEY || "").trim()),
      geminiModel: await resolveMushroomGeminiModel(c.env),
      kpis: {
        activeFruitingBlocks,
        activeIncubatingUnits,
        harvest30Kg: Number(harvest30Kg.toFixed(2)),
        revenue30Aud: Number(revenue30Aud.toFixed(2)),
        unpaidAud: Number(unpaidAud.toFixed(2)),
        avgBePct,
        contamRatePct,
        activeStockPacks,
      },
      alerts,
    },
    200,
    { "Cache-Control": "no-store" },
  );
});

// ── 1. STRAINS CRUD ──────────────────────────────────────────────────────────
app.post(`${BASE}/api/strains`, async (c) => {
  const b = (await c.req.json()) as Record<string, unknown>;
  const id = String(b.id || shortId("str"));
  const code = String(b.code || "").trim().toUpperCase();
  const commonName = String(b.common_name || "").trim();
  if (!code || !commonName) return c.json({ error: "Strain code and common name are required." }, 422);
  const now = nowSql();

  await c.env.DB.prepare(
    `INSERT INTO species_strains
      (id, code, common_name, scientific_name, strain_name, source_vendor, acquired_date, incubation_temp_c, fruiting_temp_c, fruiting_rh_pct, fruiting_co2_ppm, colonisation_days, preferred_substrate, notes, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
      code=excluded.code, common_name=excluded.common_name, scientific_name=excluded.scientific_name,
      strain_name=excluded.strain_name, source_vendor=excluded.source_vendor, acquired_date=excluded.acquired_date,
      incubation_temp_c=excluded.incubation_temp_c, fruiting_temp_c=excluded.fruiting_temp_c,
      fruiting_rh_pct=excluded.fruiting_rh_pct, fruiting_co2_ppm=excluded.fruiting_co2_ppm,
      colonisation_days=excluded.colonisation_days, preferred_substrate=excluded.preferred_substrate,
      notes=excluded.notes, active=excluded.active, updated_at=excluded.updated_at`,
  )
    .bind(
      id,
      code,
      commonName,
      String(b.scientific_name || ""),
      String(b.strain_name || ""),
      String(b.source_vendor || ""),
      String(b.acquired_date || todayAu()),
      b.incubation_temp_c != null && b.incubation_temp_c !== "" ? Number(b.incubation_temp_c) : null,
      b.fruiting_temp_c != null && b.fruiting_temp_c !== "" ? Number(b.fruiting_temp_c) : null,
      b.fruiting_rh_pct != null && b.fruiting_rh_pct !== "" ? Number(b.fruiting_rh_pct) : null,
      b.fruiting_co2_ppm != null && b.fruiting_co2_ppm !== "" ? Number(b.fruiting_co2_ppm) : null,
      b.colonisation_days != null && b.colonisation_days !== "" ? Number(b.colonisation_days) : null,
      String(b.preferred_substrate || ""),
      String(b.notes || ""),
      b.active === false || b.active === 0 ? 0 : 1,
      now,
      now,
    )
    .run();

  return c.json({ ok: true, id });
});

app.delete(`${BASE}/api/strains/:id`, async (c) => {
  await c.env.DB.prepare("UPDATE species_strains SET active = 0, updated_at = ? WHERE id = ?").bind(nowSql(), c.req.param("id")).run();
  return c.json({ ok: true });
});

// ── 2. RECIPES CRUD ──────────────────────────────────────────────────────────
app.post(`${BASE}/api/recipes`, async (c) => {
  const b = (await c.req.json()) as Record<string, unknown>;
  const id = String(b.id || shortId("rec"));
  const name = String(b.name || "").trim();
  const category = String(b.category || "bulk_substrate");
  if (!name) return c.json({ error: "Recipe name is required." }, 422);
  const code = String(b.code || `REC-${category.slice(0, 3).toUpperCase()}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`).trim().toUpperCase();
  const ingredientsJson = typeof b.ingredients_json === "string" ? b.ingredients_json : JSON.stringify(b.ingredients ?? []);
  const now = nowSql();

  await c.env.DB.prepare(
    `INSERT INTO recipes
      (id, code, name, category, base_yield_amount, base_yield_unit, ingredients_json, hydration_pct, sterilisation_method, sterilisation_temp_c, sterilisation_minutes, steps_markdown, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
      code=excluded.code, name=excluded.name, category=excluded.category,
      base_yield_amount=excluded.base_yield_amount, base_yield_unit=excluded.base_yield_unit,
      ingredients_json=excluded.ingredients_json, hydration_pct=excluded.hydration_pct,
      sterilisation_method=excluded.sterilisation_method, sterilisation_temp_c=excluded.sterilisation_temp_c,
      sterilisation_minutes=excluded.sterilisation_minutes, steps_markdown=excluded.steps_markdown,
      notes=excluded.notes, updated_at=excluded.updated_at`,
  )
    .bind(
      id,
      code,
      name,
      category,
      Number(b.base_yield_amount || 1),
      String(b.base_yield_unit || "kg"),
      ingredientsJson,
      b.hydration_pct != null && b.hydration_pct !== "" ? Number(b.hydration_pct) : null,
      String(b.sterilisation_method || "autoclave_15psi"),
      b.sterilisation_temp_c != null && b.sterilisation_temp_c !== "" ? Number(b.sterilisation_temp_c) : null,
      b.sterilisation_minutes != null && b.sterilisation_minutes !== "" ? Number(b.sterilisation_minutes) : null,
      String(b.steps_markdown || ""),
      String(b.notes || ""),
      now,
      now,
    )
    .run();

  return c.json({ ok: true, id, code });
});

app.delete(`${BASE}/api/recipes/:id`, async (c) => {
  await c.env.DB.prepare("DELETE FROM recipes WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

// ── 3. CULTURES CRUD ─────────────────────────────────────────────────────────
app.post(`${BASE}/api/cultures`, async (c) => {
  const b = (await c.req.json()) as Record<string, unknown>;
  const id = String(b.id || shortId("cul"));
  const strainId = String(b.strain_id || "");
  if (!strainId) return c.json({ error: "Strain is required." }, 422);
  const cultureType = String(b.culture_type || "agar_plate");
  const prefixMap: Record<string, string> = {
    master_slant: "SL",
    agar_plate: "AG",
    liquid_culture: "LC",
    spore_print: "SP",
    clone_tissue: "CL",
    water_storage: "WS",
  };
  const strainCode = await getStrainCode(c.env.DB, strainId);
  const lotCode = String(b.lot_code || "").trim() || (await generateLotCode(c.env.DB, "cultures", prefixMap[cultureType] || "CL", strainCode));
  const now = nowSql();

  await c.env.DB.prepare(
    `INSERT INTO cultures
      (id, lot_code, strain_id, recipe_id, parent_culture_id, culture_type, generation, volume_or_count, created_date, inoculated_from_label, status, storage_location, contamination_notes, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
      lot_code=excluded.lot_code, strain_id=excluded.strain_id, recipe_id=excluded.recipe_id,
      parent_culture_id=excluded.parent_culture_id, culture_type=excluded.culture_type,
      generation=excluded.generation, volume_or_count=excluded.volume_or_count,
      created_date=excluded.created_date, inoculated_from_label=excluded.inoculated_from_label,
      status=excluded.status, storage_location=excluded.storage_location,
      contamination_notes=excluded.contamination_notes, notes=excluded.notes, updated_at=excluded.updated_at`,
  )
    .bind(
      id,
      lotCode,
      strainId,
      b.recipe_id ? String(b.recipe_id) : null,
      b.parent_culture_id ? String(b.parent_culture_id) : null,
      cultureType,
      String(b.generation || "P1"),
      String(b.volume_or_count || ""),
      String(b.created_date || todayAu()),
      String(b.inoculated_from_label || ""),
      String(b.status || "incubating"),
      String(b.storage_location || "Lab Incubator"),
      String(b.contamination_notes || ""),
      String(b.notes || ""),
      now,
      now,
    )
    .run();

  return c.json({ ok: true, id, lot_code: lotCode });
});

app.delete(`${BASE}/api/cultures/:id`, async (c) => {
  await c.env.DB.prepare("DELETE FROM cultures WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

// ── 4. PRODUCTION BATCHES (GRAIN SPAWN + BULK SUBSTRATE + INCUBATION/FRUITING) ─
app.post(`${BASE}/api/batches`, async (c) => {
  const b = (await c.req.json()) as Record<string, unknown>;
  const id = String(b.id || shortId("bat"));
  const strainId = String(b.strain_id || "");
  if (!strainId) return c.json({ error: "Strain is required." }, 422);
  const batchType = String(b.batch_type || "bulk_substrate");
  const prefix = batchType === "grain_spawn" ? "GS" : batchType === "fruiting_log" ? "LOG" : "BLK";
  const strainCode = await getStrainCode(c.env.DB, strainId);
  const lotCode = String(b.lot_code || "").trim() || (await generateLotCode(c.env.DB, "production_batches", prefix, strainCode));

  const unitCount = Math.max(1, Number(b.unit_count || 1));
  const unitWeight = Number(b.unit_weight_kg || 2.5);
  const totalWet = b.total_wet_weight_kg != null && b.total_wet_weight_kg !== "" ? Number(b.total_wet_weight_kg) : Number((unitCount * unitWeight).toFixed(2));
  const dryWeight =
    b.dry_substrate_weight_kg != null && b.dry_substrate_weight_kg !== ""
      ? Number(b.dry_substrate_weight_kg)
      : batchType === "bulk_substrate"
        ? Number((totalWet * 0.4).toFixed(2))
        : null;
  const now = nowSql();

  await c.env.DB.prepare(
    `INSERT INTO production_batches
      (id, lot_code, batch_type, strain_id, recipe_id, parent_culture_id, parent_batch_id, unit_count, unit_weight_kg, total_wet_weight_kg, dry_substrate_weight_kg, spawn_rate_pct, vessel_type, sterilisation_method, sterilisation_minutes, sterilisation_date, inoculation_date, shake_date, full_colonisation_date, fruiting_start_date, retired_date, stage, location, contaminated_units, contamination_type, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
      lot_code=excluded.lot_code, batch_type=excluded.batch_type, strain_id=excluded.strain_id,
      recipe_id=excluded.recipe_id, parent_culture_id=excluded.parent_culture_id, parent_batch_id=excluded.parent_batch_id,
      unit_count=excluded.unit_count, unit_weight_kg=excluded.unit_weight_kg, total_wet_weight_kg=excluded.total_wet_weight_kg,
      dry_substrate_weight_kg=excluded.dry_substrate_weight_kg, spawn_rate_pct=excluded.spawn_rate_pct,
      vessel_type=excluded.vessel_type, sterilisation_method=excluded.sterilisation_method,
      sterilisation_minutes=excluded.sterilisation_minutes, sterilisation_date=excluded.sterilisation_date,
      inoculation_date=excluded.inoculation_date, shake_date=excluded.shake_date,
      full_colonisation_date=excluded.full_colonisation_date, fruiting_start_date=excluded.fruiting_start_date,
      retired_date=excluded.retired_date, stage=excluded.stage, location=excluded.location,
      contaminated_units=excluded.contaminated_units, contamination_type=excluded.contamination_type,
      notes=excluded.notes, updated_at=excluded.updated_at`,
  )
    .bind(
      id,
      lotCode,
      batchType,
      strainId,
      b.recipe_id ? String(b.recipe_id) : null,
      b.parent_culture_id ? String(b.parent_culture_id) : null,
      b.parent_batch_id ? String(b.parent_batch_id) : null,
      unitCount,
      unitWeight,
      totalWet,
      dryWeight,
      b.spawn_rate_pct != null && b.spawn_rate_pct !== "" ? Number(b.spawn_rate_pct) : null,
      String(b.vessel_type || ""),
      String(b.sterilisation_method || ""),
      b.sterilisation_minutes != null && b.sterilisation_minutes !== "" ? Number(b.sterilisation_minutes) : null,
      String(b.sterilisation_date || ""),
      String(b.inoculation_date || todayAu()),
      String(b.shake_date || ""),
      String(b.full_colonisation_date || ""),
      String(b.fruiting_start_date || ""),
      String(b.retired_date || ""),
      String(b.stage || "incubating"),
      String(b.location || "Incubation Room"),
      Number(b.contaminated_units || 0),
      String(b.contamination_type || ""),
      String(b.notes || ""),
      now,
      now,
    )
    .run();

  return c.json({ ok: true, id, lot_code: lotCode });
});

app.patch(`${BASE}/api/batches/:id/stage`, async (c) => {
  const id = c.req.param("id");
  const b = (await c.req.json()) as Record<string, unknown>;
  const existing = await c.env.DB.prepare("SELECT * FROM production_batches WHERE id = ?").bind(id).first<Record<string, unknown>>();
  if (!existing) return c.json({ error: "Batch not found." }, 404);

  const stage = String(b.stage || existing.stage);
  const today = todayAu();
  const shakeDate = b.shake_date !== undefined ? String(b.shake_date) : String(existing.shake_date || "");
  const fullColDate =
    b.full_colonisation_date !== undefined
      ? String(b.full_colonisation_date)
      : stage === "colonised" && !existing.full_colonisation_date
        ? today
        : String(existing.full_colonisation_date || "");
  const fruitDate =
    b.fruiting_start_date !== undefined
      ? String(b.fruiting_start_date)
      : stage === "fruiting" && !existing.fruiting_start_date
        ? today
        : String(existing.fruiting_start_date || "");
  const retiredDate =
    b.retired_date !== undefined
      ? String(b.retired_date)
      : (stage === "completed" || stage === "spent_compost") && !existing.retired_date
        ? today
        : String(existing.retired_date || "");
  const location = b.location !== undefined ? String(b.location) : stage === "fruiting" ? "Fruiting Room 1" : String(existing.location || "");
  const contamUnits = b.contaminated_units !== undefined ? Number(b.contaminated_units) : Number(existing.contaminated_units || 0);
  const contamType = b.contamination_type !== undefined ? String(b.contamination_type) : String(existing.contamination_type || "");
  const notes = b.append_note ? `${existing.notes ? `${existing.notes}\n` : ""}[${today}] ${String(b.append_note)}` : b.notes !== undefined ? String(b.notes) : String(existing.notes || "");

  await c.env.DB.prepare(
    `UPDATE production_batches SET stage=?, location=?, shake_date=?, full_colonisation_date=?, fruiting_start_date=?, retired_date=?, contaminated_units=?, contamination_type=?, notes=?, updated_at=? WHERE id=?`,
  )
    .bind(stage, location, shakeDate, fullColDate, fruitDate, retiredDate, contamUnits, contamType, notes, nowSql(), id)
    .run();

  return c.json({ ok: true });
});

app.delete(`${BASE}/api/batches/:id`, async (c) => {
  await c.env.DB.prepare("DELETE FROM production_batches WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

// ── 5. ENVIRONMENT / GROWING CONDITIONS ──────────────────────────────────────
app.post(`${BASE}/api/environment`, async (c) => {
  const b = (await c.req.json()) as Record<string, unknown>;
  const id = shortId("env");
  const room = String(b.room_name || "Fruiting Room 1").trim();
  await c.env.DB.prepare(
    `INSERT INTO environment_logs (id, logged_at, room_name, temp_c, humidity_pct, co2_ppm, fae_cycles_per_hr, light_hours, substrate_temp_c, batch_id, observations, action_taken, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      String(b.logged_at || `${todayAu()} ${new Date().toISOString().slice(11, 16)}`),
      room,
      b.temp_c != null && b.temp_c !== "" ? Number(b.temp_c) : null,
      b.humidity_pct != null && b.humidity_pct !== "" ? Number(b.humidity_pct) : null,
      b.co2_ppm != null && b.co2_ppm !== "" ? Number(b.co2_ppm) : null,
      b.fae_cycles_per_hr != null && b.fae_cycles_per_hr !== "" ? Number(b.fae_cycles_per_hr) : null,
      b.light_hours != null && b.light_hours !== "" ? Number(b.light_hours) : null,
      b.substrate_temp_c != null && b.substrate_temp_c !== "" ? Number(b.substrate_temp_c) : null,
      b.batch_id ? String(b.batch_id) : null,
      String(b.observations || ""),
      String(b.action_taken || ""),
      nowSql(),
    )
    .run();
  return c.json({ ok: true, id });
});

app.delete(`${BASE}/api/environment/:id`, async (c) => {
  await c.env.DB.prepare("DELETE FROM environment_logs WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

// ── 6. HARVESTS ──────────────────────────────────────────────────────────────
app.post(`${BASE}/api/harvests`, async (c) => {
  const b = (await c.req.json()) as Record<string, unknown>;
  const id = shortId("hrv");
  const strainId = String(b.strain_id || "");
  const weightKg = Number(b.weight_kg || 0);
  if (!strainId || weightKg <= 0) return c.json({ error: "Strain and positive weight (kg) are required." }, 422);

  await c.env.DB.prepare(
    `INSERT INTO harvests (id, harvest_date, batch_id, strain_id, flush_number, weight_kg, dry_weight_kg, grade, harvester, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      String(b.harvest_date || todayAu()),
      b.batch_id ? String(b.batch_id) : null,
      strainId,
      Math.max(1, Number(b.flush_number || 1)),
      weightKg,
      b.dry_weight_kg != null && b.dry_weight_kg !== "" ? Number(b.dry_weight_kg) : null,
      String(b.grade || "A_premium"),
      String(b.harvester || "Luke"),
      String(b.notes || ""),
      nowSql(),
    )
    .run();

  return c.json({ ok: true, id });
});

app.delete(`${BASE}/api/harvests/:id`, async (c) => {
  await c.env.DB.prepare("DELETE FROM harvests WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

// ── 7. PACKAGING & INVENTORY LOTS ────────────────────────────────────────────
app.post(`${BASE}/api/packages`, async (c) => {
  const b = (await c.req.json()) as Record<string, unknown>;
  const id = String(b.id || shortId("pkg"));
  const productName = String(b.product_name || "").trim();
  if (!productName) return c.json({ error: "Product name is required." }, 422);
  const strainCode = await getStrainCode(c.env.DB, b.strain_id ? String(b.strain_id) : null);
  const lotCode = String(b.lot_code || "").trim() || (await generateLotCode(c.env.DB, "inventory_packages", "PKG", strainCode));
  const unitsPacked = Math.max(1, Number(b.units_packed || 1));
  const unitsRemaining = b.units_remaining != null && b.units_remaining !== "" ? Math.max(0, Number(b.units_remaining)) : unitsPacked;
  const now = nowSql();

  await c.env.DB.prepare(
    `INSERT INTO inventory_packages
      (id, lot_code, harvest_id, strain_id, product_name, product_form, pack_size_g, units_packed, units_remaining, unit_price_aud, packed_date, best_before_date, storage_location, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
      product_name=excluded.product_name, product_form=excluded.product_form, pack_size_g=excluded.pack_size_g,
      units_packed=excluded.units_packed, units_remaining=excluded.units_remaining, unit_price_aud=excluded.unit_price_aud,
      packed_date=excluded.packed_date, best_before_date=excluded.best_before_date,
      storage_location=excluded.storage_location, notes=excluded.notes, updated_at=excluded.updated_at`,
  )
    .bind(
      id,
      lotCode,
      b.harvest_id ? String(b.harvest_id) : null,
      b.strain_id ? String(b.strain_id) : null,
      productName,
      String(b.product_form || "fresh_punnet"),
      b.pack_size_g != null && b.pack_size_g !== "" ? Number(b.pack_size_g) : null,
      unitsPacked,
      unitsRemaining,
      Number(b.unit_price_aud || 0),
      String(b.packed_date || todayAu()),
      String(b.best_before_date || ""),
      String(b.storage_location || "Cool Room 2C"),
      String(b.notes || ""),
      now,
      now,
    )
    .run();

  return c.json({ ok: true, id, lot_code: lotCode });
});

app.delete(`${BASE}/api/packages/:id`, async (c) => {
  await c.env.DB.prepare("DELETE FROM inventory_packages WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

// ── 8. SALES ORDERS (with automatic stock decrement when linked to package) ──
app.post(`${BASE}/api/sales`, async (c) => {
  const b = (await c.req.json()) as Record<string, unknown>;
  const id = shortId("sal");
  const itemDesc = String(b.item_description || "").trim();
  if (!itemDesc) return c.json({ error: "Item description is required." }, 422);
  const qty = Math.max(0.01, Number(b.quantity || 1));
  const unitPrice = Number(b.unit_price_aud || 0);
  const totalAud = b.total_aud != null && b.total_aud !== "" ? Number(b.total_aud) : Number((qty * unitPrice).toFixed(2));
  const packageId = b.package_id ? String(b.package_id) : null;

  await c.env.DB.prepare(
    `INSERT INTO sales_orders
      (id, sale_date, channel, customer_name, customer_contact, package_id, strain_id, item_description, quantity, unit, unit_price_aud, total_aud, payment_method, payment_status, invoice_ref, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      String(b.sale_date || todayAu()),
      String(b.channel || "farmers_market"),
      String(b.customer_name || "Walk-in Customer"),
      String(b.customer_contact || ""),
      packageId,
      b.strain_id ? String(b.strain_id) : null,
      itemDesc,
      qty,
      String(b.unit || "unit"),
      unitPrice,
      totalAud,
      String(b.payment_method || "card_square"),
      String(b.payment_status || "paid"),
      String(b.invoice_ref || ""),
      String(b.notes || ""),
      nowSql(),
    )
    .run();

  if (packageId) {
    await c.env.DB.prepare("UPDATE inventory_packages SET units_remaining = MAX(0, units_remaining - ?), updated_at = ? WHERE id = ?")
      .bind(Math.round(qty), nowSql(), packageId)
      .run();
  }

  return c.json({ ok: true, id });
});

app.patch(`${BASE}/api/sales/:id/status`, async (c) => {
  const b = (await c.req.json()) as { payment_status?: string };
  await c.env.DB.prepare("UPDATE sales_orders SET payment_status = ? WHERE id = ?")
    .bind(String(b.payment_status || "paid"), c.req.param("id"))
    .run();
  return c.json({ ok: true });
});

app.delete(`${BASE}/api/sales/:id`, async (c) => {
  await c.env.DB.prepare("DELETE FROM sales_orders WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

// ── 9. AI QUICK-LOG PARSE & ATOMIC COMMIT ────────────────────────────────────
app.post(`${BASE}/api/ai/parse`, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    text?: string;
    images?: ImageAttachment[];
  };
  const rawInput = String(body.text || "").trim();
  const images = Array.isArray(body.images) ? body.images : [];
  if (!rawInput && images.length === 0) {
    return c.json({ error: "Type, speak, or attach a photo of your farm activity first." }, 400);
  }

  const [ctx, activeModel] = await Promise.all([
    loadFarmContext(c.env.DB),
    resolveMushroomGeminiModel(c.env),
  ]);
  const result = await parseFarmNoteWithGemini(c.env.GEMINI_API_KEY, activeModel, rawInput, ctx, images);
  return c.json(result);
});

app.post(`${BASE}/api/ai/commit`, async (c) => {
  const body = (await c.req.json()) as {
    raw_input?: string;
    ai_summary?: string;
    model_used?: string;
    actions?: ProposedAction[];
  };
  const actions = Array.isArray(body.actions) ? body.actions : [];
  if (actions.length === 0) return c.json({ error: "No actions selected to commit." }, 400);

  const db = c.env.DB;
  const created: Array<{ action: string; id: string; label: string }> = [];
  const today = todayAu();
  const now = nowSql();

  const cleanStr = (v: unknown): string | null => {
    if (v == null) return null;
    const s = String(v).trim();
    if (!s || /^(null|none|n\/a|na|unknown|undefined|-)$/i.test(s)) return null;
    return s;
  };
  const numOrNull = (v: unknown): number | null => {
    if (v == null || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const pickEnum = <T extends string>(val: unknown, allowed: readonly T[], fallback: T): T => {
    const s = String(val || "").trim() as T;
    return allowed.includes(s) ? s : fallback;
  };

  // Verified D1 Foreign Key resolvers (accept exact id, code/lot_code, or name; safely null if missing)
  const resolveStrainId = async (candidate: unknown, required: boolean): Promise<string | null> => {
    const s = cleanStr(candidate);
    if (s) {
      const normalized = s.toUpperCase() === "PO" ? "PO-PNK" : s;
      const row = await db
        .prepare("SELECT id FROM species_strains WHERE id = ? OR lower(code) = lower(?) OR lower(common_name) = lower(?) LIMIT 1")
        .bind(normalized, normalized, normalized)
        .first<{ id: string }>();
      if (row) return row.id;
      const likeRow = await db
        .prepare("SELECT id FROM species_strains WHERE active = 1 AND lower(common_name) LIKE lower(?) LIMIT 1")
        .bind(`%${normalized}%`)
        .first<{ id: string }>();
      if (likeRow) return likeRow.id;
    }
    if (!required) return null;
    const first = await db.prepare("SELECT id FROM species_strains WHERE active = 1 ORDER BY created_at ASC LIMIT 1").first<{ id: string }>();
    return first?.id ?? null;
  };

  const resolveRecipeId = async (candidate: unknown): Promise<string | null> => {
    const s = cleanStr(candidate);
    if (!s) return null;
    const row = await db
      .prepare("SELECT id FROM recipes WHERE id = ? OR lower(code) = lower(?) OR lower(name) = lower(?) LIMIT 1")
      .bind(s, s, s)
      .first<{ id: string }>();
    if (row) return row.id;
    const likeRow = await db
      .prepare("SELECT id FROM recipes WHERE lower(name) LIKE lower(?) ORDER BY created_at DESC LIMIT 1")
      .bind(`%${s}%`)
      .first<{ id: string }>();
    return likeRow?.id ?? null;
  };

  const resolveCultureId = async (candidate: unknown): Promise<string | null> => {
    const s = cleanStr(candidate);
    if (!s) return null;
    const row = await db
      .prepare("SELECT id FROM cultures WHERE id = ? OR lower(lot_code) = lower(?) LIMIT 1")
      .bind(s, s)
      .first<{ id: string }>();
    return row?.id ?? null;
  };

  const resolveBatchId = async (candidate: unknown): Promise<string | null> => {
    const s = cleanStr(candidate);
    if (!s) return null;
    const row = await db
      .prepare("SELECT id FROM production_batches WHERE id = ? OR lower(lot_code) = lower(?) LIMIT 1")
      .bind(s, s)
      .first<{ id: string }>();
    return row?.id ?? null;
  };

  const resolvePackageId = async (candidate: unknown): Promise<string | null> => {
    const s = cleanStr(candidate);
    if (!s) return null;
    const row = await db
      .prepare("SELECT id FROM inventory_packages WHERE id = ? OR lower(lot_code) = lower(?) LIMIT 1")
      .bind(s, s)
      .first<{ id: string }>();
    return row?.id ?? null;
  };

  // Execute in dependency order so newly created strains & recipes link cleanly to cultures/batches in the SAME commit!
  const ACTION_ORDER: Record<string, number> = {
    create_strain: 1,
    create_recipe: 2,
    create_culture: 3,
    create_batch: 4,
    update_batch: 5,
    log_environment: 6,
    log_harvest: 7,
    create_package: 8,
    log_sale: 9,
  };
  const orderedActions = [...actions].sort((a, b) => (ACTION_ORDER[a.action] ?? 99) - (ACTION_ORDER[b.action] ?? 99));

  for (const act of orderedActions) {
    const d = act.data || {};
    if (act.action === "create_strain") {
      const code = String(d.code || "").trim().toUpperCase();
      const commonName = String(d.common_name || code || "New Strain").trim();
      const safeCode = code || commonName.replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 6) || shortId("STR").toUpperCase();
      const id = `str-${safeCode.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
      await db
        .prepare(
          `INSERT INTO species_strains
            (id, code, common_name, scientific_name, strain_name, source_vendor, acquired_date, incubation_temp_c, fruiting_temp_c, fruiting_rh_pct, fruiting_co2_ppm, colonisation_days, preferred_substrate, notes, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
           ON CONFLICT(code) DO UPDATE SET
            common_name=excluded.common_name, scientific_name=COALESCE(NULLIF(excluded.scientific_name,''), species_strains.scientific_name),
            strain_name=COALESCE(NULLIF(excluded.strain_name,''), species_strains.strain_name),
            notes=COALESCE(NULLIF(excluded.notes,''), species_strains.notes), active=1, updated_at=excluded.updated_at`,
        )
        .bind(
          id,
          safeCode,
          commonName,
          String(d.scientific_name || ""),
          String(d.strain_name || ""),
          String(d.source_vendor || "Field to Forest Master"),
          String(d.acquired_date || today),
          numOrNull(d.incubation_temp_c),
          numOrNull(d.fruiting_temp_c),
          numOrNull(d.fruiting_rh_pct),
          numOrNull(d.fruiting_co2_ppm),
          numOrNull(d.colonisation_days),
          String(d.preferred_substrate || ""),
          String(d.notes || ""),
          now,
          now,
        )
        .run();
      created.push({ action: act.action, id, label: `${safeCode} (${commonName})` });
    } else if (act.action === "create_culture") {
      const id = shortId("cul");
      const strainId = await resolveStrainId(d.strain_id, true);
      if (!strainId) return c.json({ error: "Please create at least one species/strain before logging cultures." }, 422);
      const recipeId = await resolveRecipeId(d.recipe_id);
      const parentCultureId = await resolveCultureId(d.parent_culture_id);
      const cType = pickEnum(
        d.culture_type,
        ["master_slant", "agar_plate", "liquid_culture", "spore_print", "clone_tissue", "water_storage"] as const,
        "agar_plate",
      );
      const cStatus = pickEnum(
        d.status,
        ["incubating", "colonised", "active_use", "cold_storage", "contaminated", "depleted", "archived"] as const,
        "incubating",
      );
      const strainCode = await getStrainCode(db, strainId);
      const cPrefixMap: Record<string, string> = {
        master_slant: "SL",
        agar_plate: "AG",
        liquid_culture: "LC",
        spore_print: "SP",
        clone_tissue: "CL",
        water_storage: "WS",
      };
      const lotCode = await generateLotCode(db, "cultures", cPrefixMap[cType] || "AG", strainCode);
      await db
        .prepare(
          `INSERT INTO cultures (id, lot_code, strain_id, recipe_id, parent_culture_id, culture_type, generation, volume_or_count, created_date, status, storage_location, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          lotCode,
          strainId,
          recipeId,
          parentCultureId,
          cType,
          String(d.generation || "P1"),
          String(d.volume_or_count || ""),
          String(d.created_date || today),
          cStatus,
          String(d.storage_location || "Lab Incubator"),
          String(d.notes || ""),
          now,
          now,
        )
        .run();
      created.push({ action: act.action, id, label: `${lotCode} (${act.label})` });
    } else if (act.action === "create_recipe") {
      const id = shortId("rec");
      const cat = pickEnum(d.category, ["agar", "liquid_culture", "grain_spawn", "bulk_substrate", "extract", "cleaning"] as const, "bulk_substrate");
      const code = `REC-${cat.slice(0, 3).toUpperCase()}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
      await db
        .prepare(
          `INSERT INTO recipes (id, code, name, category, base_yield_amount, base_yield_unit, ingredients_json, hydration_pct, sterilisation_method, sterilisation_temp_c, sterilisation_minutes, steps_markdown, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          code,
          String(d.name || "Untitled Recipe"),
          cat,
          numOrNull(d.base_yield_amount) ?? 1,
          String(d.base_yield_unit || "kg"),
          JSON.stringify(d.ingredients ?? []),
          numOrNull(d.hydration_pct),
          String(d.sterilisation_method || "autoclave_15psi"),
          numOrNull(d.sterilisation_temp_c),
          numOrNull(d.sterilisation_minutes),
          String(d.steps_markdown || ""),
          String(d.notes || ""),
          now,
          now,
        )
        .run();
      created.push({ action: act.action, id, label: `${code} (${String(d.name || "")})` });
    } else if (act.action === "create_batch") {
      const id = shortId("bat");
      const strainId = await resolveStrainId(d.strain_id, true);
      if (!strainId) return c.json({ error: "Please create at least one species/strain before logging batches." }, 422);
      const recipeId = await resolveRecipeId(d.recipe_id);
      const parentCultureId = await resolveCultureId(d.parent_culture_id);
      const parentBatchId = await resolveBatchId(d.parent_batch_id);
      const batchType = pickEnum(d.batch_type, ["grain_spawn", "bulk_substrate", "fruiting_log"] as const, "bulk_substrate");
      const stage = pickEnum(
        d.stage,
        ["prep", "sterilising", "inoculated", "incubating", "colonised", "fruiting", "resting", "completed", "contaminated", "spent_compost"] as const,
        "incubating",
      );
      const strainCode = await getStrainCode(db, strainId);
      const lotCode = await generateLotCode(db, "production_batches", batchType === "grain_spawn" ? "GS" : "BLK", strainCode);
      const unitCount = Math.max(1, Math.round(numOrNull(d.unit_count) ?? 1));
      const unitWeight = numOrNull(d.unit_weight_kg) ?? 2.5;
      const totalWet = Number((unitCount * unitWeight).toFixed(2));
      const dryKg = numOrNull(d.dry_substrate_weight_kg) ?? (batchType === "bulk_substrate" ? Number((totalWet * 0.4).toFixed(2)) : null);
      await db
        .prepare(
          `INSERT INTO production_batches (id, lot_code, batch_type, strain_id, recipe_id, parent_culture_id, parent_batch_id, unit_count, unit_weight_kg, total_wet_weight_kg, dry_substrate_weight_kg, spawn_rate_pct, vessel_type, sterilisation_method, sterilisation_minutes, inoculation_date, stage, location, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          lotCode,
          batchType,
          strainId,
          recipeId,
          parentCultureId,
          parentBatchId,
          unitCount,
          unitWeight,
          totalWet,
          dryKg,
          numOrNull(d.spawn_rate_pct),
          String(d.vessel_type || ""),
          String(d.sterilisation_method || ""),
          numOrNull(d.sterilisation_minutes),
          String(d.inoculation_date || today),
          stage,
          String(d.location || "Incubation Room"),
          String(d.notes || ""),
          now,
          now,
        )
        .run();
      created.push({ action: act.action, id, label: `${lotCode} (${unitCount}×${unitWeight}kg)` });
    } else if (act.action === "update_batch") {
      const targetBatchId = (await resolveBatchId(d.batch_id)) ?? (await resolveBatchId(d.lot_code));
      if (targetBatchId) {
        const existing = await db.prepare("SELECT * FROM production_batches WHERE id = ?").bind(targetBatchId).first<Record<string, unknown>>();
        if (existing) {
          const nextStage = d.stage
            ? pickEnum(
                d.stage,
                ["prep", "sterilising", "inoculated", "incubating", "colonised", "fruiting", "resting", "completed", "contaminated", "spent_compost"] as const,
                String(existing.stage) as "incubating",
              )
            : String(existing.stage);
          const nextContam = numOrNull(d.contaminated_units) ?? Number(existing.contaminated_units || 0);
          const nextNotes = d.notes ? `${existing.notes ? `${existing.notes}\n` : ""}[${today}] ${String(d.notes)}` : String(existing.notes || "");
          await db
            .prepare(
              `UPDATE production_batches SET stage=?, location=?, shake_date=?, full_colonisation_date=?, fruiting_start_date=?, contaminated_units=?, contamination_type=?, notes=?, updated_at=? WHERE id=?`,
            )
            .bind(
              nextStage,
              cleanStr(d.location) ?? String(existing.location || ""),
              cleanStr(d.shake_date) ?? String(existing.shake_date || ""),
              cleanStr(d.full_colonisation_date) ?? String(existing.full_colonisation_date || ""),
              cleanStr(d.fruiting_start_date) ?? String(existing.fruiting_start_date || ""),
              nextContam,
              cleanStr(d.contamination_type) ?? String(existing.contamination_type || ""),
              nextNotes,
              now,
              targetBatchId,
            )
            .run();
          created.push({ action: act.action, id: targetBatchId, label: `Updated ${String(existing.lot_code)}` });
        }
      }
    } else if (act.action === "log_environment") {
      const id = shortId("env");
      const batchId = await resolveBatchId(d.batch_id);
      await db
        .prepare(
          `INSERT INTO environment_logs (id, logged_at, room_name, temp_c, humidity_pct, co2_ppm, fae_cycles_per_hr, light_hours, substrate_temp_c, batch_id, observations, action_taken, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          String(d.logged_at || `${today} ${new Date().toISOString().slice(11, 16)}`),
          String(d.room_name || "Fruiting Room 1"),
          numOrNull(d.temp_c),
          numOrNull(d.humidity_pct),
          numOrNull(d.co2_ppm),
          numOrNull(d.fae_cycles_per_hr),
          numOrNull(d.light_hours),
          numOrNull(d.substrate_temp_c),
          batchId,
          String(d.observations || ""),
          String(d.action_taken || ""),
          now,
        )
        .run();
      created.push({ action: act.action, id, label: act.label });
    } else if (act.action === "log_harvest") {
      const id = shortId("hrv");
      const strainId = await resolveStrainId(d.strain_id, true);
      if (!strainId) return c.json({ error: "Please create at least one species/strain before logging harvests." }, 422);
      const batchId = await resolveBatchId(d.batch_id);
      const grade = pickEnum(d.grade, ["A_premium", "B_seconds", "drying_extract", "cull"] as const, "A_premium");
      await db
        .prepare(
          `INSERT INTO harvests (id, harvest_date, batch_id, strain_id, flush_number, weight_kg, dry_weight_kg, grade, harvester, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          String(d.harvest_date || today),
          batchId,
          strainId,
          Math.max(1, Math.round(numOrNull(d.flush_number) ?? 1)),
          Math.max(0.01, numOrNull(d.weight_kg) ?? 0.1),
          numOrNull(d.dry_weight_kg),
          grade,
          String(d.harvester || "Luke"),
          String(d.notes || ""),
          now,
        )
        .run();
      created.push({ action: act.action, id, label: act.label });
    } else if (act.action === "create_package") {
      const id = shortId("pkg");
      const strainId = await resolveStrainId(d.strain_id, false);
      const strainCode = await getStrainCode(db, strainId);
      const lotCode = await generateLotCode(db, "inventory_packages", "PKG", strainCode);
      const units = Math.max(1, Math.round(numOrNull(d.units_packed) ?? 1));
      const form = pickEnum(
        d.product_form,
        ["fresh_punnet", "fresh_bulk", "dried", "powder", "extract_tincture", "grow_kit", "spawn_bag"] as const,
        "fresh_punnet",
      );
      await db
        .prepare(
          `INSERT INTO inventory_packages (id, lot_code, strain_id, product_name, product_form, pack_size_g, units_packed, units_remaining, unit_price_aud, packed_date, best_before_date, storage_location, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          lotCode,
          strainId,
          String(d.product_name || "Fresh Mushroom Pack"),
          form,
          numOrNull(d.pack_size_g),
          units,
          units,
          numOrNull(d.unit_price_aud) ?? 0,
          String(d.packed_date || today),
          String(d.best_before_date || ""),
          String(d.storage_location || "Cool Room 2C"),
          String(d.notes || ""),
          now,
          now,
        )
        .run();
      created.push({ action: act.action, id, label: `${lotCode} (${act.label})` });
    } else if (act.action === "log_sale") {
      const id = shortId("sal");
      const qty = Math.max(0.01, numOrNull(d.quantity) ?? 1);
      const unitPrice = numOrNull(d.unit_price_aud) ?? 0;
      const total = numOrNull(d.total_aud) ?? Number((qty * unitPrice).toFixed(2));
      const packageId = await resolvePackageId(d.package_id);
      const strainId = await resolveStrainId(d.strain_id, false);
      const channel = pickEnum(d.channel, ["farmers_market", "wholesale_chef", "online_shop", "farm_gate", "csa_box"] as const, "farmers_market");
      const payMethod = pickEnum(d.payment_method, ["card_square", "stripe", "cash", "bank_transfer", "invoice"] as const, "card_square");
      const payStatus = pickEnum(d.payment_status, ["paid", "invoiced", "pending"] as const, "paid");
      await db
        .prepare(
          `INSERT INTO sales_orders (id, sale_date, channel, customer_name, package_id, strain_id, item_description, quantity, unit, unit_price_aud, total_aud, payment_method, payment_status, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          String(d.sale_date || today),
          channel,
          String(d.customer_name || "Customer"),
          packageId,
          strainId,
          String(d.item_description || "Fresh Mushrooms"),
          qty,
          String(d.unit || "unit"),
          unitPrice,
          total,
          payMethod,
          payStatus,
          String(d.notes || ""),
          now,
        )
        .run();
      if (packageId) {
        await db
          .prepare("UPDATE inventory_packages SET units_remaining = MAX(0, units_remaining - ?), updated_at = ? WHERE id = ?")
          .bind(Math.round(qty), now, packageId)
          .run();
      }
      created.push({ action: act.action, id, label: act.label });
    }
  }

  // Save audit entry in farm_events_inbox
  await db
    .prepare(
      `INSERT INTO farm_events_inbox (id, created_at, raw_input, ai_summary, parsed_actions_json, committed_count, model_used, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'committed')`,
    )
    .bind(
      shortId("evt"),
      now,
      String(body.raw_input || ""),
      String(body.ai_summary || `Committed ${created.length} records`),
      JSON.stringify(actions),
      created.length,
      String(body.model_used || ""),
    )
    .run();

  return c.json({ ok: true, committed: created.length, created });
});

// ── 10. CSV & FULL JSON AUDIT EXPORTS ────────────────────────────────────────
const EXPORTABLE_TABLES = new Set([
  "species_strains",
  "recipes",
  "cultures",
  "production_batches",
  "environment_logs",
  "harvests",
  "inventory_packages",
  "sales_orders",
]);

app.get(`${BASE}/api/export/csv/:table`, async (c) => {
  const table = c.req.param("table");
  if (!EXPORTABLE_TABLES.has(table)) return c.json({ error: "Invalid export table." }, 400);
  const res = await c.env.DB.prepare(`SELECT * FROM ${table} ORDER BY created_at DESC LIMIT 2000`).all<Record<string, unknown>>();
  const rows = res.results;
  if (rows.length === 0) {
    return new Response("No records yet\n", {
      status: 200,
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${table}-${todayAu()}.csv"` },
    });
  }
  const cols = Object.keys(rows[0]);
  const csv = [cols.join(","), ...rows.map((r) => cols.map((col) => csvEscape(r[col])).join(","))].join("\n");
  return new Response(csv, {
    status: 200,
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="ftf-${table}-${todayAu()}.csv"` },
  });
});

app.get(`${BASE}/api/export/json`, async (c) => {
  const db = c.env.DB;
  const payload: Record<string, unknown> = { exported_at: new Date().toISOString(), farm: "Field to Forest Farm" };
  for (const table of EXPORTABLE_TABLES) {
    const res = await db.prepare(`SELECT * FROM ${table}`).all();
    payload[table] = res.results;
  }
  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="ftf-mushroom-farm-backup-${todayAu()}.json"`,
    },
  });
});

// ── STATIC SPA SERVING AT /mushrooms/app* ────────────────────────────────────
app.get("/", (c) => c.redirect(`${BASE}/`, 302));

app.all("*", async (c) => {
  const url = new URL(c.req.url);
  let assetPath = url.pathname;
  if (assetPath === BASE || assetPath === `${BASE}/`) {
    assetPath = "/";
  } else if (assetPath.startsWith(`${BASE}/`)) {
    assetPath = assetPath.slice(BASE.length) || "/";
  }

  const assetUrl = new URL(assetPath + url.search, url.origin);
  let res = await c.env.ASSETS.fetch(new Request(assetUrl.toString(), c.req.raw));

  // SPA fallback to root index.html (must use "/" — Cloudflare Assets 307-redirects "/index.html" to "/")
  if (res.status === 404 && !assetPath.includes(".")) {
    const rootUrl = new URL("/", url.origin);
    res = await c.env.ASSETS.fetch(new Request(rootUrl.toString(), c.req.raw));
  }

  return res;
});

export default app;
