/**
 * Fail-closed Admin Authentication, HMAC-SHA256 Session Cookies, Rate Limiting,
 * and optional Cloudflare Access RS256 JWKS verification for Field to Forest Mushroom App.
 */

export const MUSHROOM_SESSION_COOKIE = "ftf_mushroom_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days for active farm phone sessions
const enc = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function sha256Bytes(input: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(input));
  return new Uint8Array(digest);
}

async function hmacSign(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return new Uint8Array(sig);
}

export async function verifyAdminPassword(candidate: string, expected: string): Promise<boolean> {
  if (!candidate || !expected) return false;
  const [h1, h2] = await Promise.all([sha256Bytes(candidate), sha256Bytes(expected)]);
  return constantTimeEqual(h1, h2);
}

export async function createSignedSessionToken(signingSecret: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload = JSON.stringify({ sub: "ftf-mushroom-admin", iat: now, exp: now + SESSION_TTL_SECONDS });
  const payloadB64 = toBase64Url(enc.encode(payload));
  const sig = await hmacSign(signingSecret, payloadB64);
  return `${payloadB64}.${toBase64Url(sig)}`;
}

export async function verifySignedSessionToken(token: string, signingSecret: string): Promise<boolean> {
  if (!token || !signingSecret) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  const expectedSig = await hmacSign(signingSecret, payloadB64);
  const providedSig = fromBase64Url(sigB64);
  if (!providedSig || !constantTimeEqual(expectedSig, providedSig)) return false;

  const payloadBytes = fromBase64Url(payloadB64);
  if (!payloadBytes) return false;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as { exp?: number; sub?: string };
    const now = Math.floor(Date.now() / 1000);
    return parsed.sub === "ftf-mushroom-admin" && typeof parsed.exp === "number" && parsed.exp > now;
  } catch {
    return false;
  }
}

export function extractCookie(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function buildSessionCookieHeader(token: string, isHttps: boolean): string {
  const attrs = [
    `${MUSHROOM_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/mushrooms/app",
    `Max-Age=${SESSION_TTL_SECONDS}`,
    "HttpOnly",
    "SameSite=Strict",
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export function buildLogoutCookieHeader(isHttps: boolean): string {
  const attrs = [
    `${MUSHROOM_SESSION_COOKIE}=`,
    "Path=/mushrooms/app",
    "Max-Age=0",
    "HttpOnly",
    "SameSite=Strict",
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export function isLocalhostUrl(urlStr: string): boolean {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (rateBuckets.size > 1500) {
    for (const [k, v] of rateBuckets.entries()) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (existing.count >= maxRequests) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

interface CachedJwks {
  keys: Array<JsonWebKey & { kid?: string }>;
  fetchedAt: number;
}
const jwksCache = new Map<string, CachedJwks>();

async function fetchCfAccessJwks(teamDomain: string): Promise<Array<JsonWebKey & { kid?: string }>> {
  const cleanDomain = teamDomain.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const cached = jwksCache.get(cleanDomain);
  if (cached && Date.now() - cached.fetchedAt < 10 * 60_000) return cached.keys;
  const resp = await fetch(`https://${cleanDomain}/cdn-cgi/access/certs`);
  if (!resp.ok) throw new Error(`CF Access certs HTTP ${resp.status}`);
  const data = (await resp.json()) as { keys?: Array<JsonWebKey & { kid?: string }> };
  const keys = data.keys || [];
  jwksCache.set(cleanDomain, { keys, fetchedAt: Date.now() });
  return keys;
}

export async function verifyCloudflareAccessJwt(
  jwt: string | null | undefined,
  teamDomain: string | undefined,
  expectedAud: string | undefined,
): Promise<boolean> {
  if (!jwt || !teamDomain || !expectedAud) return false;
  const parts = jwt.split(".");
  if (parts.length !== 3) return false;
  try {
    const [hB64, pB64, sB64] = parts;
    const headerBytes = fromBase64Url(hB64);
    const payloadBytes = fromBase64Url(pB64);
    const sigBytes = fromBase64Url(sB64);
    if (!headerBytes || !payloadBytes || !sigBytes) return false;
    const header = JSON.parse(new TextDecoder().decode(headerBytes)) as { kid?: string; alg?: string };
    const payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as { exp?: number; aud?: string | string[] };
    if (header.alg !== "RS256" || !header.kid) return false;
    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= now) return false;
    const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!auds.includes(expectedAud)) return false;

    const keys = await fetchCfAccessJwks(teamDomain);
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sigBytes, enc.encode(`${hB64}.${pB64}`));
  } catch {
    return false;
  }
}

export interface AuthEnv {
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  TRUST_CF_ACCESS?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
}

export async function checkAuthRequest(
  request: Request,
  env: AuthEnv,
): Promise<{ ok: boolean; status: number; mode?: string; error?: string }> {
  const adminPassword = (env.ADMIN_PASSWORD || "").trim();
  const signingSecret = (env.SESSION_SECRET || adminPassword).trim();
  const isLocal = isLocalhostUrl(request.url);

  if (!adminPassword) {
    if (isLocal) return { ok: true, status: 200, mode: "localhost-dev" };
    return {
      ok: false,
      status: 503,
      error: "ADMIN_PASSWORD is not configured on this Worker yet. Run `npx wrangler secret put ADMIN_PASSWORD` in mushroom-app.",
    };
  }

  const cookieToken = extractCookie(request.headers.get("cookie"), MUSHROOM_SESSION_COOKIE);
  if (cookieToken && (await verifySignedSessionToken(cookieToken, signingSecret))) {
    return { ok: true, status: 200, mode: "cookie" };
  }

  if (env.TRUST_CF_ACCESS === "true") {
    const cfJwt = request.headers.get("cf-access-jwt-assertion");
    if (await verifyCloudflareAccessJwt(cfJwt, env.CF_ACCESS_TEAM_DOMAIN, env.CF_ACCESS_AUD)) {
      return { ok: true, status: 200, mode: "cloudflare-access" };
    }
  }

  return { ok: false, status: 401, error: "Sign in required." };
}
