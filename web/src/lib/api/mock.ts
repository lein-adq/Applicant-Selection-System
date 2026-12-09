import type { Api } from "./client";
import { seedState, type MockState } from "./seed";
import {
  ApiError,
  type ApplicantListItem,
  type AuditEntry,
  type PositionSummary,
  type Ranking,
  type User,
} from "./types";

// In-browser stand-in for the FastAPI service. It enforces the same server-side
// rules the real API must (headcount cap, weights sum to 100, ranked-only selection,
// no hard deletes) so the UI is built against real failure modes.

const KEY = "applicant-selection.mock.v2";
const SESSION_KEY = "applicant-selection.mock.session";

let state: MockState | null = null;

function load(): MockState {
  if (state) return state;
  if (typeof window !== "undefined") {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      state = JSON.parse(raw) as MockState;
      return state;
    }
  }
  state = seedState();
  return state;
}

function save() {
  if (typeof window !== "undefined" && state) {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  }
}

export function resetMockData() {
  state = seedState();
  save();
}

const delay = (ms = 250) => new Promise((r) => setTimeout(r, ms + Math.random() * 150));
const clone = <T,>(v: T): T => structuredClone(v);

function currentUser(): User {
  const id = typeof window !== "undefined" ? window.localStorage.getItem(SESSION_KEY) : null;
  const user = load().users.find((u) => u.id === id);
  if (!user) throw new ApiError("Not signed in", 401);
  return user;
}

function audit(entry: Omit<AuditEntry, "id" | "at">) {
  const s = load();
  s.audit.unshift({ ...entry, id: `e-${Date.now()}`, at: new Date().toISOString() });
}

function listItem(a: MockState["applicants"][number]): ApplicantListItem {
  const { id, name, positionId, positionCode, status, flags, receivedAt, total } = a;
  return { id, name, positionId, positionCode, status, flags, receivedAt, total };
}

export const mockApi: Api = {
  async login(email) {
    await delay();
    const user = load().users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user) throw new ApiError("Unknown email or wrong password", 401);
    window.localStorage.setItem(SESSION_KEY, user.id);
    return clone(user);
  },
  async logout() {
    window.localStorage.removeItem(SESSION_KEY);
  },
  async me() {
    try {
      return clone(currentUser());
    } catch {
      return null;
    }
  },
  async users() {
    await delay(100);
    return clone(load().users);
  },

  async positions() {
    await delay();
    const s = load();
    return s.positions
      .map<PositionSummary>((p) => {
        const mine = s.applicants.filter((a) => a.positionId === p.id);
        return {
          ...clone(p),
          counts: {
            total: mine.length,
            inProgress: mine.filter((a) => ["received", "awaiting_documents", "evaluating"].includes(a.status)).length,
            ranked: mine.filter((a) => a.status === "ranked").length,
            discarded: mine.filter((a) => a.status === "discarded").length,
            selected: mine.filter((a) => a.status === "selected").length,
            flagged: mine.filter((a) => a.flags.length > 0).length,
          },
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async position(id) {
    await delay(150);
    const p = load().positions.find((p) => p.id === id);
    if (!p) throw new ApiError("Position not found", 404);
    return clone(p);
  },
  async createPosition(input) {
    await delay();
    const user = currentUser();
    const s = load();
    const area = input.area.trim().toUpperCase();
    if (!/^[A-Z]{2,5}$/.test(area)) throw new ApiError("Area must be 2 to 5 letters", 422);
    if (!input.title.trim()) throw new ApiError("Title is required", 422);
    if (input.headcount < 1) throw new ApiError("Headcount must be at least 1", 422);
    const year = new Date().getUTCFullYear();
    const key = `${area}-${year}`;
    const seq = (s.counters[key] ?? 0) + 1;
    s.counters[key] = seq;
    const position = {
      id: `p-${area.toLowerCase()}-${Date.now()}`,
      code: `${area}-${year}-${String(seq).padStart(3, "0")}`,
      area,
      title: input.title.trim(),
      description: input.description.trim(),
      headcount: input.headcount,
      threshold: 70,
      weights: { cv: 30, technical: 50, psychometric: 20 },
      creatorId: user.id,
      contactUserId: user.id,
      createdAt: new Date().toISOString(),
    };
    s.positions.push(position);
    audit({ actor: user.name, action: "position.created", entity: "position", entityId: position.id, summary: `Created ${position.code} · ${position.title}` });
    save();
    return clone(position);
  },
  async updatePositionSettings(id, settings) {
    await delay();
    const user = currentUser();
    const s = load();
    const p = s.positions.find((p) => p.id === id);
    if (!p) throw new ApiError("Position not found", 404);
    const { cv, technical, psychometric } = settings.weights;
    if ([cv, technical, psychometric].some((w) => !Number.isInteger(w) || w < 0 || w > 100) || cv + technical + psychometric !== 100) {
      throw new ApiError("Weights must be whole numbers that add up to 100", 422);
    }
    if (!Number.isInteger(settings.threshold) || settings.threshold < 0 || settings.threshold > 100) {
      throw new ApiError("Threshold must be between 0 and 100", 422);
    }
    if (!s.users.some((u) => u.id === settings.contactUserId)) throw new ApiError("Unknown contact", 422);
    const before = { threshold: p.threshold, weights: p.weights, contactUserId: p.contactUserId };
    Object.assign(p, settings);
    audit({
      actor: user.name,
      action: "position.settings_updated",
      entity: "position",
      entityId: p.id,
      summary: `Updated ${p.code}: threshold ${before.threshold}→${p.threshold}, weights ${before.weights.cv}/${before.weights.technical}/${before.weights.psychometric}→${cv}/${technical}/${psychometric}`,
    });
    save();
    return clone(p);
  },
  async ranking(positionId) {
    await delay();
    const s = load();
    const position = s.positions.find((p) => p.id === positionId);
    if (!position) throw new ApiError("Position not found", 404);
    const mine = s.applicants.filter((a) => a.positionId === positionId && a.score);
    const ranked = mine
      .filter((a) => a.status === "ranked" || a.status === "selected")
      .sort((a, b) => b.score!.total - a.score!.total || a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id));
    const result: Ranking = {
      position: clone(position),
      selectedCount: mine.filter((a) => a.status === "selected").length,
      entries: ranked.map((a, i) => ({
        rank: i + 1,
        applicantId: a.id,
        name: a.name,
        total: a.score!.total,
        subScores: clone(a.score!.subScores),
        status: a.status as "ranked" | "selected",
        flags: [...a.flags],
      })),
      discarded: mine
        .filter((a) => a.status === "discarded")
        .sort((a, b) => b.score!.total - a.score!.total)
        .map((a) => ({ applicantId: a.id, name: a.name, total: a.score!.total, reason: a.score!.reason })),
    };
    return result;
  },

  async applicants(filter = {}) {
    await delay();
    return load()
      .applicants.filter((a) => (filter.positionId ? a.positionId === filter.positionId : true))
      .filter((a) => (filter.status ? a.status === filter.status : true))
      .filter((a) => (filter.flagged ? a.flags.length > 0 : true))
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
      .map(listItem);
  },
  async applicant(id) {
    await delay(200);
    const a = load().applicants.find((a) => a.id === id);
    if (!a) throw new ApiError("Applicant not found", 404);
    return clone(a);
  },
  async selectApplicant(id) {
    await delay();
    const user = currentUser();
    const s = load();
    const a = s.applicants.find((a) => a.id === id);
    if (!a) throw new ApiError("Applicant not found", 404);
    if (a.status === "selected") throw new ApiError("Already selected", 409, "already_selected");
    if (a.status !== "ranked") throw new ApiError("Only ranked applicants can be selected", 409, "not_selectable");
    const p = s.positions.find((p) => p.id === a.positionId)!;
    const taken = s.applicants.filter((x) => x.positionId === p.id && x.status === "selected").length;
    if (taken >= p.headcount) {
      throw new ApiError(`${p.code} already has ${taken} of ${p.headcount} selected`, 409, "headcount_reached");
    }
    a.status = "selected";
    a.selection = { selectedBy: user, selectedAt: new Date().toISOString() };
    audit({ actor: user.name, action: "applicant.selected", entity: "applicant", entityId: a.id, summary: `Selected ${a.name ?? "unnamed applicant"} for ${p.code}` });
    save();
  },

  async rules(status) {
    await delay();
    return clone(load().rules.filter((r) => (status ? r.status === status : true)));
  },
  async editRule(id, text) {
    await delay();
    const user = currentUser();
    const r = load().rules.find((r) => r.id === id);
    if (!r) throw new ApiError("Rule not found", 404);
    if (r.status === "rejected") throw new ApiError("Rejected rules cannot be edited", 409);
    if (!text.trim()) throw new ApiError("Rule text is required", 422);
    const before = r.text;
    r.text = text.trim();
    // An edited approved rule goes back to review: the edit itself needs approval.
    if (r.status === "approved") {
      r.status = "proposed";
      r.decidedBy = null;
      r.decidedAt = null;
    }
    audit({ actor: user.name, action: "rule.edited", entity: "rule", entityId: r.id, summary: `Edited “${before}” → “${r.text}”` });
    save();
    return clone(r);
  },
  async approveRule(id) {
    await delay();
    const user = currentUser();
    const r = load().rules.find((r) => r.id === id);
    if (!r) throw new ApiError("Rule not found", 404);
    r.status = "approved";
    r.decidedBy = user;
    r.decidedAt = new Date().toISOString();
    audit({ actor: user.name, action: "rule.approved", entity: "rule", entityId: r.id, summary: `Approved: “${r.text}”` });
    save();
    return clone(r);
  },
  async rejectRule(id) {
    await delay();
    const user = currentUser();
    const r = load().rules.find((r) => r.id === id);
    if (!r) throw new ApiError("Rule not found", 404);
    r.status = "rejected";
    r.decidedBy = user;
    r.decidedAt = new Date().toISOString();
    audit({ actor: user.name, action: "rule.rejected", entity: "rule", entityId: r.id, summary: `Rejected: “${r.text}”` });
    save();
    return clone(r);
  },

  async audit(limit = 100) {
    await delay();
    return clone(load().audit.slice(0, limit));
  },
};
