-- Migration 0002:
-- 1. Add 'water_storage' (Castellani distilled water long-term storage tubes) to cultures.culture_type CHECK constraint
-- 2. Add Luke's 8 farm strains (LMP, LMC, YO, PPO, WWO, BPO, CT, CN) and retire generic str-lm01 in favor of LMP/LMC

PRAGMA foreign_keys = OFF;

CREATE TABLE cultures_new (
  id TEXT PRIMARY KEY,
  lot_code TEXT NOT NULL UNIQUE,
  strain_id TEXT NOT NULL REFERENCES species_strains(id) ON DELETE RESTRICT,
  recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
  parent_culture_id TEXT REFERENCES cultures_new(id) ON DELETE SET NULL,
  culture_type TEXT NOT NULL CHECK (culture_type IN ('master_slant', 'agar_plate', 'liquid_culture', 'spore_print', 'clone_tissue', 'water_storage')),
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

INSERT INTO cultures_new
  (id, lot_code, strain_id, recipe_id, parent_culture_id, culture_type, generation, volume_or_count, created_date, inoculated_from_label, status, storage_location, contamination_notes, notes, created_at, updated_at)
SELECT
  id, lot_code, strain_id, recipe_id, parent_culture_id, culture_type, generation, volume_or_count, created_date, inoculated_from_label, status, storage_location, contamination_notes, notes, created_at, updated_at
FROM cultures;

DROP TABLE cultures;
ALTER TABLE cultures_new RENAME TO cultures;

CREATE INDEX IF NOT EXISTS idx_cultures_strain ON cultures(strain_id);
CREATE INDEX IF NOT EXISTS idx_cultures_status ON cultures(status);

PRAGMA foreign_keys = ON;

-- Retire generic Lion's Mane (str-lm01) so Lion's Mane Pride (LMP) and Lion's Mane Claw (LMC) are primary
UPDATE species_strains SET active = 0, notes = 'Retired in favour of LMP (Lion''s Mane Pride) and LMC (Lion''s Mane Claw).', updated_at = datetime('now')
WHERE id = 'str-lm01';

-- Seed requested farm strains (idempotent)
INSERT OR IGNORE INTO species_strains
  (id, code, common_name, scientific_name, strain_name, source_vendor, incubation_temp_c, fruiting_temp_c, fruiting_rh_pct, fruiting_co2_ppm, colonisation_days, preferred_substrate, notes)
VALUES
  ('str-lmp', 'LMP', 'Lion''s Mane Pride', 'Hericium erinaceus', 'Pride Isolate', 'Field to Forest Master', 22, 18, 90, 650, 16, 'Master''s Mix (50/50 Hardwood + Soy Hulls)', 'Dense compact pom-pom isolate.'),
  ('str-lmc', 'LMC', 'Lion''s Mane Claw', 'Hericium erinaceus', 'Claw Isolate', 'Field to Forest Master', 22, 18, 90, 650, 16, 'Master''s Mix (50/50 Hardwood + Soy Hulls)', 'Distinctive tooth/claw fruiting morphology.'),
  ('str-yo',  'YO',  'Yellow Oyster', 'Pleurotus citrinopileatus', 'Golden Subtropical', 'Field to Forest Master', 25, 22, 88, 600, 11, 'Pasteurised Banana Leaf / Hardwood + Soy Hull', 'Warm-weather cluster fruiter; avoid cold storage below 10C.'),
  ('str-ppo', 'PPO', 'Princess Pearl Oyster', 'Pleurotus ostreatus', 'Princess Pearl', 'Field to Forest Master', 23, 18, 88, 600, 12, 'Hardwood Sawdust / Banana Leaf Blend', 'Prolific pale-grey clusters with crisp shelf life.'),
  ('str-wwo', 'WWO', 'Warm White Oyster', 'Pleurotus pulmonarius', 'Warm White', 'Field to Forest Master', 25, 22, 88, 600, 11, 'Hardwood Sawdust / Banana Leaf / Straw', 'Thrives in Northern Rivers warm-season temperatures.'),
  ('str-bpo', 'BPO', 'Blue Pearl Oyster', 'Pleurotus ostreatus', 'Blue Pearl', 'Field to Forest Master', 22, 17, 88, 600, 12, 'Hardwood Sawdust + Soy Hull / Banana Leaf', 'Deep steel-blue caps in cooler fruiting conditions.'),
  ('str-ct',  'CT',  'Coral Tooth', 'Hericium coralloides', 'Coral Tooth', 'Field to Forest Master', 22, 18, 90, 650, 18, 'Supplemented Hardwood Sawdust / Master''s Mix', 'Delicate branching icicle-like spines; keep RH steady.'),
  ('str-cn',  'CN',  'Chestnut', 'Pholiota adiposa', 'Chestnut', 'Field to Forest Master', 22, 16, 90, 750, 24, 'Hardwood Sawdust + 20% Bran / Soy Hull', 'Cinnamon-capped nutty clusters; needs extra incubation time.');
