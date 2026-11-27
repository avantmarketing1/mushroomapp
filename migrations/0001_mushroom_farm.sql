-- Field to Forest Farm — Mushroom Operations Management System
-- Dedicated Cloudflare D1 SQL Schema (Seed-to-Sale / Agar-to-Customer Traceability)

PRAGMA foreign_keys = ON;

-- 1. Species & Master Strains
CREATE TABLE IF NOT EXISTS species_strains (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  common_name TEXT NOT NULL,
  scientific_name TEXT NOT NULL DEFAULT '',
  strain_name TEXT NOT NULL DEFAULT '',
  source_vendor TEXT NOT NULL DEFAULT '',
  acquired_date TEXT NOT NULL DEFAULT '',
  incubation_temp_c REAL,
  fruiting_temp_c REAL,
  fruiting_rh_pct REAL,
  fruiting_co2_ppm INTEGER,
  colonisation_days INTEGER,
  preferred_substrate TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Structured Recipes (Agar, Liquid Culture, Grain Spawn, Bulk Substrate, Extracts)
CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('agar', 'liquid_culture', 'grain_spawn', 'bulk_substrate', 'extract', 'cleaning')),
  base_yield_amount REAL NOT NULL DEFAULT 1,
  base_yield_unit TEXT NOT NULL DEFAULT 'kg',
  ingredients_json TEXT NOT NULL DEFAULT '[]',
  hydration_pct REAL,
  sterilisation_method TEXT NOT NULL DEFAULT 'autoclave_15psi',
  sterilisation_temp_c REAL,
  sterilisation_minutes INTEGER,
  steps_markdown TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 3. Lab Cultures (Master Slants, Agar Plates, Liquid Culture Jars, Spore Prints, Tissue Clones)
CREATE TABLE IF NOT EXISTS cultures (
  id TEXT PRIMARY KEY,
  lot_code TEXT NOT NULL UNIQUE,
  strain_id TEXT NOT NULL REFERENCES species_strains(id) ON DELETE RESTRICT,
  recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
  parent_culture_id TEXT REFERENCES cultures(id) ON DELETE SET NULL,
  culture_type TEXT NOT NULL CHECK (culture_type IN ('master_slant', 'agar_plate', 'liquid_culture', 'spore_print', 'clone_tissue')),
  generation TEXT NOT NULL DEFAULT 'P1',
  volume_or_count TEXT NOT NULL DEFAULT '',
  created_date TEXT NOT NULL,
  inoculated_from_label TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'incubating' CHECK (status IN ('incubating', 'colonised', 'active_use', 'cold_storage', 'contaminated', 'depleted', 'archived')),
  storage_location TEXT NOT NULL DEFAULT 'Lab Incubator',
  contamination_notes TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. Production Batches (Grain Spawn, Bulk Substrate, Fruiting Logs — Full Parent Lineage)
CREATE TABLE IF NOT EXISTS production_batches (
  id TEXT PRIMARY KEY,
  lot_code TEXT NOT NULL UNIQUE,
  batch_type TEXT NOT NULL CHECK (batch_type IN ('grain_spawn', 'bulk_substrate', 'fruiting_log')),
  strain_id TEXT NOT NULL REFERENCES species_strains(id) ON DELETE RESTRICT,
  recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
  parent_culture_id TEXT REFERENCES cultures(id) ON DELETE SET NULL,
  parent_batch_id TEXT REFERENCES production_batches(id) ON DELETE SET NULL,
  unit_count INTEGER NOT NULL DEFAULT 1,
  unit_weight_kg REAL NOT NULL DEFAULT 2.5,
  total_wet_weight_kg REAL NOT NULL DEFAULT 2.5,
  dry_substrate_weight_kg REAL,
  spawn_rate_pct REAL,
  vessel_type TEXT NOT NULL DEFAULT '',
  sterilisation_method TEXT NOT NULL DEFAULT '',
  sterilisation_minutes INTEGER,
  sterilisation_date TEXT NOT NULL DEFAULT '',
  inoculation_date TEXT NOT NULL DEFAULT '',
  shake_date TEXT NOT NULL DEFAULT '',
  full_colonisation_date TEXT NOT NULL DEFAULT '',
  fruiting_start_date TEXT NOT NULL DEFAULT '',
  retired_date TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'inoculated' CHECK (stage IN ('prep', 'sterilising', 'inoculated', 'incubating', 'colonised', 'fruiting', 'resting', 'completed', 'contaminated', 'spent_compost')),
  location TEXT NOT NULL DEFAULT 'Incubation Room',
  contaminated_units INTEGER NOT NULL DEFAULT 0,
  contamination_type TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. Growing Conditions & Room Environment Logs
CREATE TABLE IF NOT EXISTS environment_logs (
  id TEXT PRIMARY KEY,
  logged_at TEXT NOT NULL,
  room_name TEXT NOT NULL,
  temp_c REAL,
  humidity_pct REAL,
  co2_ppm INTEGER,
  fae_cycles_per_hr REAL,
  light_hours REAL,
  substrate_temp_c REAL,
  batch_id TEXT REFERENCES production_batches(id) ON DELETE SET NULL,
  observations TEXT NOT NULL DEFAULT '',
  action_taken TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 6. Harvests (Flush-by-Flush Yield & Biological Efficiency Tracking)
CREATE TABLE IF NOT EXISTS harvests (
  id TEXT PRIMARY KEY,
  harvest_date TEXT NOT NULL,
  batch_id TEXT REFERENCES production_batches(id) ON DELETE SET NULL,
  strain_id TEXT NOT NULL REFERENCES species_strains(id) ON DELETE RESTRICT,
  flush_number INTEGER NOT NULL DEFAULT 1,
  weight_kg REAL NOT NULL,
  dry_weight_kg REAL,
  grade TEXT NOT NULL DEFAULT 'A_premium' CHECK (grade IN ('A_premium', 'B_seconds', 'drying_extract', 'cull')),
  harvester TEXT NOT NULL DEFAULT 'Luke',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 7. Packaging, Value-Add & Traceable Inventory Lots
CREATE TABLE IF NOT EXISTS inventory_packages (
  id TEXT PRIMARY KEY,
  lot_code TEXT NOT NULL UNIQUE,
  harvest_id TEXT REFERENCES harvests(id) ON DELETE SET NULL,
  strain_id TEXT REFERENCES species_strains(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  product_form TEXT NOT NULL DEFAULT 'fresh_punnet' CHECK (product_form IN ('fresh_punnet', 'fresh_bulk', 'dried', 'powder', 'extract_tincture', 'grow_kit', 'spawn_bag')),
  pack_size_g REAL,
  units_packed INTEGER NOT NULL DEFAULT 1,
  units_remaining INTEGER NOT NULL DEFAULT 1,
  unit_price_aud REAL NOT NULL DEFAULT 0,
  packed_date TEXT NOT NULL,
  best_before_date TEXT NOT NULL DEFAULT '',
  storage_location TEXT NOT NULL DEFAULT 'Cool Room 2C',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 8. Sales Orders (Markets, Chefs, Farm Gate, Online Shop, CSA)
CREATE TABLE IF NOT EXISTS sales_orders (
  id TEXT PRIMARY KEY,
  sale_date TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'farmers_market' CHECK (channel IN ('farmers_market', 'wholesale_chef', 'online_shop', 'farm_gate', 'csa_box')),
  customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
  customer_contact TEXT NOT NULL DEFAULT '',
  package_id TEXT REFERENCES inventory_packages(id) ON DELETE SET NULL,
  strain_id TEXT REFERENCES species_strains(id) ON DELETE SET NULL,
  item_description TEXT NOT NULL,
  quantity REAL NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'unit',
  unit_price_aud REAL NOT NULL DEFAULT 0,
  total_aud REAL NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'card_square' CHECK (payment_method IN ('card_square', 'stripe', 'cash', 'bank_transfer', 'invoice')),
  payment_status TEXT NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid', 'invoiced', 'pending')),
  invoice_ref TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 9. AI Quick-Log Inbox & Audit Trail
CREATE TABLE IF NOT EXISTS farm_events_inbox (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  raw_input TEXT NOT NULL,
  ai_summary TEXT NOT NULL DEFAULT '',
  parsed_actions_json TEXT NOT NULL DEFAULT '[]',
  committed_count INTEGER NOT NULL DEFAULT 0,
  model_used TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'committed' CHECK (status IN ('draft', 'committed', 'discarded'))
);

-- Helpful Indexes
CREATE INDEX IF NOT EXISTS idx_cultures_strain ON cultures(strain_id);
CREATE INDEX IF NOT EXISTS idx_cultures_status ON cultures(status);
CREATE INDEX IF NOT EXISTS idx_batches_type_stage ON production_batches(batch_type, stage);
CREATE INDEX IF NOT EXISTS idx_batches_strain ON production_batches(strain_id);
CREATE INDEX IF NOT EXISTS idx_env_logged_at ON environment_logs(logged_at DESC);
CREATE INDEX IF NOT EXISTS idx_env_room ON environment_logs(room_name);
CREATE INDEX IF NOT EXISTS idx_harvests_date ON harvests(harvest_date DESC);
CREATE INDEX IF NOT EXISTS idx_harvests_batch ON harvests(batch_id);
CREATE INDEX IF NOT EXISTS idx_packages_remaining ON inventory_packages(units_remaining);
CREATE INDEX IF NOT EXISTS idx_sales_date ON sales_orders(sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_channel ON sales_orders(channel);

-- ============================================================================
-- SEED CORE FIELD TO FOREST FARM SPECIES & RECIPES (Idempotent)
-- ============================================================================

INSERT OR IGNORE INTO species_strains
  (id, code, common_name, scientific_name, strain_name, source_vendor, incubation_temp_c, fruiting_temp_c, fruiting_rh_pct, fruiting_co2_ppm, colonisation_days, preferred_substrate, notes)
VALUES
  ('str-lm01', 'LM-01', 'Lion''s Mane', 'Hericium erinaceus', 'FTF Vigorous Subtropical', 'Field to Forest Master', 22, 18, 90, 650, 16, 'Master''s Mix (50% Hardwood / 50% Soy Hulls) or Banana Leaf blend', 'High-density white spines; keep CO2 below 700 ppm for tight pom-poms.'),
  ('str-po01', 'PO-BLU', 'Blue Oyster', 'Pleurotus ostreatus', 'Northern Rivers Blue', 'Field to Forest Master', 23, 18, 88, 600, 12, 'Pasteurised Banana Leaf + Hardwood Sawdust or Straw', 'Vigorous coloniser; needs strong FAE to avoid leggy stems.'),
  ('str-po02', 'PO-PNK', 'Pink Oyster', 'Pleurotus djamor', 'Summer Flamingo', 'Field to Forest Master', 26, 24, 90, 650, 10, 'Banana Leaf / Sugarcane Mulch / Hardwood', 'Warm-season subtropical workhorse. Do not refrigerate cultures below 10C.'),
  ('str-po03', 'PO-KNG', 'King Oyster', 'Pleurotus eryngii', 'Thick Stem Eryngii', 'Field to Forest Master', 22, 16, 88, 900, 21, 'Supplemented Hardwood Sawdust (20% wheat bran / soy hull)', 'Top-fruit in cool room; slightly higher CO2 promotes thick meaty stems.'),
  ('str-shi01', 'SHI-3782', 'Shiitake', 'Lentinula edodes', '3782 Warm-Fruiting', 'Field to Forest Master', 22, 18, 85, 800, 55, '80% Hardwood Sawdust + 20% Wheat Bran / Oat Hulls', 'Popcorn + browning phase in bag (6-8 weeks) before cold-shock & unbagging.'),
  ('str-rei01', 'REI-GAN', 'Reishi', 'Ganoderma lucidum', 'Red Antler / Conk', 'Field to Forest Master', 25, 23, 90, 1200, 24, 'Hardwood Sawdust + 20% Soy Hull / Bran', 'High CO2 for antlers, fresh air for lacquered conks. Primary extract crop.'),
  ('str-cor01', 'COR-MIL', 'Cordyceps', 'Cordyceps militaris', 'Fruiting Fruiting-Body CM', 'Field to Forest Master', 21, 18, 85, 800, 45, 'Organic Brown Rice + Nutrient Broth', 'Low light during colonisation, 12h LED cycle for bright orange stromata.'),
  ('str-tt01', 'TT-01', 'Turkey Tail', 'Trametes versicolor', 'Big Scrub Native', 'Field to Forest Wild Clone', 23, 20, 88, 750, 21, 'Hardwood Sawdust + 10% Wheat Bran', 'Dual-extracted functional mushroom; spent blocks go straight to rainforest mulch.');

INSERT OR IGNORE INTO recipes
  (id, code, name, category, base_yield_amount, base_yield_unit, ingredients_json, hydration_pct, sterilisation_method, sterilisation_temp_c, sterilisation_minutes, steps_markdown, notes)
VALUES
  (
    'rec-mea', 'REC-AGAR-MEA', 'Malt Extract Agar (MEA + Yeast)', 'agar', 1000, 'mL',
    '[{"name":"Light Malt Extract (LME)","amount":20,"unit":"g","notes":"Un-hopped brewer LME"},{"name":"Agar Agar Powder","amount":20,"unit":"g","notes":"Food/lab grade"},{"name":"Nutritional Yeast","amount":2,"unit":"g","notes":"Optional vigour boost"},{"name":"Filtered Water","amount":1000,"unit":"mL","notes":"Warm to dissolve"}]',
    NULL, 'autoclave_15psi', 121, 30,
    '1. Whisk dry ingredients into warm water in a 1L borosilicate media bottle.\n2. Leave cap 1/4 turn loose and autoclave at 15 PSI (121C) for 30 minutes.\n3. Cool to 52-55C in front of laminar flow hood and pour ~20mL per 90mm petri dish (~45 plates).',
    'Standard everyday plate recipe for clean transfers and tissue cloning.'
  ),
  (
    'rec-lc', 'REC-LC-LME', 'Clear LME + Honey Liquid Culture', 'liquid_culture', 1000, 'mL',
    '[{"name":"Light Malt Extract","amount":2,"unit":"g","notes":"0.2% keeps broth crystal clear"},{"name":"Raw Local Honey","amount":20,"unit":"g","notes":"2% carbon source"},{"name":"Peptone (Soy/Bactopeptone)","amount":1,"unit":"g","notes":"0.1% nitrogen boost"},{"name":"Distilled / Filtered Water","amount":1000,"unit":"mL","notes":""}]',
    NULL, 'autoclave_15psi', 121, 25,
    '1. Dissolve honey, LME and peptone in warm water.\n2. Fill 1L jars to 600mL with magnetic stir bar and injection-port + 0.22um filter lid.\n3. Sterilise at 15 PSI for 25 minutes (do not overcook to avoid caramelisation).',
    'Clear broth makes spotting bacterial turbidity effortless. Spin 5 min daily.'
  ),
  (
    'rec-grain', 'REC-GS-MILLET', 'No-Soak Organic Millet Grain Spawn', 'grain_spawn', 10, 'kg',
    '[{"name":"Whole White/Red Millet (Dry)","amount":6.2,"unit":"kg","notes":"Rinse briefly to remove dust"},{"name":"Hot Water","amount":3.8,"unit":"L","notes":"~61% hydration by dry weight"},{"name":"Gypsum (Calcium Sulfate)","amount":100,"unit":"g","notes":"Prevents clumping, buffers pH"}]',
    45, 'autoclave_15psi', 121, 150,
    '1. Combine rinsed millet, gypsum and hot water directly in unicorn spawn bags (or simmer 15 min & steam dry).\n2. Fold gussets cleanly and pressure sterilise at 15 PSI for 2.5 hours.\n3. Cool overnight in clean lab; shake while warm to evenly distribute moisture before inoculating.',
    'Yields ~5 x 2kg grain spawn bags (~10kg hydrated spawn). Huge number of inoculation points.'
  ),
  (
    'rec-mm', 'REC-SUB-MM', 'Master''s Mix (50/50 Hardwood + Soy Hulls)', 'bulk_substrate', 25, 'kg',
    '[{"name":"Hardwood Sawdust / Fuel Pellets (Dry)","amount":5.0,"unit":"kg","notes":"Eucalyptus/Oak untreated"},{"name":"Soybean Hull Pellets (Dry)","amount":5.0,"unit":"kg","notes":"High nitrogen supplement"},{"name":"Water","amount":15.0,"unit":"L","notes":"60% target field capacity"}]',
    60, 'autoclave_15psi', 121, 150,
    '1. Mix 5kg hardwood pellets + 5kg soy hull pellets (10kg dry total) with 15L water (60% moisture).\n2. Bag into 10 x 2.5kg Unicorn 14A/3T filter bags and impulse-seal.\n3. Sterilise at 15 PSI for 2.5h (or atmospheric steam 14-18h at 98C+).\n4. Cool below 26C, inoculate at 8-10% grain spawn rate in front of flow hood.',
    'Go-to high-yield substrate for Lion''s Mane, Blue/King Oyster, and Reishi. 10kg dry -> 25kg wet (10 blocks).'
  ),
  (
    'rec-banana', 'REC-SUB-BANANA', 'Northern Rivers Banana Leaf + Hardwood Oyster Blend', 'bulk_substrate', 25, 'kg',
    '[{"name":"Chopped Dried Banana Leaves","amount":6.0,"unit":"kg","notes":"Shredded 2-5cm farm byproduct"},{"name":"Hardwood Sawdust (Dry)","amount":3.0,"unit":"kg","notes":"Adds structural density"},{"name":"Wheat Bran or Soy Hulls","amount":1.0,"unit":"kg","notes":"10% gentle supplement"},{"name":"Water + Hydrated Lime (optional cold bath)","amount":15.0,"unit":"L","notes":"60% moisture; pH 12.5 if cold-lime pasteurising"}]',
    60, 'atmospheric_steam', 95, 360,
    '1. Shred dried banana leaves and blend evenly with hardwood sawdust & bran.\n2. Hydrate to 60% field capacity (few drops on hard squeeze).\n3. Pasteurise via steam barrel (6h at 85-95C) or cold hydrated-lime bath (12-16h at pH 12.5, drain 2h) if omitting bran.\n4. Spawn at 10-15% vigorous Oyster grain spawn.',
    'Signature Field to Forest closed-loop farm byproduct substrate.'
  ),
  (
    'rec-shiitake', 'REC-SUB-SHII', 'Shiitake Hardwood + 20% Bran Blocks', 'bulk_substrate', 25, 'kg',
    '[{"name":"Hardwood Sawdust (Dry)","amount":8.0,"unit":"kg","notes":"80% dry base"},{"name":"Wheat Bran (Dry)","amount":2.0,"unit":"kg","notes":"20% dry supplement"},{"name":"Gypsum","amount":150,"unit":"g","notes":"1.5% dry weight"},{"name":"Water","amount":15.0,"unit":"L","notes":"60% hydration"}]',
    60, 'autoclave_15psi', 121, 150,
    '1. Mix dry sawdust, wheat bran, and gypsum thoroughly before adding water.\n2. Pack 10 x 2.5kg filter patch bags and sterilise 2.5h at 15 PSI.\n3. Inoculate at 10% spawn rate, incubate 6-8 weeks through popcorn & browning before cold-shocking.',
    'Classic reliable 3782 Shiitake formula; 10kg dry -> 25kg wet blocks.'
  );
