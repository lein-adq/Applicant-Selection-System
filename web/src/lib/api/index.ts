import type { Api } from "./client";
import { httpApi } from "./http";
import { mockApi } from "./mock";

/** `mock` (default until the FastAPI routes land) or `http`. */
export const API_MODE = process.env.NEXT_PUBLIC_API_MODE === "http" ? "http" : "mock";

export const api: Api = API_MODE === "http" ? httpApi : mockApi;

export * from "./types";
