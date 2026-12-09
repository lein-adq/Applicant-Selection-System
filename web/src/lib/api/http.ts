import type { Api } from "./client";
import { ApiError } from "./types";

// Talks to the FastAPI service. Paths follow docs/spec_frontend_api_contract.md.
// Auth is a session cookie set by POST /auth/login, so every call sends credentials.

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

async function call<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(`${BASE}${path}`, {
    credentials: "include",
    ...rest,
    headers: {
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...rest.headers,
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(body?.detail ?? res.statusText, res.status, body?.code);
  }
  return body as T;
}

const qs = (params: Record<string, string | number | boolean | undefined>) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined);
  return entries.length
    ? "?" + new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString()
    : "";
};

export const httpApi: Api = {
  login: (email, password) => call("/auth/login", { method: "POST", json: { email, password } }),
  logout: () => call("/auth/logout", { method: "POST" }),
  me: async () => {
    try {
      return await call("/auth/me");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  },
  users: () => call("/users"),

  positions: () => call("/positions"),
  position: (id) => call(`/positions/${id}`),
  createPosition: (input) => call("/positions", { method: "POST", json: input }),
  updatePositionSettings: (id, settings) =>
    call(`/positions/${id}/settings`, { method: "PATCH", json: settings }),
  ranking: (positionId) => call(`/positions/${positionId}/ranking`),

  applicants: (filter = {}) => call(`/applicants${qs({ ...filter })}`),
  applicant: (id) => call(`/applicants/${id}`),
  selectApplicant: (id) => call(`/applicants/${id}/selection`, { method: "POST" }),

  rules: (status) => call(`/rules${qs({ status })}`),
  editRule: (id, text) => call(`/rules/${id}`, { method: "PATCH", json: { text } }),
  approveRule: (id) => call(`/rules/${id}/approve`, { method: "POST" }),
  rejectRule: (id) => call(`/rules/${id}/reject`, { method: "POST" }),

  audit: (limit = 100) => call(`/audit${qs({ limit })}`),
};
