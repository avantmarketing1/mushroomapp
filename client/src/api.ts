import type { BootstrapData, ParsedFarmInputResult, ProposedAction } from "./types";

export const API_BASE = "/mushrooms/app/api";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (HTTP ${res.status})`);
  }
  return data;
}

export interface SessionInfo {
  authenticated: boolean;
  authEnabled: boolean;
  mode: string | null;
  localhostDev: boolean;
  geminiReady: boolean;
  geminiModel: string;
  error: string | null;
}

export const api = {
  getSession: () => req<SessionInfo>("/auth/session"),
  login: (password: string) => req<{ ok: boolean }>("/auth/login", { method: "POST", body: JSON.stringify({ password }) }),
  logout: () => req<{ ok: boolean }>("/auth/logout", { method: "POST" }),
  bootstrap: () => req<BootstrapData>("/bootstrap"),

  saveStrain: (body: Record<string, unknown>) => req<{ ok: boolean; id: string }>("/strains", { method: "POST", body: JSON.stringify(body) }),
  deleteStrain: (id: string) => req<{ ok: boolean }>(`/strains/${encodeURIComponent(id)}`, { method: "DELETE" }),

  saveRecipe: (body: Record<string, unknown>) => req<{ ok: boolean; id: string; code: string }>("/recipes", { method: "POST", body: JSON.stringify(body) }),
  deleteRecipe: (id: string) => req<{ ok: boolean }>(`/recipes/${encodeURIComponent(id)}`, { method: "DELETE" }),

  saveCulture: (body: Record<string, unknown>) => req<{ ok: boolean; id: string; lot_code: string }>("/cultures", { method: "POST", body: JSON.stringify(body) }),
  deleteCulture: (id: string) => req<{ ok: boolean }>(`/cultures/${encodeURIComponent(id)}`, { method: "DELETE" }),

  saveBatch: (body: Record<string, unknown>) => req<{ ok: boolean; id: string; lot_code: string }>("/batches", { method: "POST", body: JSON.stringify(body) }),
  updateBatchStage: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean }>(`/batches/${encodeURIComponent(id)}/stage`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteBatch: (id: string) => req<{ ok: boolean }>(`/batches/${encodeURIComponent(id)}`, { method: "DELETE" }),

  saveEnvironment: (body: Record<string, unknown>) => req<{ ok: boolean; id: string }>("/environment", { method: "POST", body: JSON.stringify(body) }),
  deleteEnvironment: (id: string) => req<{ ok: boolean }>(`/environment/${encodeURIComponent(id)}`, { method: "DELETE" }),

  saveHarvest: (body: Record<string, unknown>) => req<{ ok: boolean; id: string }>("/harvests", { method: "POST", body: JSON.stringify(body) }),
  deleteHarvest: (id: string) => req<{ ok: boolean }>(`/harvests/${encodeURIComponent(id)}`, { method: "DELETE" }),

  savePackage: (body: Record<string, unknown>) => req<{ ok: boolean; id: string; lot_code: string }>("/packages", { method: "POST", body: JSON.stringify(body) }),
  deletePackage: (id: string) => req<{ ok: boolean }>(`/packages/${encodeURIComponent(id)}`, { method: "DELETE" }),

  saveSale: (body: Record<string, unknown>) => req<{ ok: boolean; id: string }>("/sales", { method: "POST", body: JSON.stringify(body) }),
  updateSaleStatus: (id: string, payment_status: string) =>
    req<{ ok: boolean }>(`/sales/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ payment_status }) }),
  deleteSale: (id: string) => req<{ ok: boolean }>(`/sales/${encodeURIComponent(id)}`, { method: "DELETE" }),

  aiParse: (text: string, images: Array<{ mimeType: string; base64: string }> = []) =>
    req<ParsedFarmInputResult>("/ai/parse", { method: "POST", body: JSON.stringify({ text, images }) }),
  aiCommit: (payload: { raw_input: string; ai_summary: string; model_used: string; actions: ProposedAction[] }) =>
    req<{ ok: boolean; committed: number; created: Array<{ action: string; id: string; label: string }> }>("/ai/commit", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  csvExportUrl: (table: string) => `${API_BASE}/export/csv/${encodeURIComponent(table)}`,
  jsonBackupUrl: () => `${API_BASE}/export/json`,
};
