# Field to Forest — Mushroom Farm Operations OS (`/mushrooms/app`)

Full-lifecycle mushroom farm operations platform running on **Cloudflare Workers + Hono + D1 SQL + React 19 + Gemini AI** at `https://fieldtoforestfarm.com.au/mushrooms/app`.

## Capabilities
- **AI Quick-Log (Voice, Freeform Text & Photo → Structured D1 SQL):** Speak or type natural notes (or snap a photo of labels/whiteboards/climate controllers). Gemini AI extracts multiple structured actions into editable review cards before committing atomically to D1.
- **Cultures & Genetics Lab:** Master strains with ideal Temp/RH/CO₂ specs, slants, agar plates, liquid culture jars, tissue clones, and parent lineage tracking.
- **Recipes & Live Batch Scaler:** Standardised agar, liquid culture, grain spawn, bulk substrate, and extract formulas with real-time target yield scaling.
- **Production Pipeline:** Grain spawn & bulk substrate batches, sterilisation, inoculation, break & shake dates, incubation, fruiting, contamination %, automatic **Biological Efficiency (BE%)**, and Seed-to-Sale Lot Traceability.
- **Growing Conditions:** Room climate logs (Temp °C, RH %, CO₂ ppm, FAE, light, substrate temp) with multi-metric trend charts and out-of-range alerts.
- **Harvests, Packaging & Sales:** Flush-by-flush yields, traceable packaged lots (`PKG-...`) with stock bars, and multi-channel sales (Farmers Markets, Wholesale Chefs, Online Shop, Farm Gate, CSA) with automatic inventory deduction and CSV / full JSON audit exports.

## One-Time Production Secrets
```powershell
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put SESSION_SECRET
npx wrangler secret put GEMINI_API_KEY
```

## Development & Deployment
```powershell
pnpm install
pnpm db:migrate:local
pnpm build
npx wrangler deploy
```
