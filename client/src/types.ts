export interface Strain {
  id: string;
  code: string;
  common_name: string;
  scientific_name: string;
  strain_name: string;
  source_vendor: string;
  acquired_date: string;
  incubation_temp_c: number | null;
  fruiting_temp_c: number | null;
  fruiting_rh_pct: number | null;
  fruiting_co2_ppm: number | null;
  colonisation_days: number | null;
  preferred_substrate: string;
  notes: string;
  active: number;
}

export interface RecipeIngredient {
  name: string;
  amount: number;
  unit: string;
  notes?: string;
}

export interface Recipe {
  id: string;
  code: string;
  name: string;
  category: "agar" | "liquid_culture" | "grain_spawn" | "bulk_substrate" | "extract" | "cleaning";
  base_yield_amount: number;
  base_yield_unit: string;
  ingredients_json: string;
  hydration_pct: number | null;
  sterilisation_method: string;
  sterilisation_temp_c: number | null;
  sterilisation_minutes: number | null;
  steps_markdown: string;
  notes: string;
}

export interface Culture {
  id: string;
  lot_code: string;
  strain_id: string;
  recipe_id: string | null;
  parent_culture_id: string | null;
  culture_type: "master_slant" | "agar_plate" | "liquid_culture" | "spore_print" | "clone_tissue" | "water_storage";
  generation: string;
  volume_or_count: string;
  created_date: string;
  inoculated_from_label: string;
  status: "incubating" | "colonised" | "active_use" | "cold_storage" | "contaminated" | "depleted" | "archived";
  storage_location: string;
  contamination_notes: string;
  notes: string;
}

export interface ProductionBatch {
  id: string;
  lot_code: string;
  batch_type: "grain_spawn" | "bulk_substrate" | "fruiting_log";
  strain_id: string;
  recipe_id: string | null;
  parent_culture_id: string | null;
  parent_batch_id: string | null;
  unit_count: number;
  unit_weight_kg: number;
  total_wet_weight_kg: number;
  dry_substrate_weight_kg: number | null;
  spawn_rate_pct: number | null;
  vessel_type: string;
  sterilisation_method: string;
  sterilisation_minutes: number | null;
  sterilisation_date: string;
  inoculation_date: string;
  shake_date: string;
  full_colonisation_date: string;
  fruiting_start_date: string;
  retired_date: string;
  stage:
    | "prep"
    | "sterilising"
    | "inoculated"
    | "incubating"
    | "colonised"
    | "fruiting"
    | "resting"
    | "completed"
    | "contaminated"
    | "spent_compost";
  location: string;
  contaminated_units: number;
  contamination_type: string;
  notes: string;
  harvested_kg: number;
  flushes_logged: number;
  biological_efficiency_pct: number | null;
  contamination_pct: number;
}

export interface EnvironmentLog {
  id: string;
  logged_at: string;
  room_name: string;
  temp_c: number | null;
  humidity_pct: number | null;
  co2_ppm: number | null;
  fae_cycles_per_hr: number | null;
  light_hours: number | null;
  substrate_temp_c: number | null;
  batch_id: string | null;
  observations: string;
  action_taken: string;
}

export interface HarvestRecord {
  id: string;
  harvest_date: string;
  batch_id: string | null;
  strain_id: string;
  flush_number: number;
  weight_kg: number;
  dry_weight_kg: number | null;
  grade: "A_premium" | "B_seconds" | "drying_extract" | "cull";
  harvester: string;
  notes: string;
}

export interface InventoryPackage {
  id: string;
  lot_code: string;
  harvest_id: string | null;
  strain_id: string | null;
  product_name: string;
  product_form: "fresh_punnet" | "fresh_bulk" | "dried" | "powder" | "extract_tincture" | "grow_kit" | "spawn_bag";
  pack_size_g: number | null;
  units_packed: number;
  units_remaining: number;
  unit_price_aud: number;
  packed_date: string;
  best_before_date: string;
  storage_location: string;
  notes: string;
}

export interface SaleOrder {
  id: string;
  sale_date: string;
  channel: "farmers_market" | "wholesale_chef" | "online_shop" | "farm_gate" | "csa_box";
  customer_name: string;
  customer_contact: string;
  package_id: string | null;
  strain_id: string | null;
  item_description: string;
  quantity: number;
  unit: string;
  unit_price_aud: number;
  total_aud: number;
  payment_method: "card_square" | "stripe" | "cash" | "bank_transfer" | "invoice";
  payment_status: "paid" | "invoiced" | "pending";
  invoice_ref: string;
  notes: string;
}

export interface AiInboxItem {
  id: string;
  created_at: string;
  raw_input: string;
  ai_summary: string;
  parsed_actions_json: string;
  committed_count: number;
  model_used: string;
  status: string;
}

export interface ProposedAction {
  id: string;
  action:
    | "create_strain"
    | "create_culture"
    | "create_recipe"
    | "create_batch"
    | "update_batch"
    | "log_environment"
    | "log_harvest"
    | "create_package"
    | "log_sale";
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

export interface BootstrapData {
  today: string;
  strains: Strain[];
  recipes: Recipe[];
  cultures: Culture[];
  batches: ProductionBatch[];
  environmentLogs: EnvironmentLog[];
  harvests: HarvestRecord[];
  packages: InventoryPackage[];
  sales: SaleOrder[];
  aiInbox: AiInboxItem[];
  geminiReady: boolean;
  geminiModel: string;
  kpis: {
    activeFruitingBlocks: number;
    activeIncubatingUnits: number;
    harvest30Kg: number;
    revenue30Aud: number;
    unpaidAud: number;
    avgBePct: number | null;
    contamRatePct: number;
    activeStockPacks: number;
  };
  alerts: Array<{ level: "warn" | "info"; message: string; tab: string }>;
}

export type NavTab =
  | "dashboard"
  | "ai"
  | "cultures"
  | "recipes"
  | "batches"
  | "environment"
  | "harvests"
  | "packaging"
  | "sales";
